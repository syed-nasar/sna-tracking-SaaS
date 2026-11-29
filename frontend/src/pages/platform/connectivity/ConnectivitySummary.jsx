import { Link } from "react-router-dom";
import { Activity, CircleAlert, CirclePause, Clock, Signal, TriangleAlert } from "lucide-react";
import { buttonClass, Input, panelClass, ReadState } from "./connectivity-ui";

export default function ConnectivitySummary({ data, error, onSave, busy, compact = false }) {
  return (
    <section className={panelClass+(compact?" dashboard-sim-panel":"")} aria-label="Connectivity summary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{compact&&<Signal aria-hidden="true" size={21}/>}SIM Expiry and Lifecycle</h2>
        {compact && <Link to="/platform/connectivity" className="text-sm text-accent">Manage SIMs and Plans</Link>}
      </div>
      <ReadState data={data} error={error} />
      {data && (
        <>
          <dl className={compact?"dashboard-sim-tiles":"grid grid-cols-2 gap-3 text-sm sm:grid-cols-5"}>
            {[
              ["Active", data.active, Activity, "positive"], ["Expiring Soon", data.expiringSoon, Clock, "caution"],
              ["Expired", data.expired, CircleAlert, "negative"], ["Suspended", data.suspended, CirclePause, "info"],
              ["Faulty", data.faulty, TriangleAlert, "special"],
            ].map(([label, count, Icon, tone]) => (
              <div key={label} className="rounded-lg bg-hover p-3" data-tone={tone}>
                {compact&&<Icon size={17} aria-hidden="true"/>}
                <dt className="text-muted">{label}</dt><dd className="text-xl font-semibold tabular-nums">{count ?? "Unavailable"}</dd>
              </div>
            ))}
          </dl>
          {!compact && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              onSave(new FormData(event.currentTarget).get("warningDays"));
            }}>
              <Input name="warningDays" label="Renewal Warning Days" type="number" min="1" max="365" value={data.warningDays} required />
              <button className={buttonClass} disabled={busy}>Save Warning Threshold</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
