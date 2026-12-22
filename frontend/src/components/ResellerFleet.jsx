import { useEffect, useState } from "react";
import { resellerApi } from "../services/api";
import { Button, ConfirmDialog, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatCount } from "./design-system-format";

// VEH-ON-BEHALF-01 (PO Decision 4): a Reseller administrator manages a Business customer's drivers and vehicle
// groups, and a vehicle's group, fleet number and driver, under the reseller's own identity. The server checks
// that the customer is assigned to the reseller and records every change.
const message = (error, fallback) => error.response?.data?.message || fallback;
const fleetBase = customerId => `/reseller/customers/${customerId}/fleet`;
// AUTODEV-03: the same consequences the customer's own Fleet Operations page states (shared server routes).
function groupDeletionText(group) {
  const vehicles = Number.isInteger(group.vehicleCount)
    ? `${group.vehicleCount === 0 ? "No current vehicles are" : `${formatCount(group.vehicleCount, "current vehicle")} will become`} ungrouped.`
    : "Its vehicles become ungrouped.";
  const rules = group.alertRuleCount > 0
    ? ` ${formatCount(group.alertRuleCount, "alert rule")} scoped to this group. Enabled rules block deletion until they are reassigned, disabled or deleted; disabled rules are deleted with the group.` : "";
  return `Delete the group ${group.name}? ${vehicles}${rules} The change is recorded under your name.`;
}

function useFleetLists(customerId, version) {
  const [lists, setLists] = useState(null);
  useEffect(() => {
    let current = true;
    Promise.all([resellerApi.get(`${fleetBase(customerId)}/drivers`), resellerApi.get(`${fleetBase(customerId)}/groups`)])
      .then(([drivers, groups]) => { if (current) setLists(Array.isArray(drivers.data) && Array.isArray(groups.data)
        ? { drivers: drivers.data, groups: groups.data } : { error: "Drivers and groups are unavailable." }); })
      .catch(error => { if (current) setLists({ error: message(error, "Drivers and groups are unavailable.") }); });
    return () => { current = false; };
  }, [customerId, version]);
  return lists;
}

export function ResellerCustomerFleet({ customerId, active, className = "" }) {
  const [version, setVersion] = useState(0);
  const lists = useFleetLists(customerId, version);
  const [driver, setDriver] = useState({ fullName: "", phone: "" });
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  async function run(operation, done) {
    setBusy(true); setNotice(null);
    try { await operation(); setNotice({ text: done }); setVersion(value => value + 1); return true; }
    catch (error) { setNotice({ error: true, text: message(error, "The change could not be saved.") }); return false; }
    finally { setBusy(false); }
  }
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  async function rename(event) {
    event.preventDefault();
    const { kind, item, value } = editing;
    const label = kind === "groups" ? item.name : item.fullName;
    if (await run(() => resellerApi.patch(`${fleetBase(customerId)}/${kind}/${item.id}`, kind === "groups" ? { name: value } : { fullName: value }), `${label} renamed to ${value.trim()}.`)) setEditing(null);
  }
  const nameCell = (kind, item, label) => editing?.kind === kind && editing.item.id === item.id
    ? <form className="flex min-w-0 grow flex-wrap items-center gap-2" aria-label={`Rename ${label}`} onSubmit={rename}>
      <input className="control min-w-0 grow" aria-label="New name" required maxLength={kind === "groups" ? 100 : 150} value={editing.value} autoFocus
        onChange={event => setEditing({ ...editing, value: event.target.value })} />
      <Button type="submit" disabled={busy}>Save</Button><Button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
    </form>
    : <span className="min-w-0 grow break-words">{label}</span>;
  return <section className={`ds-panel grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 p-4 ${className}`} aria-label="Drivers and groups">
    <h2 className="text-lg font-semibold">Drivers and Groups</h2>
    <p className="text-sm text-muted">Manage this customer's drivers and vehicle groups. Changes are recorded under your name.</p>
    {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-negative" : "text-positive"}`}>{notice.text}</p>}
    {!lists && <StateNotice loading>Loading drivers and groups</StateNotice>}
    {lists?.error && <StateNotice error>{lists.error}</StateNotice>}
    {lists?.drivers && <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid content-start gap-2">
        <h3 className="font-semibold">Drivers</h3>
        {lists.drivers.length ? <ul className="grid gap-1 text-sm" aria-label="Customer drivers">{lists.drivers.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2">
          {nameCell("drivers", item, item.fullName + (item.phone ? ` · ${item.phone}` : ""))}
          <StatusBadge tone={item.isActive ? "positive" : "neutral"}>{item.isActive ? "Active" : "Inactive"}</StatusBadge>
          {Array.isArray(item.currentVehicles) && <span className="basis-full text-muted">{item.currentVehicles.length
            ? `Assigned to ${item.currentVehicles.map(vehicle => vehicle.vehicleName).join(", ")}` : "No current vehicle assignment"}</span>}
          {active && <Button type="button" disabled={busy} aria-label={`Rename ${item.fullName}`} onClick={() => setEditing({ kind: "drivers", item, value: item.fullName })}>Rename</Button>}
          {active && item.isActive && <Button type="button" disabled={busy} aria-label={`Deactivate ${item.fullName}`}
            onClick={() => setDeactivating(item)}>Deactivate</Button>}
          {active && !item.isActive && <Button type="button" disabled={busy} aria-label={`Reactivate ${item.fullName}`}
            onClick={() => void run(() => resellerApi.patch(`${fleetBase(customerId)}/drivers/${item.id}/reactivate`),
              `${item.fullName} reactivated. Earlier vehicle assignments stay ended; assign a vehicle to attribute new trips.`)}>Reactivate</Button>}
        </li>)}</ul> : <p className="text-sm text-muted">No drivers.</p>}
        {active && <form className="ds-field-row" aria-label="Add driver" onSubmit={async event => {
          event.preventDefault();
          if (await run(() => resellerApi.post(`${fleetBase(customerId)}/drivers`, { fullName: driver.fullName, ...(driver.phone.trim() ? { phone: driver.phone } : {}) }), "Driver added.")) setDriver({ fullName: "", phone: "" });
        }}>
          <label className="ds-field">Driver name<input className="field-control" required maxLength={150} value={driver.fullName} onChange={event => setDriver({ ...driver, fullName: event.target.value })} /></label>
          <label className="ds-field">Phone<input className="field-control" maxLength={30} value={driver.phone} onChange={event => setDriver({ ...driver, phone: event.target.value })} /></label>
          <Button type="submit" disabled={busy}>Add Driver</Button>
        </form>}
      </div>
      <div className="grid content-start gap-2">
        <h3 className="font-semibold">Vehicle Groups</h3>
        {lists.groups.length ? <ul className="grid gap-1 text-sm" aria-label="Customer vehicle groups">{lists.groups.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2">
          {nameCell("groups", item, item.name)}
          {active && <Button type="button" disabled={busy} aria-label={`Rename ${item.name}`} onClick={() => setEditing({ kind: "groups", item, value: item.name })}>Rename</Button>}
          {active && <Button type="button" disabled={busy} aria-label={`Delete ${item.name}`}
            onClick={() => setDeleting(item)}>Delete</Button>}
        </li>)}</ul> : <p className="text-sm text-muted">No groups.</p>}
        {active && <form className="ds-field-row" aria-label="Add vehicle group" onSubmit={async event => {
          event.preventDefault();
          if (await run(() => resellerApi.post(`${fleetBase(customerId)}/groups`, { name: group }), "Group added.")) setGroup("");
        }}>
          <label className="ds-field">Group name<input className="field-control" required maxLength={100} value={group} onChange={event => setGroup(event.target.value)} /></label>
          <Button type="submit" disabled={busy}>Add Group</Button>
        </form>}
      </div>
    </div>}
    {deleting && <ConfirmDialog title="Delete Vehicle Group" destructive confirmLabel="Delete Group" busy={busy}
      description={groupDeletionText(deleting)}
      onClose={() => setDeleting(null)}
      onConfirm={async () => { if (await run(() => resellerApi.delete(`${fleetBase(customerId)}/groups/${deleting.id}`), `${deleting.name} deleted.`)) setDeleting(null); }} />}
    {deactivating && <ConfirmDialog title="Deactivate Driver" destructive confirmLabel="Deactivate Driver" busy={busy}
      description={`Deactivate ${deactivating.fullName}? Their current vehicle assignments will end. The change is recorded under your name.`}
      onClose={() => setDeactivating(null)}
      onConfirm={async () => { if (await run(() => resellerApi.patch(`${fleetBase(customerId)}/drivers/${deactivating.id}/deactivate`, {}), `${deactivating.fullName} deactivated.`)) setDeactivating(null); }} />}
  </section>;
}

