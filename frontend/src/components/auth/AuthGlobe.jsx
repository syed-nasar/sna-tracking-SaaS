import { useEffect, useRef, useState } from "react";
import land from "./land.json";

const radians = Math.PI / 180;
const point = (latitude, longitude) => {
  const a = latitude * radians, b = longitude * radians;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};
const dots = Array.from({ length: land.length / 2 }, (_, index) => point(land[index * 2] / 10, land[index * 2 + 1] / 10));
// Interpolate only within cells whose four sampled corners are land.
const landRows = new Map();
for (let index = 0; index < land.length; index += 2) {
  const latitude = land[index], longitude = land[index + 1];
  if (!landRows.has(latitude)) landRows.set(latitude, new Set());
  landRows.get(latitude).add(longitude);
}
const interior = [];
for (const [latitude, row] of landRows) {
  const next = landRows.get(latitude + 15);
  if (!next) continue;
  const ordered = [...row];
  const step = ordered.slice(1).reduce((min, value, index) => Math.min(min, value - ordered[index]), Infinity);
  for (const longitude of row) {
    if (step > 40 || !row.has(longitude + step) || !next.has(longitude) || !next.has(longitude + step)) continue;
    interior.push(point((latitude + 7.5) / 10, (longitude + step / 2) / 10));
  }
}
const parallels = Array.from({ length: 11 }, (_, row) =>
  Array.from({ length: 121 }, (_, column) => point(row * 15 - 75, column * 3)));
const meridians = Array.from({ length: 24 }, (_, column) =>
  Array.from({ length: 61 }, (_, row) => point(row * 3 - 90, column * 15)));
const grid = [...parallels, ...meridians];
// A sparse, low-contrast sampling of the whole sphere, independent of land coverage.
const surfacePoints = Array.from({ length: 1100 }, (_, index) =>
  point(Math.asin(1 - 2 * (index + .5) / 1100) / radians, index * 137.507764));
