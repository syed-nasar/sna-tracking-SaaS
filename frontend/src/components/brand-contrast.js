// WC-08: WCAG 2.x contrast checks for reseller brand colours.
const HEX = /^#[0-9a-f]{6}$/i;

export function luminance(hex) {
  if (!HEX.test(hex || "")) return null;
  const channel = index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  if (x === null || y === null) return null;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Checks for how a brand colour is used: as a button with white text, and as text or an outline on the
// light and dark surfaces of the product. 4.5:1 for text, 3:1 for interface elements (WCAG 1.4.3, 1.4.11).
export function brandContrast(color, { light = "#ffffff", dark = "#131d2a" } = {}) {
  if (!HEX.test(color || "")) return null;
  const checks = [
    { key: "button", label: "White text on the brand colour", ratio: contrastRatio("#ffffff", color), minimum: 4.5 },
    { key: "light", label: "Brand colour on the light theme", ratio: contrastRatio(color, light), minimum: 3 },
    { key: "dark", label: "Brand colour on the dark theme", ratio: contrastRatio(color, dark), minimum: 3 },
  ].map(check => ({ ...check, ratio: Math.round(check.ratio * 100) / 100, passes: check.ratio >= check.minimum }));
  return { color: color.toLowerCase(), checks, passes: checks.every(check => check.passes) };
}
