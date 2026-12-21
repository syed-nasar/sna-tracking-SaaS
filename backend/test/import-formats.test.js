const { test } = require("node:test");
const assert = require("node:assert/strict");
const formats = require("../src/services/import-formats");
const jobs = require("../src/services/import-jobs.service");
const { workbook, zip } = require("./fixtures/xlsx-fixture");

test("CSV records keep quoted commas, doubled quotes and line breaks", () => {
  assert.deepEqual(formats.parseCsvRecords("a,b\r\n\"x, y\",\"he said \"\"hi\"\"\"\n\"multi\nline\",z"),
    [["a", "b"], ["x, y", "he said \"hi\""], ["multi\nline", "z"]]);
  assert.throws(() => formats.parseCsvRecords("a,b\nx\"y,z"), /quote inside an unquoted value/);
  assert.throws(() => formats.parseCsvRecords("a\n\"open"), /not closed/);
  assert.throws(() => formats.parseCsvRecords("x".repeat(formats.LIMITS.csvBytes + 1)), error => error.status === 413);
  assert.throws(() => formats.parseCsvRecords(Array(60).fill("c").join(",")), /at most 50 columns/);
});

test("Excel workbooks: inline and shared strings, numbers, cached formula values, gaps", () => {
  const records = formats.parseXlsxRecords(workbook([["label", "iccid"], ["SIM A", { formula: "CONCAT(\"89\",\"1\")", value: "891" }], [], ["SIM <B> & co", 42]]));
  assert.deepEqual(records, [["label", "iccid"], ["SIM A", "891"], [], ["SIM <B> & co", "42"]]);
  assert.deepEqual(formats.parseXlsxRecords(workbook([["a", "b"], ["x", "y"]], { shared: true })), [["a", "b"], ["x", "y"]]);
  assert.equal(formats.excelSerialDate("45658"), "2025-01-01");
  assert.equal(formats.excelSerialDate("2025-01-01"), null);
});

test("Excel workbooks that are unsafe or malformed are refused", () => {
  assert.throws(() => formats.parseXlsxRecords(workbook([["a"]], { macro: true })), /Macro-enabled/);
  assert.throws(() => formats.parseXlsxRecords(Buffer.from("not a zip at all").toString("base64")), /not a valid Excel workbook/);
  assert.throws(() => formats.parseXlsxRecords("@@@"), /not valid/);
  assert.throws(() => formats.parseXlsxRecords(zip({ "[Content_Types].xml": "<Types/>" }).toString("base64")), /not an Excel workbook/);
  // A highly compressible part that expands past the limit is refused before it is inflated in full.
  const bomb = zip({ "[Content_Types].xml": "spreadsheetml", "xl/workbook.xml": "<workbook/>", "xl/worksheets/sheet1.xml": "0".repeat(9 * 1024 * 1024) });
  assert.ok(bomb.length < formats.LIMITS.xlsxBytes);
  assert.throws(() => formats.parseXlsxRecords(bomb.toString("base64")), error => error.status === 413);
  // A path that escapes the workbook folder is refused.
  const escape = workbook([["a"]], { extra: { "xl/_rels/workbook.xml.rels": "<Relationships><Relationship Id=\"rId1\" Target=\"../../etc/passwd\"/></Relationships>" } });
  assert.throws(() => formats.parseXlsxRecords(escape), /structure is not valid/);
});

