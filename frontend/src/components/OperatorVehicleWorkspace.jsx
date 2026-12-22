import { useEffect, useRef, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatCount, formatTimestamp } from "./design-system-format";
import { vehicleIconKey } from "./vehicle-icons";
import { APPLICATION_TIME_LABEL, APPLICATION_TIME_ZONE, applicationDay, applicationDayBoundary, shiftCalendarDay } from "../services/application-time";
import { TripRoute, VehicleHistoryTable } from "../pages/VehicleReportsPage";
import PositionHistoryExport from "./PositionHistoryExport";

// WC-03 / WC-D05: sections of the unified Platform and Reseller vehicle workspace. Every request goes to the
// operator's own API (`client`, `base`), which scopes the vehicle to the operator and records the operator's identity.
const sentence = text => text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
const message = (error, fallback) => error.response?.data?.message || fallback;

function useResource(client, path, revision = 0, valid = data => data && typeof data === "object" && !Array.isArray(data)) {
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    client.get(path, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(valid(data) ? { path, revision, data } : { path, revision, error: "This information is unavailable." }); })
      .catch(error => { if (!controller.signal.aborted) setState({ path, revision, error: message(error, "This information is unavailable.") }); });
    return () => controller.abort();
    // `valid` is a pure shape check chosen by the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, path, revision]);
  return state?.path === path && state.revision === revision ? state : null;
}

function Panel({ title, label, description, children, actions }) {
  return <section className="grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4" aria-label={label ?? title}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{title}</h2>{actions}</div>
    {description && <p className="text-sm text-muted">{description}</p>}
    {children}
  </section>;
}

// Photograph: the customer's own content-checked upload rules (JPG, PNG or WebP up to 5 MB); no address is ever accepted.
export function OperatorVehiclePhoto({ client, base, vehicleId, canEdit }) {
  const [revision, setRevision] = useState(0);
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const input = useRef(null);
  const path = `${base}/${vehicleId}/image`;
  useEffect(() => {
    const controller = new AbortController();
    let url = null;
    client.get(path, { signal: controller.signal, responseType: "blob" })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!(data instanceof Blob) || !data.type.startsWith("image/")) { setImage({ revision, url: null }); return; }
        url = URL.createObjectURL(data); setImage({ revision, url });
      })
      .catch(() => { if (!controller.signal.aborted) setImage({ revision, url: null }); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [client, path, revision]);
  async function change(file) {
    setBusy(true); setFeedback(null);
    try {
      if (file) {
        const body = new FormData(); body.set("image", file); body.set("imageType", "photo");
        await client.post(path, body);
      } else await client.delete(path);
      setFeedback({ tone: "positive", text: file ? "Photo saved." : "Photo removed." }); setRevision(value => value + 1);
    } catch (error) { setFeedback({ tone: "negative", text: message(error, "The photo could not be changed.") }); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  const current = image?.revision === revision ? image : null;
  return <Panel title="Vehicle Photo" description="The customer sees the same photo. Changes are recorded under your name.">
    <div className="grid min-h-40 place-items-center overflow-hidden rounded-lg border border-line bg-hover">
      {!current ? <span className="text-sm text-muted">Loading photo</span>
        : current.url ? <img className="max-h-64 w-full object-contain" src={current.url} alt="Vehicle photo" />
          : <span className="text-sm text-muted">No photo uploaded</span>}
    </div>
    {canEdit && <div className="flex flex-wrap gap-2">
      <input ref={input} id={`operator-photo-${vehicleId}`} className="operator-photo-input sr-only" type="file" accept="image/jpeg,image/png,image/webp"
        disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) void change(file); }} />
      <label htmlFor={`operator-photo-${vehicleId}`} className="ds-button operator-photo-pick cursor-pointer" data-variant="secondary" aria-disabled={busy}>
        {current?.url ? "Replace Photo" : "Upload Photo"}</label>
      {current?.url && <Button variant="danger" disabled={busy} onClick={() => void change(null)}>Remove Photo</Button>}
    </div>}
    {feedback && <p role={feedback.tone === "negative" ? "alert" : "status"} className={`text-sm text-${feedback.tone}`}>{feedback.text}</p>}
  </Panel>;
}

