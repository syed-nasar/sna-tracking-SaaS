const { test } = require("node:test");
const assert = require("node:assert/strict");
const { retentionPolicy, retainedFrom, DEFAULTS } = require("../src/services/gps-diagnostics-retention");
const mock = require("../src/services/gps-diagnostics-mock");
const { validate } = require("../src/services/gps-diagnostics-providers");
const { historyQuery } = require("../src/services/gps-diagnostics.service");

const HOUR = 3600000, DAY = 24 * HOUR;

test("WC-D03: approved retention defaults, bounded overrides, enforcement and raw logging disabled", () => {
  const policy = retentionPolicy({});
  assert.deepEqual([policy.rawPacketHours, policy.eventDays, policy.captureDays], [72, 30, 7]);
  assert.deepEqual(DEFAULTS, { rawPacketHours: 72, eventDays: 30, captureDays: 7 });
  assert.equal(policy.enforcement, "disabled");
  assert.equal(policy.rawLogging, "disabled");
  const tuned = retentionPolicy({ GPS_DIAGNOSTICS_RAW_RETENTION_HOURS: "24", GPS_DIAGNOSTICS_EVENT_RETENTION_DAYS: "14",
    GPS_DIAGNOSTICS_CAPTURE_RETENTION_DAYS: "3", GPS_DIAGNOSTICS_RETENTION_ENFORCEMENT: "enabled" });
  assert.deepEqual([tuned.rawPacketHours, tuned.eventDays, tuned.captureDays, tuned.enforcement], [24, 14, 3, "enabled"]);
  // Invalid values never shorten or extend retention silently: they fall back and are reported.
  const invalid = retentionPolicy({ GPS_DIAGNOSTICS_RAW_RETENTION_HOURS: "0", GPS_DIAGNOSTICS_EVENT_RETENTION_DAYS: "9999",
    GPS_DIAGNOSTICS_CAPTURE_RETENTION_DAYS: "7d", GPS_DIAGNOSTICS_RETENTION_ENFORCEMENT: "yes" });
  assert.deepEqual([invalid.rawPacketHours, invalid.eventDays, invalid.captureDays, invalid.enforcement], [72, 30, 7, "disabled"]);
  assert.equal(invalid.invalid.length, 3);
  // Retention never reaches before the current installation.
  const now = Date.parse("2026-12-21T12:00:00Z");
  assert.deepEqual(retainedFrom(policy, now, null), { rawFrom: now - 72 * HOUR, eventFrom: now - 30 * DAY });
  const installed = "2026-12-20T00:00:00Z";
  assert.deepEqual(retainedFrom(policy, now, installed), { rawFrom: Date.parse(installed), eventFrom: Date.parse(installed) });
});

test("WC-04: synthetic history respects the raw packet and event windows, filters, paging and masking", () => {
  assert.equal(validate({ ...mock, simulated: true, label: "x" }).history, mock.history);
  assert.throws(() => validate({ ...mock, simulated: true, label: "x", history: "nope" }), /history must be a function/);
  const now = Date.parse("2026-12-21T12:00:00Z");
  const windows = { rawFrom: now - 72 * HOUR, eventFrom: now - 30 * DAY };
  const recent = mock.history({ seed: 41, from: now - DAY, to: now, limit: 100, ...windows });
  assert.equal(recent.records.length, 100);
  const times = recent.records.map(row => Date.parse(row.occurredAt));
  assert.ok(times.every((time, index) => index === 0 || time < times[index - 1]), "newest first");
  assert.ok(recent.records.some(row => row.kind === "packet" && /^78 78 /.test(row.payloadHex)));
  assert.ok(recent.records.every(row => row.retention === "raw"));
  assert.equal(JSON.stringify(recent).includes("356938"), false);
  // Paging continues strictly before the last record.
  const older = mock.history({ seed: 41, from: now - DAY, to: now, before: recent.nextBefore, limit: 5, ...windows });
  assert.ok(Date.parse(older.records[0].occurredAt) < recent.nextBefore);
  // Older than 72 hours: events only, without payloads; older than 30 days: nothing.
  const week = mock.history({ seed: 41, from: now - 10 * DAY, to: now - 5 * DAY, limit: 200, ...windows });
  assert.ok(week.records.length > 0 && week.records.every(row => row.kind !== "packet" && row.payloadHex === null && row.retention === "event"));
  assert.ok(week.records.some(row => row.kind === "error" && row.payloadNotice));
  assert.ok(week.records.some(row => row.kind === "connection" && /closed/.test(row.summary)));
  assert.equal(mock.history({ seed: 41, from: now - 40 * DAY, to: now - 31 * DAY, limit: 10, ...windows }).records.length, 0);
  // Filters.
  const errors = mock.history({ seed: 41, from: now - DAY, to: now, kinds: ["error"], limit: 200, ...windows });
  assert.ok(errors.records.length > 50 && errors.records.every(row => row.kind === "error" && row.error));
  const outbound = mock.history({ seed: 41, from: now - HOUR, to: now, direction: "outbound", limit: 200, ...windows });
  assert.ok(outbound.records.length > 0 && outbound.records.every(row => row.direction === "outbound"));
  // A silent period is visible as a closed connection followed by a reconnection.
  const connections = mock.history({ seed: 41, from: now - DAY, to: now, kinds: ["connection"], limit: 50, ...windows }).records;
  assert.ok(connections.some(row => /closed/.test(row.summary)) && connections.some(row => /opened|re-established/.test(row.summary)));
});

test("WC-04: history queries are validated and bounded", () => {
  const policy = retentionPolicy({});
  const now = Date.parse("2026-12-21T12:00:00Z");
  const fallback = historyQuery({}, now, policy);
  assert.deepEqual([fallback.to - fallback.from, fallback.limit, fallback.kinds, fallback.direction], [DAY, 100, null, null]);
  const chosen = historyQuery({ from: "2026-12-20T00:00:00Z", to: "2026-12-21T00:00:00+05:00", kind: "error", direction: "inbound", limit: "200" }, now, policy);
  assert.deepEqual([chosen.kinds, chosen.direction, chosen.limit], [["error"], "inbound", 200]);
  for (const query of [{ from: "yesterday" }, { from: "2026-12-21T11:00:00Z", to: "2026-12-21T10:00:00Z" }, { from: "2026-10-01T00:00:00Z" },
    { to: "2026-12-25T00:00:00Z" }, { kind: "raw" }, { direction: "none" }, { limit: "201" }, { limit: "0" }, { before: "soon" },
    { tenantId: "2" }, { kind: ["error", "packet"] }]) {
    assert.throws(() => historyQuery(query, now, policy), { status: 400 }, JSON.stringify(query));
  }
  assert.equal(historyQuery({ format: "csv" }, now, policy, true).limit, 5000);
  assert.throws(() => historyQuery({ format: "csv" }, now, policy), { status: 400 });
});
