import assert from "node:assert/strict";
import { test } from "node:test";
import { brandContrast, contrastRatio } from "../src/components/brand-contrast.js";

test("WC-08: brand colour contrast follows WCAG ratios", () => {
  assert.equal(Math.round(contrastRatio("#ffffff", "#000000")), 21);
  assert.equal(contrastRatio("#fff", "#000000"), null);
  const blue = brandContrast("#1D4ED8");
  assert.equal(blue.color, "#1d4ed8");
  assert.equal(blue.checks.find(c => c.key === "button").passes, true);
  assert.equal(blue.checks.find(c => c.key === "light").passes, true);
  const yellow = brandContrast("#ffe066");
  assert.equal(yellow.passes, false);
  assert.equal(yellow.checks.find(c => c.key === "button").passes, false);
  assert.equal(brandContrast(null), null);
});
