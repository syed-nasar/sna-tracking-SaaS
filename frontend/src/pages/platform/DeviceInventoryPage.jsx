import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { platformApi } from "../../services/api";
import { Button, PageHeader, RefreshButton, SearchField, StateNotice, StatusBadge } from "../../components/WorkspaceUi";
import AsyncCombobox from "../../components/AsyncCombobox";

import { auditActionLabel } from "./audit-action-label";
import { formatCount } from "../../components/design-system-format";
import DirectorySelector from "./DirectorySelector";
import UnknownDeviceConnections from "./UnknownDeviceConnections";
import DeviceDecommission from "./DeviceDecommission";
import RedirectionAssistant from "../../components/RedirectionAssistant";
import { Filter, Paging, ReadState } from "./PlatformOperationsUi";
import { activeFilters, usePlatformRead, label, date } from "./platform-operations-data";

// WC-03: customer and vehicle names open the customer record and the unified vehicle workspace.
const isId = value => /^[1-9]\d{0,18}$/.test(String(value ?? ""));
function CustomerName({ device, empty }) {
  if (device.resellerName) return <>Reseller · {device.resellerName}</>;
  if (!device.tenantName) return <>{empty}</>;
  return isId(device.tenantId) ? <Link className="text-accent hover:underline" to={`/platform/customers/${device.tenantId}`}>{device.tenantName}</Link> : <>{device.tenantName}</>;
}
function VehicleName({ device, empty }) {
  if (!device.vehicleName) return <>{empty}</>;
  return isId(device.vehicleId) ? <Link className="text-accent hover:underline" to={`/platform/vehicles/${device.vehicleId}/actions`}>{device.vehicleName}</Link> : <>{device.vehicleName}</>;
}
import { ActionFeedback, DataTable, FilterBar, Pagination } from "../../components/EnterpriseUi";
import { APPLICATION_TIME_ZONE, applicationDay, applicationDayBoundary } from "../../services/application-time";
import DateInput from "../../components/DateInput";

const inventoryFilters = [
  ["lifecycle", "Inventory Lifecycle", ["available","reserved","installed","faulty","retired"]],
  ["provisioningStatus", "Provisioning Status", ["legacy","pending","processing","retry","provisioned","failed","conflict"]],
  ["ownership", "Ownership", [["direct","Direct SNA"],["reseller","Reseller-Owned"]]],
  ["sim", "SIM Assignment", [["assigned","Assigned"],["unassigned","Unassigned"]]],
];

const endpoint = "/platform/devices/inventory";
const separator = " \u00B7 ";
const provisioningLabels = { legacy: "Unverified Legacy Mapping", pending: "Pending", processing: "Processing",
  retry: "Retry Scheduled", provisioned: "Provisioned", failed: "Failed", conflict: "Conflict Requires Review" };
const provisioningActive = (status) => ["pending", "processing", "retry"].includes(status);
const input = "field-control";
const panel = "ds-panel min-w-0 space-y-4 shadow-panel";
const action = "control";
const primary = "control control-primary";
const attributes = [
  ["uniqueId", "IMEI or unique identifier", 100],
  ["deviceName", "Device name", 150],
  ["manufacturer", "Manufacturer", 100],
  ["model", "Model", 100],
  ["serialNumber", "Serial number", 100],
  ["deviceType", "Device type", 100],
  ["purchaseReference", "Purchase reference", 150],
];

