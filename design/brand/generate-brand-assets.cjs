// WC-15 Phase 2: derives the compact SNA mark and the app/favicon tile from the APPROVED SNA Technologies logo
// (frontend/src/components/auth/sna-logo-light.png and sna-logo-dark.png). Pixels are cropped and resampled only;
// nothing is redrawn, recoloured or reproportioned. The tile background is the logo's own navy (#111D2C).
//
// Run from the repository root:  node design/brand/generate-brand-assets.cjs
// Uses pngjs from backend/node_modules (already a project dependency); no new package.
const fs = require("fs");
const path = require("path");
const { PNG } = require(path.resolve(__dirname, "../../backend/node_modules/pngjs"));

const root = path.resolve(__dirname, "../..");
const read = file => PNG.sync.read(fs.readFileSync(path.join(root, file)));
const write = (file, png) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), PNG.sync.write(png));
  console.log("wrote", file, png.width + "x" + png.height);
};

// Bounding box of the leftmost opaque column run (the hexagon mark), measured from the alpha channel.
function markBox(png) {
  const { width, height, data } = png;
  const opaque = (x, y) => data[(y * width + x) * 4 + 3] > 24;
  let x = 0;
  while (x < width && ![...Array(height).keys()].some(y => opaque(x, y))) x++;
  const x0 = x;
  while (x < width && [...Array(height).keys()].some(y => opaque(x, y))) x++;
  const x1 = x - 1;
  let y0 = height, y1 = 0;
  for (let y = 0; y < height; y++) for (let i = x0; i <= x1; i++) if (opaque(i, y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1 };
}

// Square crop around the mark with proportional padding, on a transparent canvas.
function cropSquare(png, box, padRatio) {
  const w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1;
  const side = Math.round(Math.max(w, h) * (1 + 2 * padRatio));
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const ox = Math.round(cx - side / 2), oy = Math.round(cy - side / 2);
  const out = new PNG({ width: side, height: side });
  out.data.fill(0);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sx = ox + x, sy = oy + y;
    // Only pixels of the mark itself: never pick up the wordmark beside it.
    if (sx < box.x0 || sx > box.x1 || sy < 0 || sy >= png.height) continue;
    const s = (sy * png.width + sx) * 4, d = (y * side + x) * 4;
    png.data.copy(out.data, d, s, s + 4);
  }
  return out;
}

// Area-average resampling with premultiplied alpha (no colour shift at soft edges).
function resize(src, size) {
  const out = new PNG({ width: size, height: size });
  const scale = src.width / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx0 = x * scale, sx1 = (x + 1) * scale, sy0 = y * scale, sy1 = (y + 1) * scale;
    let r = 0, g = 0, b = 0, a = 0, total = 0;
    for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
      const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0), wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
      const w = wx * wy, i = (sy * src.width + sx) * 4, al = src.data[i + 3] / 255;
      r += src.data[i] * al * w; g += src.data[i + 1] * al * w; b += src.data[i + 2] * al * w; a += al * w; total += w;
    }
    const o = (y * size + x) * 4;
    out.data[o] = a ? Math.round(r / a) : 0; out.data[o + 1] = a ? Math.round(g / a) : 0;
    out.data[o + 2] = a ? Math.round(b / a) : 0; out.data[o + 3] = Math.round((a / total) * 255);
  }
  return out;
}

// Rounded navy tile with the (white and blue) mark composited on top. radiusRatio 0 gives a full square (maskable).
function tile(mark, size, { radiusRatio, inset }) {
  const out = new PNG({ width: size, height: size });
  const navy = [17, 29, 44], r = size * radiusRatio;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Coverage of the rounded square, 4x4 supersampled for a smooth edge.
    let cover = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const px = x + (i + 0.5) / 4, py = y + (j + 0.5) / 4;
      const dx = Math.max(r - px, px - (size - r), 0), dy = Math.max(r - py, py - (size - r), 0);
      if (r === 0 || dx * dx + dy * dy <= r * r) cover++;
    }
    const o = (y * size + x) * 4;
    out.data[o] = navy[0]; out.data[o + 1] = navy[1]; out.data[o + 2] = navy[2]; out.data[o + 3] = Math.round((cover / 16) * 255);
  }
  const inner = Math.round(size * (1 - 2 * inset));
  const m = resize(mark, inner), off = Math.round((size - inner) / 2);
  for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) {
    const s = (y * inner + x) * 4, d = ((y + off) * size + (x + off)) * 4, a = m.data[s + 3] / 255;
    if (!a) continue;
    for (let c = 0; c < 3; c++) out.data[d + c] = Math.round(m.data[s + c] * a + out.data[d + c] * (1 - a));
  }
  return out;
}

const light = read("frontend/src/components/auth/sna-logo-light.png");
const dark = read("frontend/src/components/auth/sna-logo-dark.png");
const markLight = cropSquare(light, markBox(light), 0.04);
const markDark = cropSquare(dark, markBox(dark), 0.04);

// Compact mark for in-app use (collapsed sidebar, header): navy+blue on light surfaces, white+blue on dark.
write("frontend/src/assets/brand/sna-mark-light.png", resize(markLight, 128));
write("frontend/src/assets/brand/sna-mark-dark.png", resize(markDark, 128));
// Favicon and app icons: the white+blue mark on the logo's navy, legible on light and dark browser tabs (D-24).
for (const size of [16, 32, 48]) write(`frontend/public/brand/sna-icon-${size}.png`, tile(markDark, size, { radiusRatio: 0.18, inset: size <= 16 ? 0.08 : 0.12 }));
write("frontend/public/brand/sna-icon-180.png", tile(markDark, 180, { radiusRatio: 0, inset: 0.16 }));
write("frontend/public/brand/sna-icon-192.png", tile(markDark, 192, { radiusRatio: 0.18, inset: 0.14 }));
write("frontend/public/brand/sna-icon-512.png", tile(markDark, 512, { radiusRatio: 0.18, inset: 0.14 }));
write("frontend/public/brand/sna-icon-maskable-512.png", tile(markDark, 512, { radiusRatio: 0, inset: 0.24 }));