test("Rows are typed, mapped and validated without touching the database", () => {
  const def = jobs.ENTITIES.geofences;
  const rows = jobs.rowsFrom(def, [["Site", "Lat", "Lng", "radius_m", "enabled"], ["Depot", "24.86", "67.01", "250", "yes"], ["Bad", "95", "x", "5", "maybe"]],
    { Site: "name", Lat: "latitude", Lng: "longitude" });
  assert.deepEqual(rows[0].values, { name: "Depot", description: null, shape: null, latitude: 24.86, longitude: 67.01, radius_m: 250, polygon: null, enabled: true, vehicle_registrations: null });
  assert.equal(rows[0].errors.length, 0);
  assert.deepEqual(rows[1].errors, ["latitude must be a number from -90 to 90.", "longitude must be a number from -180 to 180.",
    "radius_m must be a whole number from 10 to 100000.", "enabled must be yes or no."]);
  assert.throws(() => jobs.rowsFrom(def, [["name", "unknown"], ["x", "y"]]), error => error.status === 400 && error.extra.unknown.includes("unknown"));
  assert.throws(() => jobs.rowsFrom(def, [["name", "name"], ["x", "y"]]), /Map the file's columns/);
  assert.throws(() => jobs.rowsFrom(def, [["name"], ["x"]], { name: "not_a_column" }), /Invalid column mapping/);
  const users = jobs.rowsFrom(jobs.ENTITIES.users, [["full_name", "email", "role"], ["A", "Mixed@Example.TEST", "Manager"], ["B", "bad", "owner"], ["C\u0007", "c@example.test", "viewer"]]);
  assert.deepEqual(users[0].values, { full_name: "A", email: "mixed@example.test", role: "manager" });
  assert.deepEqual(users[1].errors, ["email is not a valid email address.", "role must be one of: tenant_admin, manager, viewer."]);
  assert.deepEqual(users[2].errors, ["full_name contains control characters."]);
  assert.throws(() => jobs.rowsFrom(def, [["name", "latitude", "longitude", "radius_m"], ...Array(501).fill(["a", "1", "1", "10"])]), error => error.status === 413);
});

test("Every import type declares its dependency position and operator scope", () => {
  for (const [key, def] of Object.entries(jobs.ENTITIES)) {
    assert.ok(jobs.ORDER.includes(key), key);
    for (const dependency of def.dependsOn ?? []) assert.ok(jobs.ORDER.indexOf(dependency) < jobs.ORDER.indexOf(key), `${key} after ${dependency}`);
  }
  assert.deepEqual(jobs.catalog({ actor: "reseller" }).entities.map(entity => entity.key).sort(),
    ["alert_rules", "customers", "drivers", "geofences", "tracking_subscriptions", "users"]);
  assert.equal(jobs.catalog({ actor: "platform" }).entities.length, 9);
});

// WC-10: polygon geofences in the import, and Excel input for the vehicle import.
test("Polygon geofence rows are parsed and validated with the editor's geometry rules", () => {
  const def = jobs.ENTITIES.geofences;
  const rows = jobs.rowsFrom(def, [["name", "polygon"],
    ["Yard", "24.8,67.0; 24.8,67.1 ; 24.9,67.1 | 24.8,67.0"], ["Space", "24.8 67.0;24.8 67.1;24.9 67.1"],
    ["Short", "24.8,67.0;24.8,67.0;24.9,67.1"], ["Range", "95,67;24.8,67.1;24.9,67.1"], ["Text", "a,b;c,d;e,f"]]);
  assert.deepEqual(rows[0].values.polygon, [[24.8, 67], [24.8, 67.1], [24.9, 67.1]]);
  assert.deepEqual(rows[1].values.polygon, [[24.8, 67], [24.8, 67.1], [24.9, 67.1]]);
  assert.match(rows[2].errors[0], /not a valid area/);
  assert.match(rows[3].errors[0], /out of range/);
  assert.match(rows[4].errors[0], /invalid coordinate/);
  assert.ok(rows[0].errors.length === 0 && rows[1].errors.length === 0);
});

test("Vehicle import accepts exactly one CSV or Excel file with identical rows", () => {
  const imports = require("../src/services/vehicle-import.service");
  const records = [["name", "registration_number"], ["Van", "V-1"]];
  const fromCsv = imports.parseInput({ csv: "name,registration_number\r\nVan,V-1" });
  const fromXlsx = imports.parseInput({ xlsx: workbook(records) });
  assert.deepEqual(fromXlsx, fromCsv);
  assert.throws(() => imports.parseInput({}), /one CSV or Excel/);
  assert.throws(() => imports.parseInput({ csv: "name\r\nA", xlsx: workbook(records) }), /one CSV or Excel/);
  assert.throws(() => imports.parseInput({ xlsx: workbook(records, { macro: true }) }), error => error.status === 400);
});
