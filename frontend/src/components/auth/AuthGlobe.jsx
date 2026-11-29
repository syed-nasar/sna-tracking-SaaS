import { useEffect, useRef, useState } from "react";
import land from "./land.json";

const radians = Math.PI / 180;
const point = (latitude, longitude) => {
  const a = latitude * radians, b = longitude * radians;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};
const dots = Array.from({ length: land.length / 2 }, (_, index) => point(land[index * 2] / 10, land[index * 2 + 1] / 10));
const nodes = [[49, 14], [28, 78], [-25, 28], [41, 115], [-7, 113], [39, -97], [-23, -45], [-26, 151]].map(pair => point(...pair));
const arcs = [[0, 1], [0, 2], [0, 3], [1, 4], [1, 3], [2, 4], [5, 6], [5, 0], [6, 2], [3, 7]].map(([a, b]) => {
  const from = nodes[a], to = nodes[b];
  const angle = Math.acos(from.reduce((sum, value, index) => sum + value * to[index], 0));
  return Array.from({ length: 41 }, (_, index) => {
    const t = index / 40, swell = 1 + Math.sin(t * Math.PI) * .12;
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
    let yaw = -42 * radians, tilt = 11 * radians, drag = null, resumeAt = 0;

    function draw() {
      if (!width || !height) return;
      const dark = root.dataset.theme === "dark";
      const r = Math.min(width * .416, height * .435), cx = width / 2, cy = height * .495;
      const sinY = Math.sin(yaw), cosY = Math.cos(yaw), sinT = Math.sin(tilt), cosT = Math.cos(tilt);
      const project = ([x, y, z]) => {
        const shifted = z * cosY - x * sinY;
        return [cx + (x * cosY + z * sinY) * r, cy - (y * cosT - shifted * sinT) * r, shifted * cosT + y * sinT];
      };

      ctx.clearRect(0, 0, width, height);
      const aura = ctx.createRadialGradient(cx, cy, r * .76, cx, cy, r * 1.25);
      aura.addColorStop(0, dark ? "#00c5ee24" : "#17aff43f");
      aura.addColorStop(.63, dark ? "#00afdf20" : "#00b9f42a");
      aura.addColorStop(1, "#00b9f400");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      const ocean = ctx.createRadialGradient(cx - r * .34, cy - r * .57, r * .06, cx, cy, r);
      for (const [at, color] of [[0, dark ? "#126084" : "#137ba9"], [.55, dark ? "#05243d" : "#07537f"],
        [.9, dark ? "#04182b" : "#086998"], [1, dark ? "#1acdf5" : "#70dfff"]]) ocean.addColorStop(at, color);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = ocean;
      ctx.fill();
      ctx.strokeStyle = dark ? "#5fe9ff" : "#e7fcff";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      const stride = width < 360 ? 3 : width < 490 ? 2 : 1;
      const sizes = [.68, 1.02, 1.35];
      const colors = dark ? ["#097592", "#00bacb", "#55f4f2"] : ["#52cee5", "#94ebff", "#defaff"];
      const paths = sizes.map(() => new Path2D());
      for (let index = 0; index < dots.length; index += stride) {
        const [x, y, depth] = project(dots[index]);
        if (depth <= 0) continue;
        const band = depth > .74 ? 2 : depth > .29 ? 1 : 0;
        const size = Math.max(.55, r / 230) * sizes[band];
        paths[band].rect(x - size / 2, y - size / 2, size, size);
      }
      paths.forEach((path, index) => { ctx.fillStyle = colors[index]; ctx.fill(path); });

      for (const [index, arc] of arcs.entries()) {
        ctx.beginPath();
        let visible = false;
        for (const sample of arc) {
          const [x, y, z] = project(sample);
          if (z <= 0) { visible = false; continue; }
          if (visible) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          visible = true;
        }
        ctx.strokeStyle = dark ? "#36f6e5aa" : "#d2ffffcf";
        ctx.lineWidth = 1;
        ctx.stroke();
        const [x, y, z] = project(arc[Math.floor((phase * .3 + index * .23) % 1 * (arc.length - 1))]);
        if (z > 0) {
          ctx.beginPath();
          ctx.arc(x, y, 2.4, 0, Math.PI * 2);
          ctx.fillStyle = "#e0ffff";
          ctx.fill();
        }
      }

      for (const node of nodes) {
        const [x, y, z] = project(node);
        if (z < .13) continue;
        const size = Math.max(4, r * .038);
        ctx.beginPath();
        ctx.moveTo(x, y + size * .7);
        ctx.bezierCurveTo(x - size * 2, y - size, x - size * .9, y - size * 2.9, x, y - size * 2.9);
        ctx.bezierCurveTo(x + size * .9, y - size * 2.9, x + size * 2, y - size, x, y + size * .7);
        ctx.fillStyle = dark ? "#008f94" : "#008687";
        ctx.strokeStyle = "#c9ffff";
        ctx.lineWidth = 1.6;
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
        if (!drag && now >= resumeAt) yaw += delta * .00012;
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
