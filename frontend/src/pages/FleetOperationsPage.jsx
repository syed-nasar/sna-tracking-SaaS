import { DataTable } from "../components/EnterpriseUi";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { requestedRecordClass as requestedClass, useRequestedRecord } from "../components/use-requested-record";
import TenantLayout from "../components/TenantLayout";
import { Button, Modal, PanelHeader, RefreshButton, SearchField, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatCount, formatTimestamp } from "../components/design-system-format";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import { TenantPageNotice } from "../components/PageNotice";

const panel = "min-w-0 space-y-4 rounded-panel border border-line bg-panel p-4 shadow-panel sm:p-5";
const field = "field-control";
const action = "control";

function useFleetDirectory(resource) {
  const [revision, setRevision] = useState(0);
  const [completed, setCompleted] = useState(-1);
  const reading = revision !== completed;
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    tenantApi.get(`/fleet/${resource}`, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setItems(data); setError(""); }
    }).catch((error) => {
      if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load records.");
    }).finally(() => {
      if (!controller.signal.aborted) setCompleted(revision);
    });
    return () => controller.abort();
  }, [resource, revision]);

  async function mutate(method, suffix, body, update, success) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await tenantApi.request({ method, url: `/fleet/${resource}${suffix}`, data: body });
      setItems((current) => update(current, data));
      setNotice(success);
      return true;
    } catch (error) {
      setError(error.response?.data?.message || "Could not save changes.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { items, error, notice, saving: saving || reading, mutate, refresh: () => setRevision(value => value + 1) };
}

// AUTODEV-03: workspace search opens /fleet?driver=ID or /fleet?group=ID on that record.
function Groups({ canManage }) {
  const { items, error, notice, saving, mutate, refresh } = useFleetDirectory("groups");
  const target = useRequestedRecord("group", items, "fleet-group");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [search, setSearch] = useState("");
  const groups = items?.filter((group) => group.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get("name");
    const ok = editing?.id
      ? await mutate("patch", `/${editing.id}`, { name }, (groups, group) => groups.map((entry) => entry.id === group.id ? { ...entry, ...group } : entry), "Vehicle group updated.")
      : await mutate("post", "", { name }, (groups, group) => [...groups, { vehicleCount: 0, alertRuleCount: 0, ...group }], "Vehicle group created.");
    if (ok) {
      form.reset();
      setEditing(null);
    }
  }

  async function remove() {
    const ok = await mutate("delete", `/${deleting.id}`, undefined,
      (groups) => groups.filter((group) => group.id !== deleting.id), "Vehicle group deleted.");
    if (ok) {
      if (editing?.id === deleting.id) setEditing(null);
      setDeleting(null);
    }
  }

  return (
    <section className={panel}>
      <PanelHeader title="Vehicle Groups">
        <RefreshButton busy={saving} onRefresh={refresh}>Refresh Groups</RefreshButton>
        {canManage && items && <Button variant="primary" onClick={() => setEditing({})}>Create Group</Button>}
      </PanelHeader>
      {canManage && editing && (
        <Modal labelId="group-editor" busy={saving} onClose={() => setEditing(null)}>
        <form key={editing.id ?? "new"} onSubmit={save} className="space-y-3 p-5">
          <h3 id="group-editor" className="font-semibold">{editing.id ? "Edit Group" : "Create Group"}</h3>
          <label className="ds-field">Group Name
            <input className={field} name="name" maxLength={100} required defaultValue={editing?.name ?? ""} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" type="submit" disabled={saving}>{editing.id ? "Save Group" : "Create Group"}</Button>
            {editing && <button type="button" className={action} disabled={saving} onClick={() => setEditing(null)}>Cancel</button>}
          </div>
          {error && <p role="alert" className="text-negative">{error}</p>}
        </form>
        </Modal>
      )}
      {error && <p role="alert" className="text-negative">{error}</p>}
      {notice && <p role="status" className="text-positive">{notice}</p>}
      {!items && !error && <p role="status">Loading groups…</p>}
      {items?.length === 0 && <p className="text-sm text-muted">No vehicle groups yet.</p>}
      {items?.length > 0 && <SearchField label="Search vehicle groups" value={search} onChange={setSearch} />}
      {items?.length > 0 && groups.length === 0 && <p className="text-sm text-muted">No groups match your search.</p>}
      {target.missing && <p role="status" className="text-sm text-muted">The requested vehicle group is no longer listed. It may have been deleted.</p>}
      <ul className="divide-y divide-line">
        {groups?.map((group) => (
          <li key={group.id} id={`fleet-group-${group.id}`} tabIndex={-1} aria-current={String(group.id) === target.requested ? "true" : undefined}
            className={"flex flex-wrap items-center justify-between gap-3 py-3" + requestedClass(String(group.id) === target.requested)}>
            <span className="min-w-0 break-words"><span className="font-medium">{group.name}</span>
              {Number.isInteger(group.vehicleCount) && <span className="block text-sm text-muted">
                {formatCount(group.vehicleCount, "vehicle")}{group.alertRuleCount > 0 ? ` · ${formatCount(group.alertRuleCount, "alert rule")}` : ""}
              </span>}</span>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button className={action} disabled={saving} onClick={() => setEditing(group)}>Edit</button>
                <Button variant="danger" disabled={saving} onClick={() => setDeleting(group)}>Delete</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {canManage && deleting && (
        <Modal labelId="delete-group-title" busy={saving} onClose={() => setDeleting(null)}>
          <div className="space-y-4 p-5">
            <h3 id="delete-group-title" className="break-words font-semibold">Delete {deleting.name}?</h3>
            <p className="text-sm text-muted">{Number.isInteger(deleting.vehicleCount)
              ? `${deleting.vehicleCount === 0 ? "No current vehicles are" : `${formatCount(deleting.vehicleCount, "current vehicle")} will become`} ungrouped.`
              : "Its vehicles will become ungrouped."}</p>
            {deleting.alertRuleCount > 0 && <p className="text-sm text-negative">
              {formatCount(deleting.alertRuleCount, "alert rule")} scoped to this group. Enabled rules block deletion until they are reassigned, disabled or deleted in Alerts; disabled rules are deleted with the group.</p>}
            {error && <p role="alert" className="text-negative">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={action} disabled={saving} onClick={() => setDeleting(null)}>Cancel</button>
              <Button variant="danger" disabled={saving} onClick={remove}>Delete Group</Button>
            </div>
          </div>
        </Modal>
      )}
      <Link to="/vehicles" className="inline-block text-sm text-accent">Manage vehicle assignments</Link>
    </section>
  );
}

function DriverForm({ driver, saving, onSave, onCancel }) {
  return (
    <form className="space-y-3" onSubmit={onSave}>
      <label className="ds-field">Full Name
        <input className={field} name="fullName" required maxLength={150} defaultValue={driver?.fullName ?? ""} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="ds-field">Phone
          <input className={field} name="phone" type="tel" maxLength={30} defaultValue={driver?.phone ?? ""} />
        </label>
        <label className="ds-field">License Number
          <input className={field} name="licenseNumber" maxLength={50} defaultValue={driver?.licenseNumber ?? ""} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" type="submit" disabled={saving}>{driver ? "Save driver" : "Create driver"}</Button>
        {driver && <button type="button" className={action} disabled={saving} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function AssignmentHistoryList({ driver, status }) {
  const [records, setRecords] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(null);
  const url = `/fleet/drivers/${driver.id}/assignments`;

  useEffect(() => {
    const controller = new AbortController();
    tenantApi.get(url, { params: { status }, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) {
        setRecords(data.assignments);
        setNextCursor(data.nextCursor);
      }
    }).catch((error) => {
      if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load assignment history.");
    });
    return () => { controller.abort(); request.current?.abort(); };
  }, [url, status]);

  async function loadMore() {
    if (!nextCursor || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoadingMore(true);
    setError("");
    try {
      const { data } = await tenantApi.get(url, { params: { before: nextCursor, status }, signal: controller.signal });
      if (controller.signal.aborted) return;
      setRecords((current) => [...current, ...data.assignments]);
      setNextCursor(data.nextCursor);
    } catch (error) {
      if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load more assignments.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  return (<>
    {error && <p role="alert" className="text-negative">{error}</p>}
    {!records && !error && <StateNotice loading>Loading assignment history…</StateNotice>}
    {records && <DataTable rows={records} label="Vehicle Assignments" rowHeader="Vehicle" empty={status === "all" ? "No assignments yet." : "No matching assignments."}
      columns={[
        ["Vehicle",entry=>entry.vehicleName],
        ["Started",entry=><time dateTime={entry.startedAt}>{formatTimestamp(entry.startedAt)}</time>],
        ["Ended",entry=>entry.endedAt ? <time dateTime={entry.endedAt}>{formatTimestamp(entry.endedAt)}</time> : "Current assignment"],
      ]} />}
    {nextCursor && <Button disabled={loadingMore} aria-busy={loadingMore || undefined} onClick={loadMore}>
      {loadingMore ? "Loading assignments…" : "Load More Assignments"}
    </Button>}

  </>);
}

function AssignmentHistory({ driver, onClose }) {
  const labelId = useId();
  const [status, setStatus] = useState("all");
  return (
    <Modal labelId={labelId} onClose={onClose} placement="end">
      <section className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={labelId} className="break-words font-semibold">{driver.fullName} assignment history</h3>
          <Button autoFocus onClick={onClose}>Close History</Button>
        </div>
        <label className="ds-field">
          Assignment status
          <select className={field} value={status} onChange={event=>setStatus(event.target.value)}>
            <option value="all">All assignments</option>
            <option value="current">Current</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <AssignmentHistoryList key={status} driver={driver} status={status} />
      </section>
    </Modal>
  );
}

function Drivers({ canManage }) {
  const { items, error, notice, saving, mutate, refresh } = useFleetDirectory("drivers");
  const target = useRequestedRecord("driver", items, "fleet-driver");
  const [editing, setEditing] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const visibleDrivers = items?.filter((driver) =>
    (!status || driver.isActive === (status === "active")) &&
    [driver.fullName, driver.licenseNumber, driver.phone, ...(driver.currentVehicles ?? []).map((vehicle) => vehicle.vehicleName)]
      .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase()))
  ).sort((a, b) => a.fullName.localeCompare(b.fullName));
  const historyDriver = items?.find((driver) => driver.id === historyId);
  // Writes return the driver row only; keep its listed assignments unless deactivation ended them.
  const replaceDriver = (drivers, driver) => drivers.map((entry) => entry.id === driver.id
    ? { ...driver, currentVehicles: driver.isActive ? entry.currentVehicles ?? [] : [] } : entry);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const ok = editing?.id
      ? await mutate("patch", `/${editing.id}`, data, replaceDriver, "Driver updated.")
      : await mutate("post", "", data, (drivers, driver) => [...drivers, driver], "Driver added.");
    if (ok) {
      form.reset();
      setEditing(null);
    }
  }

  async function reactivate(driver) {
    if (await mutate("patch", `/${driver.id}/reactivate`, undefined, replaceDriver,
      `${driver.fullName} reactivated. Earlier vehicle assignments stay ended; assign a vehicle to attribute new trips.`)) {
      if (historyId === driver.id) setHistoryVersion((version) => version + 1);
    }
  }

  async function deactivate() {
    if (await mutate("patch", `/${deactivating.id}/deactivate`, undefined, replaceDriver, "Driver deactivated.")) {
      if (historyId === deactivating.id) setHistoryVersion((version) => version + 1);
      setDeactivating(null);
    }
  }

  return (
    <section className={panel}>
      <PanelHeader title="Drivers">
        <RefreshButton busy={saving} onRefresh={refresh}>Refresh Drivers</RefreshButton>
        {canManage && items && <Button variant="primary" onClick={() => setEditing({})}>Add Driver</Button>}
      </PanelHeader>
      {canManage && editing && (
        <Modal labelId="driver-editor" busy={saving} onClose={() => setEditing(null)}>
          <div className="space-y-3 p-5">
            <h3 id="driver-editor" className="font-semibold">{editing.id ? "Edit Driver" : "Add Driver"}</h3>
            <DriverForm key={editing.id ?? "new"} driver={editing.id ? editing : null} saving={saving} onSave={save} onCancel={() => setEditing(null)} />
            {error && <p role="alert" className="text-negative">{error}</p>}
          </div>
        </Modal>
      )}
      {error && <p role="alert" className="text-negative">{error}</p>}
      {!items && !error && <p role="status">Loading drivers…</p>}
      {notice && <p role="status" className="text-positive">{notice}</p>}
      {items?.length === 0 && <p className="text-sm text-muted">No drivers yet.</p>}
      {items?.length > 0 && <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(7rem,auto)]">
        <SearchField label="Search drivers" value={search} onChange={setSearch} />
        <select className={field} aria-label="Driver status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </div>}
      {items?.length > 0 && visibleDrivers.length === 0 && <p className="text-sm text-muted">No drivers match your filters.</p>}
      {target.missing && <p role="status" className="text-sm text-muted">The requested driver is no longer listed.</p>}
      <ul className="divide-y divide-line">
        {visibleDrivers?.map((driver) => (
          <li key={driver.id} id={`fleet-driver-${driver.id}`} tabIndex={-1} aria-current={String(driver.id) === target.requested ? "true" : undefined}
            className={"space-y-2 py-3" + requestedClass(String(driver.id) === target.requested)}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 break-words font-medium">{driver.fullName}</span>
              <StatusBadge domain="lifecycle" status={driver.isActive ? "active" : "inactive"} />
            </div>
            <p className="break-words text-sm text-muted">{driver.currentVehicles?.length
              ? `Assigned to ${driver.currentVehicles.map((vehicle) => vehicle.vehicleName).join(", ")}` : "No current vehicle assignment"}</p>
            {driver.phone && <p className="break-words text-sm text-muted">Phone {driver.phone}</p>}
            {driver.licenseNumber && <p className="break-words text-sm text-muted">License {driver.licenseNumber}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={action} onClick={() => setHistoryId(driver.id)}>Assignment History</button>
              {canManage && <button className={action} disabled={saving} onClick={() => setEditing(driver)}>Edit</button>}
              {canManage && driver.isActive && <Button variant="danger" disabled={saving} onClick={() => setDeactivating(driver)}>Deactivate</Button>}
              {canManage && !driver.isActive && <Button disabled={saving} onClick={() => reactivate(driver)}>Reactivate</Button>}
            </div>
          </li>
        ))}
      </ul>
      {canManage && deactivating && (
        <Modal labelId="deactivate-driver-title" busy={saving} onClose={() => setDeactivating(null)}>
          <div className="space-y-4 p-5">
            <h3 id="deactivate-driver-title" className="break-words font-semibold">Deactivate {deactivating.fullName}?</h3>
            <p className="text-sm text-muted">Their current vehicle assignments will end.</p>
            {error && <p role="alert" className="text-negative">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={action} disabled={saving} onClick={() => setDeactivating(null)}>Cancel</button>
              <Button variant="danger" disabled={saving} onClick={deactivate}>Deactivate Driver</Button>
            </div>
          </div>
        </Modal>
      )}
      {historyDriver && (
        <AssignmentHistory key={`${historyId}-${historyVersion}`} driver={historyDriver} onClose={() => setHistoryId(null)} />
      )}
    </section>
  );
}

export default function FleetOperationsPage() {
  const { session } = useAuth();
  const { customerType, role } = session.profile;
  if (customerType !== "business") return <TenantPageNotice kind="access" title="Not available on personal accounts"
    message="Fleet Operations (groups, drivers and assignments) is part of business accounts. Manage your vehicle from My Vehicles." />;
  const canManage = role === "tenant_admin" || role === "manager";
  return (
    <TenantLayout title="Fleet Operations">
      <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
        <CustomerPageHeader title="Fleet Operations" description="Manage vehicle groups, drivers and assignment history." compact />
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Groups canManage={canManage} />
          <Drivers canManage={canManage} />
        </div>
      </main>
    </TenantLayout>
  );
}
