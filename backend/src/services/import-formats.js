// C6: tabular input for imports. CSV (RFC 4180) and Excel workbooks (.xlsx, first worksheet), both
// turned into plain text records. Nothing is evaluated: Excel formulas contribute only their cached value,
// and macro-enabled, encrypted or oversized workbooks are refused before any content is inflated past the
// limits. No third-party parser is used, so no new dependency or licence is introduced.
const zlib = require("node:zlib");

class FormatError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new FormatError(status, message); };

const LIMITS = Object.freeze({
  csvBytes: 256 * 1024,
  xlsxBytes: 512 * 1024,
  xlsxEntries: 200,
  xlsxInflated: 8 * 1024 * 1024,
  xlsxPart: 4 * 1024 * 1024,
  records: 5000,
  columns: 50,
});

function parseCsvRecords(text, maxRecords = LIMITS.records) {
  if (typeof text !== "string" || !text.trim()) fail(400, "Provide the file content.");
  if (Buffer.byteLength(text, "utf8") > LIMITS.csvBytes) fail(413, "The file is larger than 256 KB. Split it into smaller imports.");
  const source = text.replace(/^\uFEFF/, "");
  const records = [];
  let record = [], field = "", quoted = false, index = 0;
  while (index < source.length) {
    const char = source[index];
    if (quoted) {
      if (char === "\"" && source[index + 1] === "\"") { field += "\""; index += 2; continue; }
      if (char === "\"") { quoted = false; index++; continue; }
      field += char; index++; continue;
    }
    if (char === "\"" && field === "") { quoted = true; index++; continue; }
    if (char === "\"") fail(400, `Line ${records.length + 1} has a quote inside an unquoted value.`);
    if (char === ",") { record.push(field); field = ""; index++; if (record.length > LIMITS.columns) fail(400, `Use at most ${LIMITS.columns} columns.`); continue; }
    if (char === "\r" || char === "\n") {
      record.push(field); records.push(record); record = []; field = "";
      index += char === "\r" && source[index + 1] === "\n" ? 2 : 1;
      if (records.length > maxRecords) fail(413, "The file has too many rows.");
      continue;
    }
    field += char; index++;
  }
  if (quoted) fail(400, "A quoted value is not closed.");
  if (field !== "" || record.length) { record.push(field); records.push(record); }
  return records;
}

// Minimal ZIP reader: central directory only, stored or deflated entries, no encryption, no ZIP64.
function zipEntries(buffer) {
  const min = Math.max(0, buffer.length - 65557);
  let end = -1;
  for (let i = buffer.length - 22; i >= min; i--) if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) fail(400, "The file is not a valid Excel workbook.");
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  if (count > LIMITS.xlsxEntries) fail(413, "The workbook has too many parts.");
  const entries = new Map();
  let declared = 0;
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) fail(400, "The file is not a valid Excel workbook.");
    const flags = buffer.readUInt16LE(offset + 8), method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20), size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28), extra = buffer.readUInt16LE(offset + 30), comment = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (flags & 1) fail(400, "Encrypted workbooks are not accepted.");
    if (compressed === 0xffffffff || size === 0xffffffff) fail(413, "The workbook is too large.");
    declared += size;
    if (declared > LIMITS.xlsxInflated) fail(413, "The workbook expands beyond the import limit.");
    entries.set(name, { method, compressed, size, local });
    offset += 46 + nameLength + extra + comment;
  }
  return entries;
}

function readEntry(buffer, entry) {
  if (!entry) return null;
  if (entry.local + 30 > buffer.length || buffer.readUInt32LE(entry.local) !== 0x04034b50) fail(400, "The file is not a valid Excel workbook.");
  const start = entry.local + 30 + buffer.readUInt16LE(entry.local + 26) + buffer.readUInt16LE(entry.local + 28);
  const data = buffer.subarray(start, start + entry.compressed);
  if (data.length !== entry.compressed) fail(400, "The file is not a valid Excel workbook.");
  if (entry.size > LIMITS.xlsxPart) fail(413, "The worksheet is larger than the import limit.");
  let out;
  try {
    if (entry.method === 0) out = data;
    else if (entry.method === 8) out = zlib.inflateRawSync(data, { maxOutputLength: LIMITS.xlsxPart });
    else fail(400, "The workbook uses an unsupported compression method.");
  } catch (error) {
    if (error instanceof FormatError) throw error;
    fail(400, "The workbook could not be read.");
  }
  if (out.length !== entry.size) fail(400, "The workbook could not be read.");
  return out.toString("utf8");
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
function decode(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, code) => {
    if (code[0] !== "#") return ENTITIES[code];
    const value = code[1] === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "";
  });
}
const textOf = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(match => decode(match[1])).join("");
const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
const columnIndex = reference => [...reference.replace(/\d+$/, "")].reduce((total, char) => total * 26 + char.charCodeAt(0) - 64, 0) - 1;

