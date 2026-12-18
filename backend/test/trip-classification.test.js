const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseClassification, merge, summarize } = require("../src/services/trip-classification");

const trip = (id, vehicleId, distance, duration, gaps = 0) => ({ id: id.repeat(64), vehicleId, distance, duration, gaps });

test("classification input accepts only approved manual categories and bounded text", () => {
  assert.deepEqual(parseClassification({ category: "business", reason: " Client visit ", notes: "", revision: 0 }),
    { category: "business", reason: "Client visit", notes: "", revision: 0 });
  for (const body of [
    { category: "commute", revision: 0 },
    { category: "personal" },
    { category: "personal", revision: -1 },
    { category: "personal", revision: 1.5 },
    { category: "personal", reason: "x".repeat(201), revision: 0 },
    { category: "personal", notes: "x".repeat(501), revision: 0 },
    { category: "personal", notes: "nul\0", revision: 0 },
    { category: "personal", reason: 5, revision: 0 },
    null,
  ]) assert.throws(() => parseClassification(body), { status: 400 });
});

test("stored classifications apply only to the matching verified trip and vehicle", () => {
  const trips = [trip("a", "1", 2, 60), trip("b", "1", 3, 120), trip("c", "2", null, 30, 1)];
  const rows = [
    { tripId: "a".repeat(64), vehicleId: "1", category: "business", reason: "Delivery", notes: "", revision: 2, updatedAt: "t" },
    // A row whose vehicle disagrees with the verified identity is ignored.
    { tripId: "c".repeat(64), vehicleId: "9", category: "personal", reason: "", notes: "", revision: 1, updatedAt: "t" },
  ];
  const merged = merge(trips, rows);
  assert.deepEqual(merged.map(row => [row.category, row.categoryRevision]), [["business", 2], ["unclassified", 0], ["unclassified", 0]]);
  assert.equal(merged[0].categoryReason, "Delivery");
  assert.equal(merged[1].distance, 3);
  // Classification adds metadata only; GPS-derived fields are unchanged and inputs are not mutated.
  merged.forEach((row, index) => {
    const { category, categoryReason, categoryNotes, categoryRevision, categoryUpdatedAt, ...gps } = row;
    assert.deepEqual(gps, trips[index]);
    assert.equal(trips[index].category, undefined);
  });
  const summary = Object.fromEntries(summarize(merged).map(row => [row.category, row]));
  assert.deepEqual(summary.business, { category: "business", trips: 1, distance: 2, duration: 60, partialDistance: false });
  assert.deepEqual(summary.unclassified, { category: "unclassified", trips: 2, distance: 3, duration: 150, partialDistance: true });
  assert.deepEqual(summary.personal, { category: "personal", trips: 0, distance: null, duration: 0, partialDistance: false });
});