export function ResellerVehicleFleet({ vehicle }) {
  const customerId = vehicle.customer.id;
  const lists = useFleetLists(customerId, 0);
  const [values, setValues] = useState({ groupId: vehicle.fleet?.groupId ?? "", fleetNumber: vehicle.fleet?.fleetNumber ?? "", driverId: vehicle.fleet?.driverId ?? "" });
  const [saved, setSaved] = useState(values);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  async function save(event) {
    event.preventDefault();
    setBusy(true); setNotice(null);
    try {
      if (values.groupId !== saved.groupId || values.fleetNumber !== saved.fleetNumber) {
        await resellerApi.patch(`${fleetBase(customerId)}/vehicles/${vehicle.id}/details`, { groupId: values.groupId || null, fleetNumber: values.fleetNumber.trim() || null });
      }
      if (values.driverId !== saved.driverId) await resellerApi.put(`${fleetBase(customerId)}/vehicles/${vehicle.id}/driver`, { driverId: values.driverId || null });
      setSaved(values); setNotice({ text: "Fleet details saved." });
    } catch (error) { setNotice({ error: true, text: message(error, "Fleet details could not be saved.") }); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Fleet details">
    <h2 className="text-lg font-semibold">Fleet Details</h2>
    {!lists && <StateNotice loading>Loading drivers and groups</StateNotice>}
    {lists?.error && <StateNotice error>{lists.error}</StateNotice>}
    {lists?.drivers && <form className="grid gap-3 sm:grid-cols-3" onSubmit={save}>
      <label className="ds-field">Group<select className="field-control" value={values.groupId} onChange={event => setValues({ ...values, groupId: event.target.value })}>
        <option value="">Ungrouped</option>{lists.groups.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>)}</select></label>
      <label className="ds-field">Fleet number<input className="field-control" maxLength={50} value={values.fleetNumber} onChange={event => setValues({ ...values, fleetNumber: event.target.value })} /></label>
      <label className="ds-field">Driver<select className="field-control" value={values.driverId} onChange={event => setValues({ ...values, driverId: event.target.value })}>
        <option value="">Unassigned</option>{lists.drivers.filter(item => item.isActive || String(item.id) === values.driverId).map(item =>
          <option key={item.id} value={String(item.id)}>{item.fullName}</option>)}</select></label>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        <Button type="submit" variant="primary" disabled={busy || JSON.stringify(values) === JSON.stringify(saved)}>Save Fleet Details</Button>
        {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-negative" : "text-positive"}`}>{notice.text}</p>}
      </div>
    </form>}
  </section>;
}
