import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

// AUTODEV-03: workspace search links open a list page with ?<param>=<id>. Once the list has loaded, the requested
// record's element (id `${prefix}-${id}`) is brought into view and focused, once per request. A record that is not in
// the list is reported as missing, so the page can say so instead of silently showing everything.
export function useRequestedRecord(param, items, prefix = param) {
  const [params] = useSearchParams();
  const value = params.get(param) ?? "";
  const requested = /^[1-9]\d*$/.test(value) ? value : null;
  const shown = useRef(null);
  useEffect(() => {
    if (!requested || !items || shown.current === requested) return;
    const element = document.getElementById(`${prefix}-${requested}`);
    if (!element) return;
    shown.current = requested;
    element.scrollIntoView({ block: "center" });
    element.focus({ preventScroll: true });
  }, [items, prefix, requested]);
  return { requested, missing: Boolean(requested && items && !items.some((item) => String(item.id) === requested)) };
}

export const requestedRecordClass = (selected) => selected ? " rounded-lg bg-action/10 ring-2 ring-action outline-none" : " outline-none";
