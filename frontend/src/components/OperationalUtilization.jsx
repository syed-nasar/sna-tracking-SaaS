import { formatCount } from "./design-system-format";
import { DAY_STATUS, REASON_LABELS, floorPercent, reasonSummary, roundPercent, utilizationHeadline } from "./operational-utilization";

const panel = "min-w-0 rounded-panel border border-line bg-panel p-4";
const hours = seconds => `${Math.round(seconds / 360) / 10} h`;

export function UtilizationHeadline({ summary, threshold, scope, compact = false }) {
  const headline = utilizationHeadline(summary, threshold);
  const reasons = reasonSummary(summary.reasons);
  return <div className="space-y-2" aria-label="Operational utilization">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h3 className="font-semibold">{headline.label}</h3>
      {headline.value && <p className="text-2xl font-semibold">{headline.value}</p>}
    </div>
    <p className="text-sm text-muted">{headline.detail}</p>
    <dl className={`grid gap-2 text-sm ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
      <div><dt className="text-muted">Eligible vehicle-days</dt><dd className="font-semibold">{summary.eligible}</dd></div>
      <div><dt className="text-muted">Utilized</dt><dd className="font-semibold">{summary.utilized}</dd></div>
      <div><dt className="text-muted">Not utilized</dt><dd className="font-semibold">{summary.nonUtilized}</dd></div>
      <div><dt className="text-muted">Insufficient observation</dt><dd className="font-semibold">{summary.insufficient}</dd></div>
    </dl>
    {summary.insufficientWithMovement > 0 && <p className="text-sm text-muted">
      {formatCount(summary.insufficientWithMovement, "insufficiently observed day")} had verified movement but {summary.insufficientWithMovement === 1 ? "is" : "are"} not counted as utilized.
    </p>}
    {reasons.length > 0 && <p className="text-sm text-muted">{reasons.join(" · ")}</p>}
    <p className="text-xs text-muted">
      Operational utilization counts vehicle-days with verified movement among continuously observed days. It is separate from tracking capacity utilization. Missing telemetry is never counted as non-use.
      {scope?.selected ? " Selected vehicles only; this is not a complete fleet total." : ""}
    </p>
  </div>;
}

export function UtilizationReport({ result }) {
  return <>
    <section className={panel}><UtilizationHeadline summary={result.fleet} threshold={result.thresholdPercent} scope={result.scope} /></section>
    {result.vehicles.length > 0 && <div className="ds-table-frame max-w-full overflow-x-auto" role="region" tabIndex={0} aria-label="Utilization by vehicle">
      <table className="ds-table w-full whitespace-nowrap bg-panel text-left text-sm">
        <thead className="bg-hover"><tr>
          {["Vehicle", "Eligible days", "Utilized", "Not utilized", "Insufficient", "Coverage", "Utilization"].map(name => <th scope="col" key={name}>{name}</th>)}
        </tr></thead>
        <tbody>{result.vehicles.map(row => <tr className="border-t border-line" key={row.vehicleId}>
          <th scope="row" className="font-medium">{row.vehicle}<span className="block text-xs text-muted">{row.registration || "—"}</span></th>
          <td>{row.eligible}</td><td>{row.utilized}</td><td>{row.nonUtilized}</td><td>{row.insufficient}</td>
          <td>{floorPercent(row.coveragePercent)}</td>
          <td>{row.utilizationPercent == null ? (row.eligible ? "Withheld" : "Not eligible") : roundPercent(row.utilizationPercent)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {result.rows.length > 0 && <div className="ds-table-frame max-w-full overflow-x-auto" role="region" tabIndex={0} aria-label="Vehicle-day evidence">
      <table className="ds-table w-full whitespace-nowrap bg-panel text-left text-sm">
        <thead className="bg-hover"><tr>
          {["Vehicle", "Day", "Status", "Eligible time", "Evidence"].map(name => <th scope="col" key={name}>{name}</th>)}
        </tr></thead>
        <tbody>{result.rows.map(row => <tr className="border-t border-line" key={`${row.vehicleId}:${row.day}`}>
          <th scope="row" className="font-medium">{row.vehicle}</th>
          <td>{row.day}</td>
          <td>{DAY_STATUS[row.status]}</td>
          <td>{hours(row.eligibleSeconds)}{row.inProgress ? " · in progress" : row.partialEligibility ? " · partial day" : ""}</td>
          <td>{row.reason ? REASON_LABELS[row.reason] : row.verifiedMovement ? "Verified trip" : "Observed without movement"}
            {row.reason && row.verifiedMovement ? " · verified trip" : ""}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </>;
}