function DeviceForm({ device, busy, onSave, onCancel }) {
  const linked = Boolean(device?.traccarDeviceId);
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      onSave(Object.fromEntries(new FormData(event.currentTarget)));
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {attributes.map(([key, label, max]) => (
          <label className="ds-field" key={key}>{label}
            <input className={input} name={key} maxLength={max} defaultValue={device?.[key] ?? ""}
              required={key === "uniqueId" && !linked} disabled={key === "uniqueId" && linked} />
          </label>
        ))}
        <label className="ds-field">Purchase date
          <DateInput className={input} name="purchaseDate" defaultValue={device?.purchaseDate ?? ""} />
        </label>
      </div>
      <label className="ds-field">Inventory notes
        <textarea className={input} name="notes" maxLength={2000} rows={3} defaultValue={device?.notes ?? ""} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={busy}>{device ? "Save device" : "Add inventory device"}</button>
        {onCancel && <button type="button" className={action} disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

async function findAllocationCustomers(q, signal) {
  const { data } = await platformApi.get(endpoint + "/tenants", { params:{ q }, signal });
  return data.map(customer => ({ id:customer.id, label:`${customer.name} (${label(customer.customerType)}, ${customer.slug})` }));
}

function TenantChoice({ onChoose, disabled }) {
  const [customer, setCustomer] = useState(null);
  function select(next) {
    setCustomer(next);
    onChoose(next?.id ?? "");
  }
  return <div className="ds-field-group ds-lookup-row">
    <AsyncCombobox label="Customer" value={customer} onChange={select} search={findAllocationCustomers} disabled={disabled}/>
    {customer && <Button disabled={disabled} onClick={()=>select(null)}>Clear Customer</Button>}
  </div>;
}

function DeviceHistory({ url }) {
  const [cursors,setCursors]=useState([null]);
  const before=cursors.at(-1);
  const history=usePlatformRead(url+"/history",before ? new URLSearchParams({before}).toString() : "");

  return (
    <section className="space-y-3 border-t border-line pt-4">
      <h3 className="font-semibold">Device History</h3>
      <ReadState result={history}>{({data:records,nextCursor})=><>
      {!records.length&&<p className="text-sm text-muted">No device history on this page.</p>}
      <ul className="divide-y divide-line text-sm">
        {records?.map((entry) => (
          <li key={entry.id} className="space-y-1 break-words py-2">
            <p className="font-medium">{auditActionLabel(entry.action,"gps_device")}</p>
            <p className="text-muted">
              {date(entry.createdAt)} · {entry.actorName || "Migration baseline"}
              {entry.actorId ? ` (${entry.actorType} #${entry.actorId})` : ""}
            </p>
            <p className="text-muted">
              {Object.entries(entry.details).filter(([, value]) => value != null).map(([key, value]) =>
                `${key.replace(/([A-Z])/g, " $1")}: ${Array.isArray(value) ? value.join(", ") : value}`
              ).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      <Pagination label="Device History Pagination" cursor={{
        canPrevious:cursors.length>1,canNext:!!nextCursor,
        onPrevious:()=>setCursors(previous=>previous.slice(0,-1)),
        onNext:()=>setCursors(previous=>[...previous,nextCursor]),
      }}/>
      </>}</ReadState>
    </section>
  );
}

function InstallationControls({ device, url, busy, mutate }) {
  const [vehicles, setVehicles] = useState([]);
  const [vehicleId, setVehicleId] = useState("");
  const [error, setError] = useState("");
  const canInstall = Boolean(device.tenantId && device.traccarDeviceId &&
    ["reserved", "installed"].includes(device.lifecycleStatus));
  const target = vehicles.find((vehicle) => vehicle.id === vehicleId);

  useEffect(() => {
    if (!canInstall) return;
    const controller = new AbortController();
    platformApi.get(`${url}/vehicles`, { signal: controller.signal }).then(({ data }) => {
      setVehicles(data);
      setError("");
    }).catch((error) => {
      if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load vehicles.");
    });
    return () => controller.abort();
  }, [canInstall, url, device.tenantId, device.vehicleId]);

  if (!canInstall) return null;
  return (
    <section className="space-y-3">
      <label className="ds-field">Install on vehicle
        <select className={input} value={vehicleId} disabled={busy || !device.allocationReady} onChange={(event) => setVehicleId(event.target.value)}>
          <option value="">Select Vehicle</option>
          {vehicles.filter((vehicle) => vehicle.id !== device.vehicleId).map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.name}{vehicle.traccarDeviceId ? " (replace existing device)" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={action} disabled={busy || !target || !device.allocationReady} onClick={async () => {
          if (await mutate("put", "/installation", { vehicleId, expectedDeviceId: target.traccarDeviceId })) setVehicleId("");
        }}>{device.vehicleId ? "Move Installation" : "Install Device"}</button>
        {device.vehicleId && (
          <button className={action} disabled={busy} onClick={() => mutate("put", "/installation", {
            vehicleId: null, expectedDeviceId: device.traccarDeviceId,
          })}>Remove Installation</button>
        )}
      </div>
      {error && <StateNotice error>{error}</StateNotice>}
    </section>
  );
}

// Cadence evidence feeds customer operational utilization coverage. Without it, coverage is unknown.
function CadenceEvidence({ device, busy, mutate }) {
  const recorded = device.verifiedMaxReportIntervalSeconds != null;
  return <form className="space-y-2 border-t border-line pt-4" aria-label="Reporting cadence evidence" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void mutate("put", "/cadence", { maxReportIntervalSeconds: Number(form.get("seconds")),
      effectiveFrom: applicationDayBoundary(form.get("effectiveDay")), evidence: form.get("evidence") });
  }}>
    <h3 className="font-semibold">Verified Reporting Cadence</h3>
    <p className="text-sm text-muted">{recorded
      ? `Maximum ${device.verifiedMaxReportIntervalSeconds} seconds between reports in every tracker state, effective ${date(device.cadenceEffectiveFrom)}.`
      : "Not verified. Customer operational utilization treats days observed by this device as insufficiently observed."}</p>
    {recorded && <p className="break-words text-sm">{device.cadenceEvidence}</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="ds-field">Maximum interval between reports (seconds)
        <input className={input} name="seconds" type="number" min="10" max="86400" required defaultValue={device.verifiedMaxReportIntervalSeconds ?? ""} />
      </label>
      <label className="ds-field">Effective from ({APPLICATION_TIME_ZONE} day)
        <DateInput className={input} name="effectiveDay" max={applicationDay()} required
          defaultValue={recorded ? applicationDay(new Date(device.cadenceEffectiveFrom)) : ""} />
      </label>
    </div>
    <label className="ds-field">Verification evidence
      <textarea className={input} name="evidence" minLength={10} maxLength={500} required defaultValue={device.cadenceEvidence ?? ""} />
    </label>
    <p className="text-sm text-muted">Include parked and ignition-off heartbeats. Record only intervals verified from the tracker configuration or representative telemetry.</p>
    <div className="flex flex-wrap gap-2">
      <button className={action} disabled={busy}>Record Verified Cadence</button>
      {recorded && <button type="button" className={action} disabled={busy}
        onClick={() => mutate("put", "/cadence", { maxReportIntervalSeconds: null })}>Clear Cadence</button>}
    </div>
  </form>;
}

// VEH-IMMOB-01: installation evidence that this tracker and its immobilizer relay are compatible.
// Without it every remote command is rejected. Recording it never enables real command transmission.
function ImmobilizerEvidence({ url, revision, busy, mutate }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    platformApi.get(`${url}/immobilizer`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(data); })
      .catch(() => { if (!controller.signal.aborted) setState({ unavailable: true }); });
    return () => controller.abort();
  }, [url, revision]);
  if (!state) return null;
  if (state.unavailable) return <p className="border-t border-line pt-4 text-sm text-muted">Immobilizer compatibility is unavailable.</p>;
  const recorded = state.compatibility;
  return <form className="space-y-2 border-t border-line pt-4" aria-label="Immobilizer compatibility evidence" onSubmit={(event) => {
    event.preventDefault();
    void mutate("put", "/immobilizer", { evidence: new FormData(event.currentTarget).get("evidence") });
  }}>
    <h3 className="font-semibold">Immobilizer Compatibility</h3>
    <p className="text-sm text-muted">{recorded ? `Verified ${date(recorded.verifiedAt)}.`
      : "Not verified. Customers cannot request immobilization or mobilization for a vehicle using this device."}</p>
    <label className="ds-field">Installation and compatibility evidence
      <textarea className={input} name="evidence" minLength={10} maxLength={500} required defaultValue={recorded?.evidence ?? ""} />
    </label>
    <p className="text-sm text-muted">Record only a relay installation and command behaviour verified on this hardware. Real command transmission remains disabled in this release.</p>
    <div className="flex flex-wrap gap-2">
      <button className={action} disabled={busy}>Record Compatibility</button>
      {recorded && <button type="button" className={action} disabled={busy} onClick={() => mutate("put", "/immobilizer", { evidence: null })}>Clear Compatibility</button>}
    </div>
  </form>;
}
function DeviceDetails({ id, onClose, onChanged }) {
  const [device, setDevice] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [attempts, setAttempts] = useState([]);
  const [pollPaused, setPollPaused] = useState(false);
  const url = `${endpoint}/${id}`;
  // MIG-06: retirement goes through Decommissioning, with its preview and safeguards.
  const transitions = {
    available: ["faulty"],
    reserved: ["faulty"],
    installed: [],
    faulty: device?.tenantId ? ["reserved"] : ["available"],
    retired: [],
  };

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let polls = 0;
    const load = async () => {
      try {
        const [{ data }, { data: history }] = await Promise.all([
          platformApi.get(url, { signal: controller.signal }),
          platformApi.get(`${url}/provisioning`, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setDevice(data);
        setAttempts(history.data);
        if (provisioningActive(data.provisioningStatus)) {
          if (++polls < 30) timer = setTimeout(load, 4000);
          else setPollPaused(true);
        } else if (polls) onChanged();
      } catch (error) {
        if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load device.");
      }
    };
    void load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, revision, onChanged]);

  async function mutate(method, suffix, data) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await platformApi.request({ method, url: url + suffix, data });
      setPollPaused(false);
      setRevision((value) => value + 1);
      onChanged();
      const notices = {
        "/link":"Mapping verification request queued.",
        "/provisioning":data?.action==="retry"?"GPS provisioning retry requested.":"GPS provisioning request queued.",
        "/allocation":data?.action==="release"?"Customer allocation released.":
          data?.action==="transfer"?"GPS device transferred successfully.":"GPS device allocated successfully.",
        "/installation":data?.vehicleId?"GPS device installed successfully.":"GPS device removed from vehicle.",
        "/lifecycle":"Inventory lifecycle updated successfully.",
        "/cadence":data?.maxReportIntervalSeconds===null?"Reporting cadence evidence cleared.":"Reporting cadence evidence recorded.",
        "/immobilizer":data?.evidence===null?"Immobilizer compatibility cleared.":"Immobilizer compatibility recorded.",
      };
      setNotice(notices[suffix]??"GPS device details updated successfully.");
      return true;
    } catch (error) {
      setError(error.response?.data?.message || "Could not update device.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={panel}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="break-words text-lg font-bold">Device Details{device && ` · ${device.deviceName || device.uniqueId || "#"+device.id}`}</h2>
        <button className={action} onClick={onClose}>Close Details</button>
      </header>
      {error && <p role="alert" className="break-words text-negative">{error}</p>}
      <ActionFeedback messages={notice?[{id:"gps-action",tone:"success",text:notice}]:[]} onDismiss={()=>setNotice("")}/>
      {!device && !error && <p role="status">Loading device…</p>}
      {device && (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Inventory Lifecycle</dt><dd ><StatusBadge domain="lifecycle" status={device.lifecycleStatus} /></dd></div>
            <div><dt className="text-muted">GPS Connectivity</dt><dd >{label(device.gpsStatus)}</dd></div>
            <div><dt className="text-muted">Allocated Customer</dt><dd className="break-words">{device.tenantName && isId(device.tenantId)
              ? <Link className="text-accent hover:underline" to={`/platform/customers/${device.tenantId}`}>{device.tenantName}</Link> : device.tenantName || "Unallocated"}</dd></div>
            <div><dt className="text-muted">Installed Vehicle</dt><dd className="break-words"><VehicleName device={device} empty="Uninstalled" /></dd></div>
            <div><dt className="text-muted">Provisioning</dt><dd role="status"><StatusBadge domain="provisioning" status={device.provisioningStatus} /></dd></div>
            <div><dt className="text-muted">Last Verified</dt><dd>{date(device.providerVerifiedAt)}</dd></div>
            <div><dt className="text-muted">Traccar ID</dt><dd>{device.traccarDeviceId || "Unlinked"}</dd></div>
            <div><dt className="text-muted">Installed At</dt><dd>{date(device.installedAt)}</dd></div>
            <div><dt className="text-muted">Manufacturer and Model</dt><dd>{[device.manufacturer,device.model].filter(Boolean).join(" · ")||"Unavailable"}</dd></div>
            <div><dt className="text-muted">Ownership</dt><dd>{device.resellerName??"Direct SNA"}</dd></div>
            <div><dt className="text-muted">SIM Assignment</dt><dd>{device.simAssigned===undefined?"Unavailable":device.simAssigned?"Assigned":"Unassigned"}</dd></div>
          </dl>
          <section className="space-y-2 border-t border-line pt-4" aria-label="GPS provisioning">
            {!device.allocationReady && <p className="text-sm text-muted">Verify provisioning before assigning, allocating, or installing this device.</p>}
            {attempts[0]?.reason && <p className="text-sm text-caution">{attempts[0].reason}</p>}
            {(pollPaused || error) && <button type="button" className={action} onClick={() => {
              setPollPaused(false);
              setError("");
              setRevision((value) => value + 1);
            }}>Refresh Provisioning Status</button>}
            {!provisioningActive(device.provisioningStatus) && !["retired", "faulty"].includes(device.lifecycleStatus) && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={action} disabled={busy} onClick={() => mutate("post", "/provisioning", {
                  action: device.traccarDeviceId ? "verify" : "provision",
                })}>{device.traccarDeviceId ? "Verify Existing Mapping" : "Provision device"}</button>
                {["failed", "conflict"].includes(device.provisioningStatus) && (
                  <button type="button" className={action} disabled={busy}
                    onClick={() => mutate("post", "/provisioning", { action: "retry" })}>Retry Provisioning</button>
                )}
              </div>
            )}
            {!!attempts.length && <details>
              <summary className="cursor-pointer text-sm">Provisioning Attempt History</summary>
              <ul className="divide-y divide-line text-sm" aria-label="Provisioning attempts">{attempts.map((attempt) => (
                <li key={attempt.id} className="space-y-1 py-2">
                  <p>{date(attempt.createdAt)}{separator}{provisioningLabels[attempt.status]}{separator}{formatCount(attempt.attemptCount,"Run")}</p>
                  {attempt.reason && <p className="text-muted">{attempt.reason}</p>}
                  <ul className="ps-4 text-muted">{attempt.events.map((event) => (
                    <li key={event.id}>{date(event.createdAt)}{separator}{auditActionLabel(event.action)}</li>
                  ))}</ul>
                </li>
              ))}</ul>
            </details>}
          </section>
          <DeviceForm key={`form-${revision}`} device={device} busy={busy} onSave={(data) => mutate("patch", "", data)} />
          <CadenceEvidence key={`cadence-${revision}`} device={device} busy={busy} mutate={mutate} />
          <ImmobilizerEvidence key={`immobilizer-${revision}`} url={url} revision={revision} busy={busy} mutate={mutate} />
          {(!device.traccarDeviceId || !device.identifierVerified) && !provisioningActive(device.provisioningStatus) && !["retired", "faulty"].includes(device.lifecycleStatus) && (
            <form className="space-y-2 border-t border-line pt-4" onSubmit={(event) => {
              event.preventDefault();
              const traccarDeviceId = new FormData(event.currentTarget).get("traccarDeviceId");
              void mutate("patch", "/link", { traccarDeviceId });
            }}>
              <label className="ds-field">Existing Traccar ID
                <input className={input} name="traccarDeviceId" inputMode="numeric" pattern="[0-9]+" required defaultValue={device.traccarDeviceId ?? ""} />
              </label>
              <button className={action} disabled={busy}>{device.traccarDeviceId ? "Verify Traccar identifier" : "Link existing Traccar device"}</button>
            </form>
          )}
          {["available", "reserved"].includes(device.lifecycleStatus) && (
            <section className="space-y-2 border-t border-line pt-4">
              <TenantChoice key={device.tenantId || "unallocated"} disabled={busy || !device.allocationReady} onChoose={setTenantId} />
              <button className={action} disabled={busy || !device.allocationReady || !tenantId || tenantId === device.tenantId}
                onClick={async () => {
                  if (await mutate("patch", "/allocation", {
                    action: device.tenantId ? "transfer" : "allocate", tenantId,
                  })) setTenantId("");
                }}>{device.tenantId ? "Transfer to Customer" : "Allocate to Customer"}</button>
            </section>
          )}
          {device.tenantId && ["reserved", "faulty"].includes(device.lifecycleStatus) && (
            <button className={action} disabled={busy} onClick={() => mutate("patch", "/allocation", { action: "release" })}>
              Release allocation
            </button>
          )}
          <InstallationControls device={device} url={url} busy={busy} mutate={mutate} />
          {transitions[device.lifecycleStatus].length > 0 && (
            <form className="space-y-2" key={device.lifecycleStatus} onSubmit={(event) => {
              event.preventDefault();
              const lifecycleStatus = new FormData(event.currentTarget).get("lifecycleStatus");
              void mutate("patch", "/lifecycle", { lifecycleStatus });
            }}>
              <label className="ds-field">Change inventory lifecycle
                <select className={input} name="lifecycleStatus" required defaultValue="">
                  <option value="">Select Status</option>
                  {transitions[device.lifecycleStatus].map((status) => <option key={status} value={status}>{label(status)}</option>)}
                </select>
              </label>
              <button className={action} disabled={busy}>Save Lifecycle</button>
            </form>
          )}
          <RedirectionAssistant key={`redirect-${device.id}`} client={platformApi} base="/platform/migration" deviceId={device.id} />
          <DeviceDecommission url={url} revision={revision} onDone={text => { setNotice(text); setRevision(value => value + 1); onChanged(); }} />
          <DeviceHistory key={`history-${revision}`} url={url} />
        </>
      )}
    </section>
  );
}

export default function DeviceInventoryPage() {
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams(params);
  query.delete("deviceId");
  const list = usePlatformRead(endpoint, query.toString(), 250);
  const selected = params.get("deviceId");
  const setSelected = id => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (id) next.set("deviceId",id); else next.delete("deviceId");
    return next;
  },{replace:true});
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registrationNotice, setRegistrationNotice] = useState("");
  const result = list.data;

  function setFilter(key, value) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (key !== "offset") next.delete("offset");
      if (key === "ownership" && value === "direct") next.delete("resellerId");
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }

  async function create(data) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await platformApi.post(endpoint, data);
      setCreating(false);
      setSelected(response.data.id);
      setRegistrationNotice("Inventory registered. SNA will provision it before allocation.");
      list.refresh();
    } catch (error) {
      setError(error.response?.data?.message || "Could not add device.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas text-ink">
      <div className="mx-auto max-w-screen-2xl space-y-5 p-4 sm:p-6">
        <PageHeader title="GPS Device Inventory" description="Review device stock, provisioning, and allocations." compact>
          <RefreshButton busy={list.loading} onRefresh={list.refresh} />
          <button className={primary} onClick={() => { setCreating(true); setSelected(null); }}>New Device</button>
        </PageHeader>
        <ActionFeedback messages={registrationNotice?[{id:"registered",tone:"success",text:registrationNotice}]:[]}
          onDismiss={()=>setRegistrationNotice("")}/>
        {error && <StateNotice error>{error}</StateNotice>}
        {result?.traccarAvailable === false && <p role="status" className="text-caution">Traccar is unavailable. Inventory records are still accessible.</p>}
        <div className={`grid items-start gap-5 ${selected || creating ? "xl:grid-cols-[minmax(20rem,.72fr)_minmax(32rem,1.28fr)]" : "grid-cols-1"}`}>
          <section className={panel}>
            <FilterBar className="device-inventory-filters">
              <SearchField showLabel label="Search Devices" value={params.get("q")??""} maxLength={150}
          placeholder="Name, IMEI or unique ID" onChange={value=>setFilter("q",value)} />
              {inventoryFilters.map(([key,title,values])=><Filter key={key} title={title} value={params.get(key)}
                values={values} onChange={event=>setFilter(key,event.target.value)}/>)}
              {["manufacturer","model"].map(key=><label key={key} className="ds-field">
                {key==="manufacturer"?"Manufacturer":"Model"}
                <input className={input} value={params.get(key)??""} maxLength={100} onChange={e=>setFilter(key,e.target.value)}/>
              </label>)}
              {params.get("ownership")!=="direct" && <DirectorySelector kind="reseller" id={params.get("resellerId")} onChange={id=>setFilter("resellerId",id)}/>}
              <DirectorySelector kind="customer" id={params.get("tenantId")} onChange={id=>setFilter("tenantId",id)}/>
              <button className={action} onClick={()=>setParams(params.has("deviceId")?{deviceId:params.get("deviceId")}:{}, {replace:true})}>Clear All Filters</button>
              <span className="text-sm text-muted">{activeFilters(query)}</span>
            </FilterBar>
            <p className="text-sm text-muted">GPS connectivity is shown per device when Traccar status is available.</p>
            <ReadState result={list}>{data=>data.data.length===0?<StateNotice>No devices match these filters.</StateNotice>:null}</ReadState>
            <div className="hidden lg:block">
              <DataTable className="ds-device-table" density="compact" label="GPS Device Inventory"
                rows={result?.data ?? []} empty="No devices match these filters." columns={(selected || creating) ? [
                  ["Device", device => <button className="text-left font-semibold text-accent hover:underline"
                    onClick={() => { setSelected(device.id); setCreating(false); }}>{device.deviceName || `Device #${device.id}`}</button>],
                  ["Inventory", device => <StatusBadge domain="lifecycle" status={device.lifecycleStatus} />],
                  ["Provisioning", device => <StatusBadge domain="provisioning" status={device.provisioningStatus} />],
                ] : [
                  ["Device", device => <button className="text-left font-semibold text-accent hover:underline"
                    onClick={() => { setSelected(device.id); setCreating(false); }}>{device.deviceName || `Device #${device.id}`}</button>],
                  ["IMEI / Unique ID", device => <span className="break-all text-sm">{device.uniqueId || "Unavailable"}</span>],
                  ["Ownership", device => <span className="break-words"><CustomerName device={device} empty="Direct SNA" /></span>],
                  ["Vehicle", device => <span className="break-words"><VehicleName device={device} empty="Unassigned" /></span>],
                  ["Inventory", device => <StatusBadge domain="lifecycle" status={device.lifecycleStatus} />],
                  ["Provisioning", device => <StatusBadge domain="provisioning" status={device.provisioningStatus} />],
                  ["Connectivity", device => <StatusBadge domain="connectivity" status={device.gpsStatus || "unknown"} />],
                  ["Details", device => <Button variant="secondary" className="min-h-8 whitespace-nowrap"
                    onClick={() => { setSelected(device.id); setCreating(false); }}>View Details</Button>],
                ]} />
            </div>
            <ul className="grid gap-3 lg:hidden">
              {result?.data.map((device) => (
                <li key={device.id} className="min-w-0 rounded-xl border border-line bg-field p-4">
                  <button className="flex w-full flex-wrap items-start justify-between gap-2 text-left"
                    onClick={() => { setSelected(device.id); setCreating(false); }}>
                    <span className="min-w-0 break-words font-semibold text-accent">{device.deviceName || `Device #${device.id}`}</span>
                    <span className="flex flex-wrap gap-2"><StatusBadge domain="lifecycle" status={device.lifecycleStatus} /><StatusBadge domain="provisioning" status={device.provisioningStatus} /></span>
                  </button>
                  <dl className="mt-3 grid gap-2 text-sm">
                    <div><dt className="text-muted">IMEI / Unique ID</dt><dd className="break-all">{device.uniqueId || "Unavailable"}</dd></div>
                    <div><dt className="text-muted">Customer</dt><dd className="break-words"><CustomerName device={device} empty="Unallocated" /></dd></div>
                    <div><dt className="text-muted">Assigned Vehicle</dt><dd className="break-words"><VehicleName device={device} empty="Unassigned" /></dd></div>
                  </dl>
                  <Button className="mt-3" onClick={() => { setSelected(device.id); setCreating(false); }}>View Details</Button>
                </li>
              ))}
            </ul>
            {result && <Paging pagination={result.pagination} returned={result.data.length}
              change={offset=>setFilter("offset",offset)} resize={limit=>setFilter("limit",limit)}/>}
          </section>
          {creating && (
            <section className={panel}>
              <h2 className="text-lg font-bold">New Inventory Device</h2>
              <DeviceForm onSave={create} busy={busy} onCancel={() => setCreating(false)} />
            </section>
          )}
          {selected && <DeviceDetails key={selected} id={selected} onClose={() => setSelected(null)} onChanged={list.refresh} />}
        </div>
        <UnknownDeviceConnections />
      </div>
    </main>
  );
}
