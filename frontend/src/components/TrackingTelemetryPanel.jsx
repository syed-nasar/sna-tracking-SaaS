import { useEffect, useState } from "react";
import { ChevronDown, Gauge } from "lucide-react";
import { formatTimestamp } from "./design-system-format";
import { telemetryFacts } from "./vehicle-telemetry";

// FLT-17: a floating, collapsible summary of the selected vehicle's reported telemetry on the live map. It reuses the
// WC-12 facts (same units and Unknown / Unavailable / Last known states) and never estimates a value.
const NARROW = "(max-width: 40rem)";
const KEYS = ["connectivity", "speed", "heading", "ignition", "gsm", "battery", "lastValid"];

export default function TrackingTelemetryPanel({ vehicle, name }) {
  const [open, setOpen] = useState(() => !window.matchMedia?.(NARROW).matches);
  // Narrow viewports start, and become, collapsed so the panel never covers most of a phone-sized map.
  useEffect(() => {
    const query = window.matchMedia?.(NARROW);
    if (!query) return undefined;
    const collapse = event => { if (event.matches) setOpen(false); };
    query.addEventListener("change", collapse);
    return () => query.removeEventListener("change", collapse);
  }, []);
  if (!vehicle) return null;
  const facts = telemetryFacts(vehicle, { formatTime: value => formatTimestamp(value) })
    .filter(fact => KEYS.includes(fact.key))
    .sort((a, b) => KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
  const speed = facts.find(fact => fact.key === "speed")?.value;
  return <section className="tracking-telemetry-panel" data-open={open} aria-label={`Selected vehicle telemetry: ${name}`}>
    <button type="button" className="tracking-telemetry-toggle" aria-expanded={open} onClick={() => setOpen(value => !value)}
      title={open ? "Collapse telemetry" : "Expand telemetry"}>
      <Gauge size={15} aria-hidden="true" />
      <span className="tracking-telemetry-name">{name}</span>
      {!open && speed && <span className="tracking-telemetry-peek">{speed}</span>}
      <ChevronDown size={15} aria-hidden="true" className="tracking-telemetry-chevron" />
    </button>
    {open && <dl className="tracking-telemetry-facts">
      {facts.map(fact => <div key={fact.key} data-telemetry={fact.key}
        data-state={["Unavailable", "Unknown", "Not reported"].includes(fact.value) ? "unknown" : fact.note ? "last-known" : "reported"}>
        <dt>{fact.key === "lastValid" ? "Last Fix" : fact.label}</dt>
        <dd title={fact.title}>{fact.value}{fact.note && <small> · {fact.note}</small>}</dd>
      </div>)}
    </dl>}
  </section>;
}
