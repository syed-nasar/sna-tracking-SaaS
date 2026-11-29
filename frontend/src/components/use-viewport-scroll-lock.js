import { useCallback, useLayoutEffect, useRef } from "react";

export default function useViewportScrollLock(active) {
  const savedScroll = useRef(null);
  const captureScroll = useCallback(() => {
    if (!savedScroll.current) savedScroll.current = { x: window.scrollX, y: window.scrollY };
  }, []);

  useLayoutEffect(() => {
    if (!active) return undefined;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const scroll = savedScroll.current ?? { x: window.scrollX, y: window.scrollY };
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previousOverflow;
      savedScroll.current = null;
      requestAnimationFrame(() => requestAnimationFrame(() =>
        window.scrollTo({ left: scroll.x, top: scroll.y, behavior: "instant" })));
    };
  }, [active]);

  return captureScroll;
}
