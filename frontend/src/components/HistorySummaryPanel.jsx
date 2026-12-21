import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { applicationDay, shiftCalendarDay } from "../services/application-time";
import { formatCount } from "./design-system-format";
import { StateNotice } from "./WorkspaceUi";

// WC-09 / WC-D02: detailed routes and playback cover the last 30 days; trip and stop summaries are kept for
// 12 months. This panel reads the stored summaries only, so it never loads raw GPS points.
const valid = data => data && Array.isArray(data.rows) && data.retention && typeof data.retention.summaryMonths === "number";
const hours = seconds => seconds == null ? "—" : `${(seconds / 3600).toFixed(1)} h`;
const month = value => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(value + "-01T00:00:00Z"));

export default function HistorySummaryPanel() {
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const today = applicationDay();
    const from = shiftCalendarDay(today.slice(0, 8) + "01", 0);
    const start = new Date(from + "T00:00:00Z");
    start.setUTCMonth(start.getUTCMonth() - 11);
    tenantApi.get("/reports/history-summary", { params: { from: start.toISOString().slice(0, 10), to: today }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(valid(data) ? { revision, data } : { revision, error: "Summaries are unavailable." }); })
      .catch(error => { if (!controller.signal.aborted) setState({ revision, error: error.response?.data?.message || "Summaries are unavailable." }); });
    return () => controller.abort();
  }, [revision]);
  const current = state?.revision === revision ? state : null;
  return <section className="ds-panel grid min-w-0 gap-3 p-4" aria-labelledby="history-summary-title">
    <div>
      <h2 id="history-summary-title" className="text-lg font-semibold">12-Month Trip Summary</h2>
      <p className="text-sm text-muted">Monthly totals kept for {current?.data?.retention.summaryMonths ?? 12} months. Detailed routes and playback cover the last {current?.data?.retention.detailDays ?? 30} days. Months are Pakistan calendar months.</p>
    </div>
    {!current && <StateNotice loading>Loading summaries</StateNotice>}
    {current?.error && <StateNotice error onRetry={() => setRevision(value => value + 1)}>{current.error}</StateNotice>}
    {current?.data && (current.data.rows.length === 0
      ? <StateNotice>No stored summaries yet. Summaries are saved as verified trip reports are viewed.</StateNotice>
      : <div className="relative overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">Monthly trip summaries by vehicle</caption>
        <thead><tr className="text-muted"><th className="p-2">Month</th><th className="p-2">Vehicle</th><th className="p-2">Trips</th><th className="p-2">Distance</th>
          <th className="p-2">Moving</th><th className="p-2">Stopped</th><th className="p-2">Max Speed</th></tr></thead>
        <tbody>{current.data.rows.map(row => <tr key={`${row.month}-${row.vehicleId}`} className="border-t border-line">
          <td className="p-2">{month(row.month)}</td>
          <td className="p-2"><span className="font-semibold">{row.vehicle}</span>{row.registration && <span className="block text-muted">{row.registration}</span>}</td>
          <td className="p-2">{formatCount(row.trips, "trip")}</td>
          <td className="p-2">{row.distance == null ? "Unknown" : `${row.distance.toFixed(1)} km`}{row.partial && <span className="block text-muted">Partial: some trips had GPS gaps</span>}</td>
          <td className="p-2">{hours(row.moving)}</td><td className="p-2">{hours(row.stopped)}</td>
          <td className="p-2">{row.maxSpeed == null ? "Unknown" : `${row.maxSpeed.toFixed(0)} km/h`}</td>
        </tr>)}</tbody></table></div>)}
  </section>;
}
