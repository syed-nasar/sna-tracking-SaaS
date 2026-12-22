import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "./WorkspaceUi";

// UI-IMP-09a (Step 43.6): the themed replacement for window.confirm. `ask` resolves true when the user confirms and
// false when they cancel, press Escape or the page leaves, so a call site keeps its existing control flow:
//   if (!(await ask({ title, description, confirmLabel, destructive }))) return;
// Render `dialog` once in the component. A second request while one is open cancels the first.
export function useConfirm() {
  const [request, setRequest] = useState(null);
  const pending = useRef(null);
  const settle = useCallback((confirmed) => {
    const resolve = pending.current;
    pending.current = null;
    setRequest(null);
    resolve?.(confirmed);
  }, []);
  const ask = useCallback((options) => new Promise((resolve) => {
    pending.current?.(false);
    pending.current = resolve;
    setRequest(options);
  }), []);
  useEffect(() => () => pending.current?.(false), []);
  const dialog = request && <ConfirmDialog title={request.title} description={request.description}
    confirmLabel={request.confirmLabel} destructive={request.destructive}
    onClose={() => settle(false)} onConfirm={() => settle(true)} />;
  return [ask, dialog];
}
