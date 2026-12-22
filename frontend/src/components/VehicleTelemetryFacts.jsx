import { formatTimestamp } from "./design-system-format";
import { telemetryFacts } from "./vehicle-telemetry";

// WC-12: tracker telemetry with units and honest availability states.
export default function VehicleTelemetryFacts({ vehicle, className = "tracking-detail-fields", now, omit = [] }) {
  const facts = telemetryFacts(vehicle, { now, formatTime: value => formatTimestamp(value) }).filter(fact => !omit.includes(fact.key));
  return <dl className={`vehicle-telemetry ${className}`} aria-label="Device telemetry">
    {facts.map(fact => <div key={fact.key} data-telemetry={fact.key} data-state={["Unavailable", "Unknown", "Not reported"].includes(fact.value) ? (fact.value === "Unavailable" ? "unavailable" : "unknown") : fact.note ? "last-known" : "reported"}>
      <dt>{fact.label}</dt>
      <dd title={fact.title}>{fact.value}{fact.detail && <span className="block text-muted">{fact.detail}</span>}
        {fact.note && <span className="block text-muted">{fact.note}</span>}</dd>
    </div>)}
  </dl>;
}
