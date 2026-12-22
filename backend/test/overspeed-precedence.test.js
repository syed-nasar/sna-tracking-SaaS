// Step 43.6 D-04: overspeed rule precedence (pure).
const test = require("node:test");
const assert = require("node:assert/strict");
const precedence = require("../src/services/overspeed-precedence");

const rule = (id, threshold, scope = {}) => ({ id: String(id), tenant_id: "1", type: "overspeed", enabled: true, threshold,
  vehicle_id: scope.vehicle ?? null, group_id: scope.group ?? null });
const vehicle = { id: "10", tenant_id: "1", group_id: "5" };

test("vehicle beats group beats tenant, whatever the thresholds", () => {
  const rules = [rule(1, 60), rule(2, 70, { group: "5" }), rule(3, 140, { vehicle: "10" })];
  const { effective, superseded } = precedence.resolve(precedence.applicable(rules, vehicle));
  assert.equal(effective.id, "3");
  assert.deepEqual(superseded.map(s => [s.rule.id, s.reason]), [["2", "more_specific_rule"], ["1", "more_specific_rule"]]);
});

test("within one scope the lower limit wins; an exact tie goes to the older rule, deterministically", () => {
  const rules = [rule(9, 100), rule(4, 80), rule(12, 80)];
  for (const order of [rules, [...rules].reverse()]) {
    const { effective, superseded } = precedence.resolve(order);
    assert.equal(effective.id, "4");
    assert.deepEqual(superseded.map(s => [s.rule.id, s.reason]), [["12", "older_rule"], ["9", "stricter_threshold"]]);
  }
  assert.equal(precedence.resolve([rule("10", 80), rule("9", 80)]).effective.id, "9", "ids compare as numbers, not text");
});

test("only rules aimed at this vehicle, its group or the whole tenant apply", () => {
  const rules = [rule(1, 80), rule(2, 70, { group: "6" }), rule(3, 60, { vehicle: "11" }), { ...rule(4, 50), enabled: false },
    { ...rule(5, 40), type: "offline" }, { ...rule(6, 30), tenant_id: "2" }];
  assert.deepEqual(precedence.applicable(rules, vehicle).map(r => r.id), ["1"]);
  assert.deepEqual(precedence.applicable(rules, { ...vehicle, group_id: null }).map(r => r.id), ["1"]);
  assert.deepEqual(precedence.resolve([]), { effective: null, superseded: [] });
  assert.equal(precedence.scopeOf(rule(1, 1, { group: "5" })), "group");
});
