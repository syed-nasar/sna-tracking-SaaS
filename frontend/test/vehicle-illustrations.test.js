import assert from "node:assert/strict";
import { test } from "node:test";
import { ICON_KEYS, vehicleIconSvg } from "../src/components/vehicle-icon-catalog.js";
import { ILLUSTRATION_KEYS, ILLUSTRATION_KEYWORDS, illustrationCategory, vehicleIllustrationSvg } from "../src/components/vehicle-illustrations.js";

test("WC-06: every vehicle type has its own side-view illustration", () => {
  assert.equal(ILLUSTRATION_KEYS.length, 20);
  assert.deepEqual([...ILLUSTRATION_KEYS].sort(), [...ICON_KEYS].sort());
  const bodies = new Set();
  for (const key of ILLUSTRATION_KEYS) {
    const svg = vehicleIllustrationSvg(key);
    assert.match(svg, /^<svg class="vehicle-illustration [^"]*" data-illustration="[a-z_]+" viewBox="0 0 120 64" aria-hidden="true" focusable="false">/);
    assert.ok(svg.endsWith("</svg>"));
    assert.equal(svg.split("<svg").length - 1, 1);
    assert.ok(svg.includes(`data-illustration="${key}"`));
    // Side view, not the enlarged top-down map icon.
    assert.ok(!svg.includes(vehicleIconSvg(key)));
    assert.ok(/class="vi-tyre"/.test(svg), key + " has wheels");
    bodies.add(svg.replace(/vi-shade-\d+/g, "").replace(/data-illustration="[a-z_]+"/, ""));
    assert.ok(ILLUSTRATION_KEYWORDS[key], key + " has search words");
  }
  assert.equal(bodies.size, 20, "each illustration is distinct");
});

test("WC-06: accessible names are escaped and unknown types fall back to the generic artwork", () => {
  const svg = vehicleIllustrationSvg("van", { label: `Van <b>"x"</b> & co` });
  assert.match(svg, /role="img" aria-label="Van &#60;b&#62;&#34;x&#34;&#60;\/b&#62; &#38; co"/);
  assert.equal(illustrationCategory("spaceship"), "generic");
  assert.ok(vehicleIllustrationSvg(undefined).includes('data-illustration="generic"'));
  // Gradient ids are unique per instance so hidden copies never break visible ones.
  const ids = [vehicleIllustrationSvg("car"), vehicleIllustrationSvg("car")].map(s => /id="(vi-shade-\d+)"/.exec(s)[1]);
  assert.notEqual(ids[0], ids[1]);
  assert.ok(!Object.values(ILLUSTRATION_KEYWORDS).join(" ").match(/toyota|suzuki|honda|mazda|hino|isuzu|qingqi|hiace|coaster/i), "no brand names");
});
