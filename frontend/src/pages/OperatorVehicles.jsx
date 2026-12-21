import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { resellerGroups } from "../components/workspace-navigation";
import { BackLink, Button, ConfirmDialog, PageHeader, SearchField, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import OperatorVehicleDialog from "../components/OperatorVehicleDialog";
import { useAuth } from "../context/auth-context";
import { platformApi, resellerApi } from "../services/api";
import WorkspaceSharing from "./WorkspaceSharing";
import WorkspaceSecurity from "./WorkspaceSecurity";
import OperatorVehiclePosition from "../components/OperatorVehiclePosition";
import OperatorVehicleGps from "../components/OperatorVehicleGps";
import VehicleIconPicker from "../components/VehicleIconPicker";
import OperatorVehicleDiagnostics from "../components/OperatorVehicleDiagnostics";
import { ResellerVehicleFleet } from "../components/ResellerFleet";
import { OperatorInstallationHistory, OperatorVehicleActivity, OperatorVehicleConnectivity, OperatorVehiclePhoto, OperatorVehicleTrips } from "../components/OperatorVehicleWorkspace";

// PO Decision 4 / VEH-ON-BEHALF-01: Platform and Reseller administrators act on customer vehicles under
// their own identity. The server limits resellers to their assigned customers. WC-03 / WC-D05: both operators share one
// workspace (edit, photo, GPS lifecycle, SIM, history, playback, alerts, audit); adding vehicles and fleet details
// stay with the reseller's customer onboarding.
const CONFIG = {
  platform: { client: platformApi, api: "/platform/vehicles", path: id => `/platform/vehicles/${id}/actions`, back: "/platform/vehicles", backLabel: "Back to Vehicle Directory", gps: true, edit: true,
    customer: id => `/platform/customers/${id}`, subscriptions: () => "/platform/billing?tab=tracking" },
  reseller: { client: resellerApi, api: "/reseller/vehicles", path: id => `/reseller/vehicles/${id}`, back: "/reseller/vehicles", backLabel: "Back to Customer Vehicles", gps: true, edit: true, add: true, fleet: true,
    customer: id => `/reseller/customers/${id}`, subscriptions: id => `/reseller/customers/${id}` },
};
const failure = error => error.response?.data?.message || "Vehicles are unavailable.";

function VehicleList({ config }) {
  const [search, setSearch] = useState("");
  const [state, setState] = useState(null);
  // Optional customer filter, e.g. from a reseller customer's detail page.
  const tenantId = useSearchParams()[0].get("tenantId") ?? "";
  const navigate = useNavigate();
  const [adding, setAdding] = useState(null);
  const canAdd = config.add && /^[1-9]\d{0,18}$/.test(tenantId);
  const customerName = state?.items?.[0]?.customer.name ?? "this customer";
  // UVW-13: reseller-assisted single-window onboarding (vehicle, tracker, category and SIM details together).
  const [onboarding, setOnboarding] = useState(null);
  async function add(request) {
    setAdding(current => ({ ...current, busy: true, error: null }));
    try {
      const { data } = await config.client.post(`/reseller/customers/${tenantId}/onboarding`, request);
      navigate(config.path(data.vehicle.id));
    } catch (error) {
      setAdding({ busy: false, error: error.response?.data?.message || "The vehicle could not be added." });
    }
  }
  function openAdd() {
    setAdding({ busy: false, error: null });
    setOnboarding(null);
    config.client.get(`/reseller/customers/${tenantId}/onboarding/options`)
      .then(({ data }) => setOnboarding(data))
      .catch(error => setOnboarding({ error: error.response?.data?.message || "Tracker options are unavailable." }));
  }
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const customer = /^[1-9]\d{0,18}$/.test(tenantId) ? `&tenantId=${tenantId}` : "";
      config.client.get(`${config.api}?search=${encodeURIComponent(search)}${customer}`, { signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setState(Array.isArray(data?.items) ? data : { error: "Vehicles are unavailable." }); })
        .catch(error => { if (!controller.signal.aborted) setState({ error: failure(error) }); });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [config, search, tenantId]);
  return <section className="grid gap-3 rounded-panel border border-line bg-panel p-4">
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 grow"><SearchField showLabel label="Search Vehicles" value={search} maxLength={100} placeholder="Vehicle, registration or customer" onChange={setSearch} /></div>
      {canAdd && <Button variant="primary" onClick={openAdd}>Add Vehicle</Button>}
    </div>
    {adding && <OperatorVehicleDialog customerName={customerName} busy={adding.busy} error={adding.error}
      onboarding={onboarding} onSubmit={add} onClose={() => setAdding(null)} />}
    {!state && <StateNotice loading>Loading vehicles</StateNotice>}
    {state?.error && <StateNotice error>{state.error}</StateNotice>}
    {state?.items && (state.items.length === 0 ? <p>No vehicles match.</p> :
      <ul className="grid gap-2" aria-label="Customer vehicles">{state.items.map(item => <li key={item.id}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 text-sm">
        <span className="min-w-0"><Link className="font-semibold text-accent break-words" to={config.path(item.id)}>{item.name}</Link>
          <span className="block text-muted break-words">{item.registrationNumber ?? "No registration"} · {item.customer.name} · {item.customer.customerType === "personal" ? "Personal" : "Business"}</span></span>
        <span className="flex gap-2">{item.archived && <StatusBadge tone="neutral">Archived</StatusBadge>}
          <StatusBadge tone={item.gpsInstalled ? "positive" : "neutral"}>{item.gpsInstalled ? "GPS installed" : "No GPS"}</StatusBadge></span>
      </li>)}</ul>)}
    {state?.pagination?.hasMore && <p className="text-sm text-muted">Showing the first {state.items.length}. Refine the search to narrow the results.</p>}
  </section>;
}