// Installed tracker's SIM and the installation history of the vehicle.
export function OperatorVehicleConnectivity({ client, base, vehicleId }) {
  const state = useResource(client, `${base}/${vehicleId}/connectivity`);
  const sim = state?.data?.sim;
  return <Panel title="SIM and Connectivity" description="The SIM of the tracker currently installed in this vehicle. Carrier status and data usage are not integrated yet.">
    {!state && <StateNotice loading>Loading connectivity</StateNotice>}
    {state?.error && <StateNotice error>{state.error}</StateNotice>}
    {state?.data && (!state.data.device ? <p className="text-sm">No tracker is installed, so no SIM is linked.</p>
      : !sim?.simId ? <p className="text-sm">Tracker {state.data.device.name} has no SIM recorded.</p>
        : <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[["Tracker", state.data.device.name], ["SIM", sim.maskedSimReference], ["Operator", sim.operatorName], ["Status", sim.lifecycle],
            ["Plan", sim.planName], ["Expires", sim.expiresAt ? formatTimestamp(sim.expiresAt) : null],
            ["Days remaining", sim.daysRemaining == null ? null : formatCount(sim.daysRemaining, "day")]].map(([label, value]) =>
            <div key={label} className="min-w-0"><dt className="text-muted">{label}</dt><dd className="break-words font-medium">{value ?? "Not recorded"}</dd></div>)}
        </dl>)}
  </Panel>;
}

