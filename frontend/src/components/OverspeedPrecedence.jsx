import { useEffect, useState } from "react";
import { StatusBadge } from "./WorkspaceUi";

// Step 43.6 D-04: which overspeed rule applies to each vehicle. Superseded rules stay configured and editable.
const SCOPE = { vehicle: "Vehicle", group: "Group", tenant: "All vehicles" };
const valid = data => Boolean(data && Array.isArray(data.rules) && Array.isArray(data.vehicles));

export default function OverspeedPrecedence({ client, base, revision }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    client.get(`${base}/overspeed-precedence`, { signal: controller.signal }).then(({ data: body }) => {
      if (valid(body)) { setData(body); setError(""); } else setError("Overspeed precedence is unavailable.");
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.response?.data?.message || "Overspeed precedence is unavailable."); });
    return () => controller.abort();
  }, [client, base, revision]);

  // Informational only: a load failure never blocks rule management, so it is a muted line, not an error banner.
  if (error) return <p className="text-sm text-muted">{error}</p>;
  if (!data || data.rules.length < 2) return null;
  const conflicts = data.vehicles.filter(row => row.superseded.length > 0);
  return <section className="grid min-w-0 gap-3 rounded-lg border border-line p-4" aria-label="Overspeed rule precedence">
    <h2 className="text-lg font-semibold">Overspeed Rule Precedence</h2>
    <p className="text-sm text-muted">{data.policy} Superseded rules stay saved and apply again when they become the most specific or strictest rule.</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[32rem] text-sm">
      <thead><tr className="text-left text-muted"><th className="py-1 pe-3">Rule</th><th className="py-1 pe-3">Scope</th><th className="py-1 pe-3">Limit</th>
        <th className="py-1 pe-3">Applies to</th><th className="py-1">Superseded for</th></tr></thead>
      <tbody>{data.rules.map(rule => <tr key={rule.id} className="border-t border-line">
        <td className="py-1 pe-3 break-words">{rule.name}</td><td className="py-1 pe-3">{SCOPE[rule.scope] ?? rule.scope}</td>
        <td className="py-1 pe-3">{rule.threshold} km/h</td><td className="py-1 pe-3">{rule.effectiveFor} {rule.effectiveFor === 1 ? "vehicle" : "vehicles"}</td>
        <td className="py-1">{rule.supersededFor > 0 ? <StatusBadge tone="caution">{rule.supersededFor} {rule.supersededFor === 1 ? "vehicle" : "vehicles"}</StatusBadge> : "None"}</td>
      </tr>)}</tbody>
    </table></div>
    {conflicts.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer">Vehicles with more than one overspeed rule ({conflicts.length})</summary>
      <ul className="mt-2 grid gap-2" aria-label="Overspeed precedence by vehicle">{conflicts.map(row => <li key={row.vehicle.id} className="grid gap-0.5">
        <span className="font-medium">{row.vehicle.name}{row.vehicle.registration ? ` (${row.vehicle.registration})` : ""}: {row.effective.name}, {row.effective.threshold} km/h</span>
        {row.superseded.map(rule => <span key={rule.id} className="text-muted">Not applied: {rule.name}, {rule.threshold} km/h. {rule.explanation}</span>)}
      </li>)}</ul>
    </details>}
    {data.truncated && <p className="text-sm text-muted">Showing the first 2,000 vehicles.</p>}
  </section>;
}