function parseXlsxRecords(base64, maxRecords = LIMITS.records) {
  if (typeof base64 !== "string" || !base64 || base64.length > Math.ceil(LIMITS.xlsxBytes / 3) * 4 + 4) {
    fail(base64 ? 413 : 400, base64 ? "The workbook is larger than 512 KB. Split it into smaller imports." : "Provide the file content.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) fail(400, "The workbook content is not valid.");
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length > LIMITS.xlsxBytes) fail(413, "The workbook is larger than 512 KB. Split it into smaller imports.");
  const entries = zipEntries(buffer);
  const types = readEntry(buffer, entries.get("[Content_Types].xml"));
  if (!types || !types.includes("spreadsheetml")) fail(400, "The file is not an Excel workbook (.xlsx).");
  if ([...entries.keys()].some(name => /vbaProject\.bin$/i.test(name)) || /macroEnabled/i.test(types)) {
    fail(400, "Macro-enabled workbooks are not accepted. Save the file as .xlsx or CSV.");
  }
  const workbook = readEntry(buffer, entries.get("xl/workbook.xml")) ?? fail(400, "The workbook has no worksheets.");
  const relations = readEntry(buffer, entries.get("xl/_rels/workbook.xml.rels")) ?? "";
  const firstSheet = workbook.match(/<sheet\s[^>]*>/)?.[0] ?? fail(400, "The workbook has no worksheets.");
  const relation = attribute(firstSheet, "r:id");
  const relationTag = [...relations.matchAll(/<Relationship\s[^>]*>/g)].map(match => match[0]).find(tag => attribute(tag, "Id") === relation);
  let target = relationTag ? attribute(relationTag, "Target") : "worksheets/sheet1.xml";
  target = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  if (target.includes("..")) fail(400, "The workbook structure is not valid.");
  const sheet = readEntry(buffer, entries.get(target)) ?? fail(400, "The first worksheet could not be found.");
  const shared = readEntry(buffer, entries.get("xl/sharedStrings.xml"));
  const strings = shared ? [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => textOf(match[1])) : [];
  const records = [];
  for (const row of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attribute(row[1], "r")) || records.length + 1;
    if (rowNumber > maxRecords + 1 || records.length > maxRecords) fail(413, "The file has too many rows.");
    const fields = [];
    for (const cell of (row[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const reference = attribute(cell[1], "r");
      const position = reference ? columnIndex(reference) : fields.length;
      if (position < 0 || position >= LIMITS.columns) fail(400, `Use at most ${LIMITS.columns} columns.`);
      const type = attribute(cell[1], "t");
      const body = cell[2] ?? "";
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = "";
      if (type === "s") value = strings[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textOf(body);
      else if (type === "b") value = raw === "1" ? "TRUE" : raw === "0" ? "FALSE" : "";
      else if (type === "e") value = "";
      else if (raw !== undefined) value = decode(raw);
      while (fields.length < position) fields.push("");
      fields[position] = value;
    }
    while (records.length < rowNumber - 1) records.push([]);
    records.push(fields);
  }
  return records;
}

// Excel stores dates as serial day numbers (1900 system); convert when a date column receives one.
function excelSerialDate(value) {
  if (!/^\d{1,5}(\.\d+)?$/.test(value)) return null;
  const serial = Math.floor(Number(value));
  if (serial < 1 || serial > 2958465) return null;
  return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
}

function readRecords(format, content, maxRecords) {
  if (format === "csv") return parseCsvRecords(content, maxRecords);
  if (format === "xlsx") return parseXlsxRecords(content, maxRecords);
  return fail(400, "Choose CSV or Excel (.xlsx).");
}

module.exports = { FormatError, LIMITS, parseCsvRecords, parseXlsxRecords, readRecords, excelSerialDate };
