// Test-only builder of minimal .xlsx workbooks (synthetic data). Produces a valid ZIP container with the
// parts the import reader uses; CRC fields are zero because the reader never trusts them.
const zlib = require("node:zlib");

function zip(files, { store = false } = {}) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const packed = store ? data : zlib.deflateRawSync(data);
    const nameBuffer = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuffer.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(store ? 0 : 8, 10);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuffer, packed);
    centrals.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const escape = value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const column = index => String.fromCharCode(65 + index);

// rows: arrays of strings (inline or shared strings), numbers, or { formula, value } cells.
function workbook(rows, { macro = false, shared = false, extra = {} } = {}) {
  const strings = [];
  const cell = (value, r, c) => {
    const ref = `${column(c)}${r}`;
    if (value && typeof value === "object") return `<c r="${ref}" t="str"><f>${escape(value.formula)}</f><v>${escape(value.value)}</v></c>`;
    if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
    if (shared) { strings.push(value); return `<c r="${ref}" t="s"><v>${strings.length - 1}</v></c>`; }
    return `<c r="${ref}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
  };
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${
    rows.map((row, i) => `<row r="${i + 1}">${row.map((value, c) => cell(value, i + 1, c)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const files = {
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>`,
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": sheet,
    ...(shared && { "xl/sharedStrings.xml": `<sst>${strings.map(value => `<si><t>${escape(value)}</t></si>`).join("")}</sst>` }),
    ...(macro && { "xl/vbaProject.bin": "fixture" }),
    ...extra,
  };
  return zip(files).toString("base64");
}

module.exports = { zip, workbook };
