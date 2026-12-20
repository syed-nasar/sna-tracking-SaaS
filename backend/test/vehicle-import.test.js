const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseCsv, TEMPLATE } = require("../src/services/vehicle-import.service");

const status = fn => { try { fn(); return null; } catch (error) { return error.status; } };

test("vehicle import CSV parsing follows RFC 4180 and keeps spreadsheet row numbers", () => {
  assert.equal(TEMPLATE, "name,registration_number,make,model,gps_identifier\r\n");
  const rows = parseCsv("\uFEFFName,registration_number,make\r\n\"Van, one\",ABC-1,\"Hino \"\"300\"\"\"\r\n\r\n  Car two , ,\n\"multi\nline\",X,Y");
  assert.deepEqual(rows.map(row => [row.rowNumber, row.name, row.registrationNumber, row.make, row.errors]), [
    [2, "Van, one", "ABC-1", "Hino \"300\"", []],
    [4, "Car two", null, null, []],
    [5, "multi\nline", "X", "Y", ["Name contains control characters."]],
  ]);
  assert.equal(rows[0].gpsIdentifier, null);
  const checked = parseCsv("name,registration_number\n,R1\nA,R2,extra\n" + "x".repeat(151) + ",R3");
  assert.deepEqual(checked.map(row => row.errors), [["Name is required."], ["Expected 2 values, found 3."], ["Name is longer than 150 characters."]]);
});

test("vehicle import CSV parsing refuses malformed and oversized input", () => {
  assert.equal(status(() => parseCsv("")), 400);
  assert.equal(status(() => parseCsv("registration_number\nA")), 400, "name column is required");
  assert.equal(status(() => parseCsv("name,vin\nA,B")), 400, "unknown columns are refused");
  assert.equal(status(() => parseCsv("name,name\nA,B")), 400, "duplicate columns are refused");
  assert.equal(status(() => parseCsv("name\n")), 400, "a header alone is not an import");
  assert.equal(status(() => parseCsv("name\n\"open")), 400);
  assert.equal(status(() => parseCsv("name\nab\"c")), 400);
  assert.equal(status(() => parseCsv("name\n" + "x\n".repeat(501))), 413);
  assert.equal(parseCsv("name\n" + "x\n".repeat(500)).length, 500);
  assert.equal(status(() => parseCsv("name\n" + "x".repeat(256 * 1024))), 413);
});