const nodes = [[49, 14], [28, 78], [-25, 28], [41, 115], [-7, 113], [39, -97], [-23, -45], [-26, 151]].map(pair => point(...pair));
const arcs = [[0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [5, 6], [5, 0], [6, 2], [3, 7], [5, 3], [5, 7], [6, 7]].map(([a, b]) => {
  const from = nodes[a], to = nodes[b];
  const angle = Math.acos(from.reduce((sum, value, index) => sum + value * to[index], 0));
  return Array.from({ length: 65 }, (_, index) => {
    const t = index / 64, swell = 1 + Math.sin(t * Math.PI) * (.055 + angle * .06);
    return from.map((value, axis) => (value * Math.sin(angle * (1 - t)) + to[axis] * Math.sin(angle * t)) * swell / Math.sin(angle));
  });
});

export default function AuthGlobe() {
  const canvas = useRef(null);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element.getContext("2d", { alpha: true });
    if (!ctx) {
      queueMicrotask(() => { if (element.isConnected) setAvailable(false); });
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    let width = 0, height = 0, frame = 0, previous = 0, phase = 0;
    const neutralTilt = 15 * radians;
    let yaw = -46 * radians, tilt = neutralTilt, drag = null, resumeAt = 0;
    let lighting;

    function prepareLighting(r, cx, cy, dark) {
      const glow = ctx.createRadialGradient(cx, cy, r * .79, cx, cy, r * 1.16);
      glow.addColorStop(0, dark ? "#02a9ff64" : "#45c7ff83");
      glow.addColorStop(.42, dark ? "#00b1ff36" : "#5fdaff60");
      glow.addColorStop(1, "#2abafa00");
      const ocean = ctx.createRadialGradient(cx - r * .39, cy - r * .62, 0, cx + r * .15, cy + r * .16, r * 1.18);
      const colors = dark ? ["#176a9b", "#0a3556", "#041c33", "#02101d"] :
        ["#a5e9ff", "#408cb9", "#14638e", "#104469"];
      [0, .41, .72, 1].forEach((stop, index) => ocean.addColorStop(stop, colors[index]));
      const rim = ctx.createLinearGradient(cx - r * .75, cy - r, cx + r * .8, cy + r);
      rim.addColorStop(0, dark ? "#c4fbff" : "#ffffff");
      rim.addColorStop(.3, dark ? "#25d9ffb8" : "#9aeaff");
      rim.addColorStop(.57, dark ? "#078ac64d" : "#65bded82");
      rim.addColorStop(.86, dark ? "#39dafaed" : "#adf4ff");
      rim.addColorStop(1, "#eaffff");
      const scatter = ctx.createRadialGradient(cx, cy, r * .7, cx, cy, r);
      scatter.addColorStop(0, "#00aeff00");
      scatter.addColorStop(.83, dark ? "#008bd224" : "#68d8ff55");
      scatter.addColorStop(1, dark ? "#20caff70" : "#a5f2ffa3");
      const route = ctx.createLinearGradient(cx - r, cy - r * .4, cx + r, cy + r * .35);
      route.addColorStop(0, dark ? "#2cdeffa3" : "#a5f8ffe8");
      route.addColorStop(.47, dark ? "#adfff6e8" : "#ffffff");
      route.addColorStop(1, dark ? "#1bdcffbf" : "#5ff5ffed");
      return {r, cx, cy, dark, glow, ocean, rim, scatter, route};
    }

    function draw() {
      if (!width || !height) return;
      const dark = root.dataset.theme === "dark";
      const r = Math.min(width * .417, height * .421), cx = width / 2, cy = height * .49;
      const sinY = Math.sin(yaw), cosY = Math.cos(yaw), sinT = Math.sin(tilt), cosT = Math.cos(tilt);
      const project = ([x, y, z]) => {
        const shifted = z * cosY - x * sinY;
        return [cx + (x * cosY + z * sinY) * r, cy - (y * cosT - shifted * sinT) * r, shifted * cosT + y * sinT];
      };

      ctx.clearRect(0, 0, width, height);
      if (!lighting || lighting.dark !== dark || lighting.r !== r || lighting.cx !== cx || lighting.cy !== cy) {
        lighting = prepareLighting(r, cx, cy, dark);
      }
      ctx.fillStyle = lighting.glow;
      ctx.fillRect(cx - r * 1.16, cy - r * 1.16, r * 2.32, r * 2.32);
      if (!dark && r > 80) {
        const floor = cy + r * .98;
        ctx.save();
        ctx.translate(cx, floor);
        ctx.scale(1, .135);
        for (const [scale, opacity] of [[1.47, .42], [1.27, .65], [1.12, 1], [.94, .54], [.78, .95]]) {
          ctx.beginPath();
          ctx.arc(0, 0, r * scale, 0, Math.PI * 2);
          ctx.globalAlpha = opacity;
          ctx.strokeStyle = "#69d9f65c";
          ctx.lineWidth = 13;
          ctx.stroke();
          ctx.strokeStyle = "#f5ffff";
          ctx.lineWidth = scale === 1.12 ? 4.8 : 2.8;
          ctx.stroke();
        }
        ctx.restore();
      }
      if (r > 80) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-.29);
        ctx.setLineDash([.7, 6]);
        ctx.strokeStyle = dark ? "#42cffa80" : "#269ec975";
        ctx.lineWidth = .85;
        for (const scale of [1.07, 1.13, 1.18]) {
          ctx.beginPath();
          ctx.ellipse(0, 0, r * scale, r * (scale - .23), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = lighting.ocean;
      ctx.fill();
      ctx.fillStyle = lighting.scatter;
      ctx.fill();
      ctx.strokeStyle = lighting.rim;
      ctx.lineWidth = r > 90 ? 2 : .8;
      ctx.stroke();

      function trace(samples, visible) {
        let joined = false;
        for (const sample of samples) {
          const [x, y, depth] = project(sample);
          if (!visible(depth, x, y)) { joined = false; continue; }
          if (joined) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          joined = true;
        }
      }

      const front = depth => depth > 0;
      if (r > 64) {
        ctx.beginPath();
        for (const line of grid) trace(line, front);
        ctx.strokeStyle = dark ? "#9bd9ed2b" : "#d7f4ff50";
        ctx.lineWidth = .65;
        ctx.stroke();
        const texture = new Path2D();
        for (const sample of surfacePoints) {
          const [x, y, depth] = project(sample);
          if (depth > .12) texture.rect(x, y, .65 + depth * .55, .45);
        }
        ctx.fillStyle = dark ? "#a7dde357" : "#effaff80";
        ctx.fill(texture);
      }

      const stride = width < 360 ? 3 : width < 490 ? 2 : 1;
      const sizes = [.58, .9, 1.13, 1.28];
      const colors = dark ? ["#0786c6b7", "#08b4e9e6", "#48def3", "#b1fff6"] :
        ["#82d8f7be", "#b8f4ffed", "#e4fcff", "#ffffff"];
      const paths = sizes.map(() => new Path2D());
      function plotLand(points, step, weight) {
        for (let index = 0; index < points.length; index += step) {
          const [x, y, depth] = project(points[index]);
          if (depth <= 0) continue;
          const light = depth * .66 + (cx - x + cy - y) / r * .24;
          const band = light > .73 ? 3 : light > .49 ? 2 : light > .22 ? 1 : 0;
          const size = Math.max(.65, r / 155) * sizes[band] * weight;
          paths[band].rect(x - size / 2, y - size / 2, size, size);
        }
      }
      plotLand(dots, stride, 1);
      if (r >= 145) plotLand(interior, stride, .75);
      paths.forEach((path, index) => { ctx.fillStyle = colors[index]; ctx.fill(path); });

      const clearsLimb = (depth, x, y) => depth <= 0 && (x - cx) ** 2 + (y - cy) ** 2 > r ** 2;
      const routes = r < 64 ? arcs.slice(0, 8) : arcs;
      for (const [index, arc] of routes.entries()) {
        ctx.beginPath();
        trace(arc, clearsLimb);
        ctx.strokeStyle = dark ? "#6dc9de54" : "#397b9f65";
        ctx.lineWidth = .7;
        ctx.stroke();
        ctx.beginPath();
        trace(arc, front);
        if (r > 90) {
          ctx.strokeStyle = dark ? "#00d5ea25" : "#73f8ff52";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
        ctx.strokeStyle = lighting.route;
        ctx.lineWidth = r > 90 ? 1.65 : .8;
        ctx.stroke();
        const position = (phase * .18 + index * .23) % 1 * (arc.length - 1);
        const next = Math.min(Math.floor(position) + 1, arc.length - 1);
        const from = arc[Math.floor(position)];
        const [x, y, z] = project(from.map((value, axis) => value + (arc[next][axis] - value) * (position % 1)));
        if (z > 0) {
          ctx.beginPath();
          ctx.arc(x, y, r > 90 ? 7 : 2, 0, Math.PI * 2);
          ctx.fillStyle = dark ? "#54f9ef40" : "#efffff86";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x, y, r > 90 ? 2.3 : .9, 0, Math.PI * 2);
          ctx.fillStyle = "#f0ffff";
          ctx.fill();
        }
      }

      for (const node of nodes) {
        const [x, y, z] = project(node);
        if (z < .13) continue;
        const size = Math.max(2.3, r * .043) * (.55 + z * .45);
        const beacon = ctx.createRadialGradient(x, y, 0, x, y, size * 3.2);
        beacon.addColorStop(0, "#b4fff6d9");
        beacon.addColorStop(.36, dark ? "#1ef2e984" : "#18f3f0a8");
        beacon.addColorStop(1, "#22eafa00");
        ctx.fillStyle = beacon;
        ctx.fillRect(x - size * 3.2, y - size * 3.2, size * 6.4, size * 6.4);
        ctx.beginPath();
        ctx.ellipse(x, y + size * .7, size * 1.3, size * .43, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "#a6fff3ba";
        ctx.lineWidth = r > 90 ? 1.1 : .65;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + size * .7);
        ctx.bezierCurveTo(x - size * 2, y - size, x - size * .9, y - size * 2.9, x, y - size * 2.9);
        ctx.bezierCurveTo(x + size * .9, y - size * 2.9, x + size * 2, y - size, x, y + size * .7);
        ctx.fillStyle = dark ? "#087d8b" : "#0ca5a8";
        ctx.strokeStyle = "#e1ffff";
        ctx.lineWidth = r > 90 ? 2.1 : .8;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - size * 1.65, size * .37, 0, Math.PI * 2);
        ctx.fillStyle = "#f3ffff";
        ctx.fill();
      }
    }

    function schedule() {
      if (!frame && width && height && !document.hidden && !reduced.matches) frame = requestAnimationFrame(animate);
    }
    function animate(now) {
      frame = 0;
      if (now - previous >= 30) {
        const delta = previous ? Math.min(65, now - previous) : 0;
        previous = now;
        if (!drag && now >= resumeAt) {
          yaw = (yaw + delta * .000065 * Math.min(1, (now - resumeAt) / 400)) % (Math.PI * 2);
          tilt += (neutralTilt - tilt) * (1 - Math.exp(-delta / 3100));
        }
        phase += delta / 1000;
        draw();
      }
      schedule();
    }
    function syncMotion() {
      cancelAnimationFrame(frame);
      frame = previous = 0;
      draw();
      schedule();
    }
    function resize() {
      width = element.clientWidth;
      height = element.clientHeight;
      const density = Math.min(devicePixelRatio || 1, 1.5);
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      ctx.setTransform(density, 0, 0, density, 0, 0);
      syncMotion();
    }
    function start(event) {
      if (!event.isPrimary || event.button !== 0 || reduced.matches) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      element.setPointerCapture(event.pointerId);
    }
    function move(event) {
      if (drag?.id !== event.pointerId) return;
      yaw += (event.clientX - drag.x) * .009;
      tilt = Math.max(-.9, Math.min(.9, tilt + (event.clientY - drag.y) * .007));
      drag.x = event.clientX;
      drag.y = event.clientY;
      draw();
    }
    function stop(event) {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      resumeAt = performance.now() + 850;
    }
    const handlers = { pointerdown: start, pointermove: move, pointerup: stop, pointercancel: stop, lostpointercapture: stop };
    const sizeObserver = new ResizeObserver(resize);
    const themeObserver = new MutationObserver(draw);
    sizeObserver.observe(element);
    themeObserver.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", syncMotion);
    reduced.addEventListener("change", syncMotion);
    for (const [name, handler] of Object.entries(handlers)) element.addEventListener(name, handler);
    return () => {
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      themeObserver.disconnect();
      document.removeEventListener("visibilitychange", syncMotion);
      reduced.removeEventListener("change", syncMotion);
      for (const [name, handler] of Object.entries(handlers)) element.removeEventListener(name, handler);
    };
  }, []);

  return <div className="auth-globe" aria-hidden="true" data-fallback={!available || undefined}>
    {available && <canvas ref={canvas} />}
  </div>;
}