export function OperatorInstallationHistory({ client, base, vehicleId }) {
  const state = useResource(client, `${base}/${vehicleId}/installation-history`, 0, data => Array.isArray(data?.installations));
  const rows = state?.data?.installations ?? [];
  return <Panel title="Installation History" description={`Current and completed tracker installations. Times are shown in ${APPLICATION_TIME_LABEL}.`}>
    {!state && <StateNotice loading>Loading installation history</StateNotice>}
    {state?.error && <StateNotice error>{state.error}</StateNotice>}
    {state?.data && (rows.length === 0 ? <p className="text-sm">No tracker has been installed in this vehicle.</p> :
      <ol className="grid gap-2" aria-label="Installations">{rows.map((row, index) => <li key={`${row.installedAt}:${index}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 text-sm">
        <span className="min-w-0 break-words"><strong>{row.identifier ?? "Tracker"}</strong>
          <span className="block text-muted">{formatTimestamp(row.installedAt)} to {row.endedAt ? formatTimestamp(row.endedAt) : "now"}
            {row.reason ? ` · ${row.reason.replaceAll("_", " ")}` : ""}</span></span>
        <StatusBadge tone={row.status === "current" ? "positive" : "neutral"}>{row.status === "current" ? "Installed" : "Completed"}</StatusBadge>
      </li>)}</ol>)}
  </Panel>;
}

const listed = data => Array.isArray(data?.items);
const SOURCE = { platform: "SNA Platform", reseller: "Reseller", gps: "GPS tracker", command: "Vehicle security" };
// onRoute(at): opens Trips and Playback focused on the alert time (route parity with the customer workspace).
export function OperatorVehicleActivity({ client, base, vehicleId, onRoute }) {
  const alerts = useResource(client, `${base}/${vehicleId}/alerts`, 0, listed);
  const audit = useResource(client, `${base}/${vehicleId}/audit`, 0, listed);
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <Panel title="Alerts" description="The latest alerts raised for this vehicle.">
      {!alerts && <StateNotice loading>Loading alerts</StateNotice>}
      {alerts?.error && <StateNotice error>{alerts.error}</StateNotice>}
      {alerts?.data && (alerts.data.items.length === 0 ? <p className="text-sm">No alerts recorded.</p> :
        <ul className="grid gap-2" aria-label="Vehicle alerts">{alerts.data.items.map(row => <li key={row.id} className="rounded-lg border border-line p-3 text-sm">
          <span className="flex flex-wrap items-center justify-between gap-2"><strong className="break-words">{row.message}</strong>
            <StatusBadge tone={row.severity === "critical" ? "negative" : row.severity === "warning" ? "warning" : "neutral"}>{sentence(row.severity)}</StatusBadge></span>
          <span className="flex flex-wrap items-center justify-between gap-2 text-muted">{formatTimestamp(row.occurredAt)}
            {onRoute && row.occurredAt && <Button variant="ghost" onClick={() => onRoute(row.occurredAt)} aria-label={`View route at ${formatTimestamp(row.occurredAt)}`}>View Route</Button>}</span></li>)}</ul>)}
    </Panel>
    <Panel title="Activity Trail" description="Operator actions, tracker changes and security events for this vehicle, newest first.">
      {!audit && <StateNotice loading>Loading activity</StateNotice>}
      {audit?.error && <StateNotice error>{audit.error}</StateNotice>}
      {audit?.data && (audit.data.items.length === 0 ? <p className="text-sm">No activity recorded.</p> :
        <ul className="grid max-h-[32rem] gap-2 overflow-y-auto" aria-label="Vehicle activity">{audit.data.items.map((row, index) =>
          <li key={`${row.at}:${index}`} className="rounded-lg border border-line p-3 text-sm">
            <strong className="break-words">{sentence(row.action.replace(/^vehicle\./, "").replaceAll(/[._]/g, " "))}</strong>
            <span className="block text-muted break-words">{SOURCE[row.source] ?? row.source} · {row.actor} · {formatTimestamp(row.at)}</span>
          </li>)}</ul>)}
    </Panel>
  </div>;
}

// Trips, stops and route playback from verified installation history. Periods are Karachi calendar days (WC-D01).
const PERIODS = [["today", "Today", 0, 0], ["yesterday", "Yesterday", -1, -1], ["week", "Last 7 Days", -6, 0]];
const focusInstant = value => { const at = typeof value === "string" ? Date.parse(value) : NaN; return Number.isFinite(at) ? at : null; };
// focusTime (ISO): an alert time. The panel opens that calendar day and selects the verified trip covering it.
export function OperatorVehicleTrips({ client, base, vehicleId, focusTime = null }) {
  const focusAt = focusInstant(focusTime);
  const focusDay = focusAt == null ? null : applicationDay(new Date(focusAt));
  const [period, setPeriod] = useState(focusDay ? "focus" : "today");
  const [focusHandled, setFocusHandled] = useState(focusAt == null);
  const [focusNotice, setFocusNotice] = useState("");
  const [type, setType] = useState("trips");
  const [selected, setSelected] = useState(null);
  const [route, setRoute] = useState(null);
  const [exportError, setExportError] = useState("");
  const icon = useResource(client, `${base}/${vehicleId}/map-icon`);
  const today = applicationDay();
  const [, , startOffset, endOffset] = PERIODS.find(([key]) => key === period) ?? [];
  const firstDay = period === "focus" ? focusDay : shiftCalendarDay(today, startOffset);
  const lastDay = period === "focus" ? focusDay : shiftCalendarDay(today, endOffset);
  const params = new URLSearchParams({ from: applicationDayBoundary(firstDay),
    to: applicationDayBoundary(lastDay, 1), timezone: APPLICATION_TIME_ZONE });
  const query = params.toString();
  const history = useResource(client, `${base}/${vehicleId}/history/${type}?${query}`, 0, data => Array.isArray(data?.rows));
  useEffect(() => {
    if (!selected) return undefined;
    const controller = new AbortController();
    client.get(`${base}/${vehicleId}/history/trips/${selected.id}?${query}`, { signal: controller.signal, timeout: 45000 })
      .then(({ data }) => { if (!controller.signal.aborted) setRoute({ id: selected.id, data }); })
      .catch(error => { if (!controller.signal.aborted) setRoute({ id: selected.id, error: message(error, "The route is unavailable.") }); });
    return () => controller.abort();
  }, [client, base, vehicleId, selected, query]);
  // Focus once, when the focused day's trips arrive (state adjusted during render, not in an effect).
  if (!focusHandled && period === "focus" && type === "trips" && history?.data) {
    setFocusHandled(true);
    const covering = history.data.rows.find(row => Date.parse(row.start) <= focusAt && focusAt <= Date.parse(row.end));
    if (covering) setSelected(covering);
    else setFocusNotice(`No verified trip on this page covers ${formatTimestamp(new Date(focusAt).toISOString())}. The vehicle may have been stationary, or no trusted GPS history covers that moment.`);
  }
  const shownRoute = route?.id === selected?.id ? route : null;
  return <Panel title="Trips and Playback" description={`Trips and stops from this vehicle's verified installation history, by ${APPLICATION_TIME_LABEL} calendar day. Each view is recorded under your name.`}>
    <div className="ds-field-row">
      <label className="ds-field">Period
        <select className="field-control" value={period} onChange={event => { setPeriod(event.target.value); setSelected(null); setFocusNotice(""); }}>
          {focusDay && <option value="focus">{`Alert day (${focusDay})`}</option>}
          {PERIODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <div className="flex gap-1" role="group" aria-label="History type">{[["trips", "Trips"], ["stops", "Stops"]].map(([key, label]) =>
        <Button key={key} variant={type === key ? "primary" : "secondary"} aria-pressed={type === key}
          onClick={() => { setType(key); setSelected(null); }}>{label}</Button>)}</div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Position history export">
        <PositionHistoryExport client={client} path={`${base}/${vehicleId}/history/export`} params={params} onError={setExportError} /></div>
    </div>
    {exportError && <StateNotice error>{exportError}</StateNotice>}
    {focusNotice && <StateNotice>{focusNotice}</StateNotice>}
    {!history && <StateNotice loading>Loading {type}</StateNotice>}
    {history?.error && <StateNotice error>{history.error}</StateNotice>}
    {history?.data && (history.data.rows.length === 0 ? <p className="text-sm">No {type} were recorded in this period.</p>
      : <VehicleHistoryTable result={{ ...history.data, type }} onOpen={trip => { setSelected(trip); setRoute(null); }} />)}
    {selected && !shownRoute && <StateNotice loading>Loading route</StateNotice>}
    {shownRoute?.error && <StateNotice error>{shownRoute.error}</StateNotice>}
    {shownRoute?.data && <TripRoute key={selected.id} trip={shownRoute.data.trip} route={shownRoute.data.route}
      iconKey={icon?.data ? vehicleIconKey(icon.data.icon) : null} />}
  </Panel>;
}
