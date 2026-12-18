import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { applicationDay, applicationDayBoundary, shiftCalendarDay } from "../src/services/application-time.js";
import { formatTimestamp } from "../src/components/design-system-format.js";

test("Karachi display and calendar days are independent of the host timezone", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["UTC", "Asia/Karachi", "America/New_York", "Asia/Dubai"]) {
      process.env.TZ = zone;
      for (const [input, expected] of [
        ["2026-12-17T16:52:00Z", /17 Dec 2026.*21:52:00/],
        ["2026-12-17T19:00:00Z", /18 Dec 2026.*00:00:00/],
        ["2026-12-31T20:00:00Z", /1 Jan 2027.*01:00:00/],
        ["2026-12-18T00:00:00Z", /18 Dec 2026.*05:00:00/],
      ]) assert.match(formatTimestamp(input, { locale: "en-GB", seconds: true }), expected);
      const today = applicationDay(new Date("2026-12-17T19:00:00Z"));
      assert.equal(today, "2026-12-18");
      assert.equal(shiftCalendarDay(today, -1), "2026-12-17");
      assert.equal(applicationDayBoundary(today), "2026-12-17T19:00:00.000Z");
      assert.equal(applicationDayBoundary(today, 1), "2026-12-18T19:00:00.000Z");
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("Calendar arithmetic keeps date-only values and rejects invalid input", () => {
  assert.equal(shiftCalendarDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftCalendarDay("2026-03-01", -1), "2026-02-28");
  assert.equal(applicationDayBoundary("2026-12-31", 1), "2026-12-31T19:00:00.000Z");
  for (const value of [null, undefined, "", "2026-02-30", "invalid"]) {
    assert.equal(applicationDayBoundary(value), null);
    assert.equal(formatTimestamp(value), "Unavailable");
  }
});
