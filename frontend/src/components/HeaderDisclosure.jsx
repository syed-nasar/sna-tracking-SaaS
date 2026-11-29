import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

export default function HeaderDisclosure({ label, trigger, children, onToggle, className = "" }) {
  const details = useRef(null);
  const summary = useRef(null);
  const { key } = useLocation();

  useEffect(() => {
    const element = details.current;
    function dismissOutside(event) {
      if (element.open && !element.contains(event.target)) element.open = false;
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, []);

  useEffect(() => { details.current.open = false; }, [key]);

  function close(restoreFocus = false) {
    details.current.open = false;
    if (restoreFocus) summary.current?.focus();
  }

  return <details ref={details} className="relative" onToggle={event => onToggle?.(event.currentTarget.open)}
    onKeyDown={event => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.stopPropagation();
      close(true);
    }}>
    <summary ref={summary} aria-label={label} className="ds-button list-none [&::-webkit-details-marker]:hidden">
      {trigger}
    </summary>
    <div className={`workspace-disclosure absolute end-0 top-full mt-2 rounded-panel border border-line bg-elevated p-2 shadow-overlay ${className}`}
      onClick={event => { if (event.target.closest("[data-close-disclosure]")) close(true); }}>
      {children}
    </div>
  </details>;
}