const SECTIONS = [["overview", "Overview"], ["tracking", "Tracking and Playback"], ["gps", "GPS and SIM"], ["activity", "Alerts and Activity"],
  ["sharing", "Sharing and Security"], ["diagnostics", "Diagnostics"]];

function WorkspaceTabs({ section, onChange }) {
  // Arrow, Home and End keys move between tabs (WAI-ARIA tabs pattern); the panel is labelled by its tab.
  function move(event, index) {
    const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1
      : event.key === "Home" ? 0 : event.key === "End" ? SECTIONS.length - 1 : null;
    if (next == null) return;
    event.preventDefault();
    const target = SECTIONS[(next + SECTIONS.length) % SECTIONS.length][0];
    onChange(target);
    requestAnimationFrame(() => document.getElementById(`vehicle-tab-${target}`)?.focus());
  }
  return <div className="operator-workspace-tabs flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Vehicle workspace sections">
    {SECTIONS.map(([key, label], index) => <button key={key} id={`vehicle-tab-${key}`} type="button" role="tab" aria-selected={section === key}
      aria-controls={`vehicle-panel-${key}`} tabIndex={section === key ? 0 : -1} onKeyDown={event => move(event, index)} onClick={() => onChange(key)}
      className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${section === key ? "border-accent text-accent" : "border-transparent text-muted hover:text-ink"}`}>
      {label}</button>)}
  </div>;
}

function VehicleActions({ config, id }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("section");
  const section = SECTIONS.some(([key]) => key === requested) ? requested : "overview";
  const choose = next => setParams(current => { const copy = new URLSearchParams(current); copy.set("section", next); return copy; }, { replace: true });
  const [state, setState] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saved, setSaved] = useState(false);
  const [archiving, setArchiving] = useState(null);
  async function archive() {
    setArchiving({ busy: true });
    try {
      await config.client.delete(`${config.api}/${id}`);
      setState(current => ({ ...current, archived: true })); setArchiving(null); setSaved(false);
    } catch (error) { setArchiving({ busy: false, error: error.response?.data?.message || "The vehicle could not be archived." }); }
  }
  useEffect(() => {
    const controller = new AbortController();
    config.client.get(`${config.api}/${id}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(data?.id ? data : { error: "This vehicle is unavailable." }); })
      .catch(error => { if (!controller.signal.aborted) setState({ error: failure(error) }); });
    return () => controller.abort();
  }, [config, id]);
  async function save(details) {
    setEditing(current => ({ ...current, busy: true, error: null })); setSaved(false);
    try {
      const { data } = await config.client.patch(`${config.api}/${id}`, details);
      setState(current => ({ ...current, ...data })); setEditing(null); setSaved(true);
    } catch (error) {
      setEditing({ busy: false, error: error.response?.data?.message || "The vehicle could not be updated." });
    }
  }
  if (!state) return <StateNotice loading>Loading vehicle</StateNotice>;
  if (state.error) return <StateNotice error>{state.error}</StateNotice>;
  return <div className="grid gap-4">
    <p className="text-sm text-muted break-words">{state.customer.name} · {state.customer.customerType === "personal" ? "Personal customer" : "Business customer"}
      {state.registrationNumber ? ` · ${state.registrationNumber}` : ""}</p>
    <WorkspaceTabs section={section} onChange={choose} />
    <div id={`vehicle-panel-${section}`} role="tabpanel" aria-labelledby={`vehicle-tab-${section}`} className="grid gap-4">
    {section === "overview" && <>
    {/* UVW-14 / WC-03: one workspace per vehicle for SNA Platform and Resellers; every change is recorded under the operator's name. */}
    <section className="grid gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Vehicle details">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Vehicle Details</h2>
        {config.edit && !state.archived && <span className="flex flex-wrap gap-2"><Button onClick={() => { setSaved(false); setEditing({ busy: false, error: null }); }}>Edit Vehicle</Button>
          <Button variant="danger" onClick={() => setArchiving({ busy: false })}>Archive Vehicle</Button></span>}
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[["Name", state.name], ["Registration", state.registrationNumber], ["Make and model", [state.make, state.model].filter(Boolean).join(" ")],
          ["Status", state.archived ? "Archived" : state.status === "inactive" ? "Inactive" : "Active"]].map(([label, value]) =>
          <div key={label} className="min-w-0"><dt className="text-muted">{label}</dt><dd className="break-words font-medium">{value || "Not recorded"}</dd></div>)}
      </dl>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link className="text-accent" to={config.customer(state.customer.id)}>Customer: {state.customer.name}</Link>
        <Link className="text-accent" to={config.subscriptions(state.customer.id)}>Tracking subscriptions</Link>
      </p>
      {saved && <p role="status" className="text-positive">Vehicle details saved.</p>}
      {editing && <OperatorVehicleDialog vehicle={state} busy={editing.busy} error={editing.error} onSubmit={save} onClose={() => setEditing(null)} />}
      {archiving?.error && <p role="alert" className="text-sm text-negative">{archiving.error}</p>}
      {archiving && !archiving.error && <ConfirmDialog title="Archive Vehicle" destructive confirmLabel="Archive Vehicle" busy={archiving.busy}
        description={`Archive ${state.name} for ${state.customer.name}? Its tracker is removed with its history kept, driver assignments end, and the vehicle leaves the customer's active fleet. The action is recorded under your name.`}
        onClose={() => setArchiving(null)} onConfirm={() => void archive()} />}
    </section>
    {config.fleet && state.fleet && !state.archived && <ResellerVehicleFleet vehicle={state} />}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <OperatorVehiclePhoto client={config.client} base={config.api} vehicleId={state.id} canEdit={config.edit && !state.archived} />
      {!state.archived && <VehicleIconPicker vehicleId={state.id} canEdit client={config.client} base={config.api} />}
    </div>
    </>}
    {section === "tracking" && <>
      <OperatorVehiclePosition client={config.client} base={config.api} vehicleId={state.id} />
      <OperatorVehicleTrips client={config.client} base={config.api} vehicleId={state.id} />
    </>}
    {section === "gps" && <>
      {config.gps && !state.archived && <OperatorVehicleGps client={config.client} base={config.api} vehicleId={state.id} />}
      {!state.archived && <OperatorVehicleConnectivity client={config.client} base={config.api} vehicleId={state.id} />}
      <OperatorInstallationHistory client={config.client} base={config.api} vehicleId={state.id} />
    </>}
    {section === "activity" && <OperatorVehicleActivity client={config.client} base={config.api} vehicleId={state.id} />}
    {section === "sharing" && <>
      <WorkspaceSharing vehicle={state} client={config.client} base={config.api} operator />
      <WorkspaceSecurity vehicle={state} client={config.client} base={config.api} reauthPath={`${config.api}/reauthenticate`} />
    </>}
    {section === "diagnostics" && (state.archived ? <StateNotice>Diagnostics are unavailable for an archived vehicle.</StateNotice>
      : <OperatorVehicleDiagnostics client={config.client} base={config.api} vehicleId={state.id} />)}
    </div>
  </div>;
}

export default function OperatorVehicles({ kind }) {
  const { id } = useParams();
  const { session } = useAuth();
  const config = CONFIG[kind];
  const content = <main className="mx-auto grid max-w-6xl gap-4 p-4 sm:p-6">
    {id && <BackLink to={config.back}>{config.backLabel}</BackLink>}
    <PageHeader title={id ? "Vehicle Workspace" : "Customer Vehicles"}
      description={id ? "Manage this customer vehicle's details, photo, tracker, SIM, tracking history, alerts, sharing, security and diagnostics. Every action is recorded under your name."
        : config.add ? "Choose a customer vehicle to manage, or open a customer to add a vehicle."
        : "Choose a customer vehicle to manage."} />
    {id ? <VehicleActions key={id} config={config} id={id} /> : <VehicleList config={config} />}
  </main>;
  if (kind === "platform") return content;
  return <AppShell reseller title="Reseller Workspace" workspaceLabel="Reseller"
    workspace={session?.profile?.display_name || "Reseller Workspace"} groups={resellerGroups}>{content}</AppShell>;
}
