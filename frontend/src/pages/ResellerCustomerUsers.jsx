import { applicationDay } from "../services/application-time";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { DataTable, Panel, SectionHeading } from "../components/EnterpriseUi";
import { Button, Modal, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { resellerApi } from "../services/api";

// PO Decision 4: a Reseller administrator manages the users of an assigned Business customer under
// the reseller's own identity. Passwords are never shown or set here: new users accept an invitation.
const ROLES = [["tenant_admin", "Company Administrator"], ["manager", "Manager"], ["viewer", "Viewer"]];
const roleLabel = role => ROLES.find(([key]) => key === role)?.[1] ?? role;
const field = "control w-full min-w-0";

function UserDialog({ user, busy, onSubmit, onClose }) {
  const labelId = useId();
  return <Modal labelId={labelId} busy={busy} onClose={onClose}>
    <form className="grid gap-4 p-5" aria-label={user ? "Edit customer user" : "Invite customer user"} onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      onSubmit(user
        ? { fullName: values.fullName.trim(), role: values.role, ...(user.invitationPending ? {} : { isActive: values.isActive === "on" }) }
        : { fullName: values.fullName.trim(), email: values.email.trim(), role: values.role });
    }}>
      <div>
        <h2 id={labelId} className="text-lg font-semibold">{user ? "Edit User" : "Invite User"}</h2>
        <p className="text-sm text-muted">{user
          ? "Changes apply on the user's next request. Passwords can only be changed by the user."
          : "The person receives a one-time invitation and chooses their own password. You never see or set it."}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Full name
          <input name="fullName" className={field} required maxLength={150} defaultValue={user?.fullName ?? ""} autoFocus /></label>
        {!user && <label className="grid gap-1 text-sm">Email
          <input name="email" type="email" className={field} required maxLength={255} /></label>}
        <label className="grid gap-1 text-sm">Role
          <select name="role" className={field} defaultValue={user?.role ?? "viewer"}>
            {ROLES.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select></label>
        {user && !user.invitationPending && <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" name="isActive" defaultChecked={user.isActive} /> Active</label>}
      </div>
      {user?.invitationPending && <p className="text-sm text-muted">This user has not accepted the invitation yet.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>{user ? "Save Changes" : "Send Invitation"}</Button>
      </div>
    </form>
  </Modal>;
}

// PO Decision 4 with PO Decision 1 and Batch C C2: the reseller sees which trackers are billed for this customer
// and can start, pause, resume, end or move tracking service. Every change takes effect today and is recorded
// under the reseller's own identity. Prices, service terms and renewals stay with SNA billing.
const SUBSCRIPTION_TONE = { active: "positive", scheduled: "info", suspended: "caution", expired: "negative", cancelled: "neutral" };
const SUBSCRIPTION_ACTIONS = {
  activate: { title: "Start Tracking Service", note: "Service starts today. SNA bills it at the customer's plan price.", button: "Start Service" },
  suspend: { title: "Suspend Tracking Service", note: "Suspended service is not billed for periods generated while suspended.", button: "Suspend" },
  resume: { title: "Resume Tracking Service", note: "Billing resumes from the next generated period.", button: "Resume" },
  cancel: { title: "Cancel Tracking Service", note: "Service ends today. Periods already invoiced stay invoiced. The tracker stays on the vehicle.", button: "Cancel Service" },
  replace: { title: "Replace Tracker", note: "The same service continues on the new tracker, so the customer is not billed twice.", button: "Replace" },
  transfer: { title: "Move to Another Vehicle", note: "The service follows the tracker to the chosen vehicle of this customer.", button: "Move" },
};
const statusText = value => value ? value[0].toUpperCase() + value.slice(1) : "—";
const businessToday = () => applicationDay();

function SubscriptionDialog({ path, dialog, busy, onSubmit, onClose }) {
  const labelId = useId();
  const config = SUBSCRIPTION_ACTIONS[dialog.kind];
  const listPath = dialog.kind === "transfer" ? "vehicles" : ["activate", "replace"].includes(dialog.kind) ? "eligible-devices" : null;
  const [options, setOptions] = useState(null);
  useEffect(() => {
    if (!listPath) return undefined;
    const controller = new AbortController();
    resellerApi.get(`${path}/${listPath}`, { params: { limit: 100 }, signal: controller.signal })
      .then(({ data }) => setOptions({ items: Array.isArray(data?.data) ? data.data : [] }))
      .catch(error => { if (!controller.signal.aborted) setOptions({ error: error.response?.data?.message || "Options could not be loaded.", items: [] }); });
    return () => controller.abort();
  }, [path, listPath]);
  const fieldName = listPath === "vehicles" ? "vehicleId" : "deviceId";
  const vehicleOptions = options?.items.filter(row => String(row.id) !== String(dialog.row?.vehicle_id)) ?? [];
  const choices = listPath === "vehicles" ? vehicleOptions : options?.items ?? [];
  return <Modal labelId={labelId} busy={busy} onClose={onClose}>
    <form className="grid gap-4 p-5" aria-label={config.title} onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      onSubmit({ ...values, reason: values.reason.trim() });
    }}>
      <div>
        <h2 id={labelId} className="text-lg font-semibold">{config.title}</h2>
        {dialog.row && <p className="text-sm text-muted">{dialog.row.vehicle_name ?? "No vehicle"} · {dialog.row.device_name || dialog.row.device_identifier}</p>}
        <p className="text-sm text-muted">{config.note}</p>
      </div>
      {listPath && !options && <StateNotice loading>Loading options</StateNotice>}
      {options?.error && <StateNotice error>{options.error}</StateNotice>}
      {listPath && options && !options.error && !choices.length && <StateNotice>{listPath === "vehicles"
        ? "This customer has no other active vehicle." : "No installed tracker without a subscription is available for this customer."}</StateNotice>}
      {listPath && choices.length > 0 && <label className="grid gap-1 text-sm">{listPath === "vehicles" ? "Vehicle" : "Installed tracker"}
        <select name={fieldName} className={field} required defaultValue="">
          <option value="" disabled>Select</option>
          {choices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
      {dialog.kind === "activate" && <input type="hidden" name="startsOn" value={businessToday()} />}
      <label className="grid gap-1 text-sm">Reason or order reference
        <input name="reason" className="control w-full min-w-0" required minLength={3} maxLength={500} autoFocus={!listPath} /></label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>Close</Button>
        <Button type="submit" variant={dialog.kind === "cancel" ? "danger" : "primary"} disabled={busy || Boolean(listPath && !choices.length)}>{config.button}</Button>
      </div>
    </form>
  </Modal>;
}

export function ResellerCustomerSubscriptions({ customerId, version, active = false }) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const path = `/reseller/customers/${customerId}/tracking-subscriptions`;
  useEffect(() => {
    const controller = new AbortController();
    resellerApi.get(path, { params: { limit: 50 }, signal: controller.signal })
      .then(({ data }) => setResult({ path, version, revision, items: Array.isArray(data?.data) ? data.data : [], more: Boolean(data?.pagination?.hasMore) }))
      .catch(error => { if (!controller.signal.aborted) setResult({ path, version, revision, error: error.response?.data?.message || "Subscriptions could not be loaded." }); });
    return () => controller.abort();
  }, [path, version, revision]);
  const current = result?.path === path ? result : null;
  const submit = async values => {
    setBusy(true);
    setMessage(null);
    try {
      const { kind, row } = dialog;
      if (kind === "activate") await resellerApi.post(path, values);
      else if (kind === "replace") await resellerApi.post(`${path}/${row.id}/replacement`, values);
      else if (kind === "transfer") await resellerApi.post(`${path}/${row.id}/transfer`, values);
      else await resellerApi.patch(`${path}/${row.id}/status`, { action: kind, reason: values.reason });
      setDialog(null);
      setMessage({ tone: "success", text: `${SUBSCRIPTION_ACTIONS[kind].title}: done.` });
      setRevision(value => value + 1);
    } catch (error) {
      setMessage({ tone: "error", text: error.response?.data?.message || "The change could not be completed." });
    } finally {
      setBusy(false);
    }
  };
  const actionsFor = row => {
    const state = row.service_status ?? row.status;
    if (state === "expired") return [["cancel", "Cancel"]];
    if (row.status === "active") return [["suspend", "Suspend"], ["cancel", "Cancel"], ["replace", "Replace"], ["transfer", "Move"]];
    if (row.status === "suspended") return [["resume", "Resume"], ["cancel", "Cancel"], ["replace", "Replace"], ["transfer", "Move"]];
    return [];
  };
  return <Panel className="grid gap-3 lg:col-span-2">
    <SectionHeading>GPS Tracking Subscriptions</SectionHeading>
    <p className="text-sm text-muted">Only active subscriptions are billed. Changes you make take effect today and are recorded under your name. Prices, service terms and renewals are managed by SNA billing.</p>
    {active && <div><Button variant="primary" disabled={busy} onClick={() => { setMessage(null); setDialog({ kind: "activate" }); }}>Start Tracking Service</Button></div>}
    {message && <StateNotice error={message.tone === "error"}>{message.text}</StateNotice>}
    {!current && <StateNotice loading>Loading subscriptions</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {current?.items && <DataTable label="GPS Tracking Subscriptions" rows={current.items} empty="No tracking subscriptions." columns={[
      ["Vehicle", row => !row.vehicle_name ? "—" : row.vehicle_archived || !row.vehicle_id
        ? `${row.vehicle_name}${row.vehicle_archived ? " (archived)" : ""}`
        : <Link className="wc15-entity-link" to={`/reseller/vehicles/${row.vehicle_id}`}>{row.vehicle_name}</Link>],
      ["GPS Device", row => row.device_name || row.device_identifier],
      ["Status", row => <StatusBadge tone={SUBSCRIPTION_TONE[row.service_status ?? row.status] ?? "neutral"}>{statusText(row.service_status ?? row.status)}</StatusBadge>],
      ["Service Period", row => `${row.starts_on} – ${row.ends_on ?? row.term_ends_on ?? "ongoing"}`],
      ...(active ? [["Actions", row => <div className="flex flex-wrap gap-1">{actionsFor(row).map(([kind, label]) =>
        <Button key={kind} disabled={busy} onClick={() => { setMessage(null); setDialog({ kind, row }); }}
          aria-label={`${label} tracking for ${row.vehicle_name ?? row.device_identifier}`}>{label}</Button>)}</div>]] : []),
    ]} />}
    {current?.more && <p className="text-sm text-muted">Showing the first 50 subscriptions.</p>}
    {dialog && <SubscriptionDialog path={path} dialog={dialog} busy={busy} onSubmit={values => void submit(values)} onClose={() => setDialog(null)} />}
  </Panel>;
}

export default function ResellerCustomerUsers({ customerId, business, active, busy, operate, version }) {
  const [result, setResult] = useState(null);
  const [dialog, setDialog] = useState(null);
  const base = `/reseller/customers/${customerId}/users`;
  useEffect(() => {
    const controller = new AbortController();
    resellerApi.get(base, { signal: controller.signal })
      .then(({ data }) => setResult({ base, version, items: data?.items ?? [] }))
      .catch(error => { if (!controller.signal.aborted) setResult({ base, version, error: error.response?.data?.message || "Users could not be loaded." }); });
    return () => controller.abort();
  }, [base, version]);
  const current = result?.base === base ? result : null;
  const writable = business && active;
  async function save(body) {
    const user = dialog?.user;
    const saved = await operate(() => user ? resellerApi.patch(`${base}/${user.id}`, body) : resellerApi.post(base, body).then(response => response.data),
      null, user ? "User updated." : "Invitation created. The user activates the account by choosing a password.");
    if (saved) setDialog(null);
  }
  return <Panel className="grid gap-3 lg:col-span-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <SectionHeading>Customer Users</SectionHeading>
      {writable && <Button variant="primary" disabled={busy} onClick={() => setDialog({ user: null })}>Invite User</Button>}
    </div>
    {!business && <p className="text-sm text-muted">Personal customers have a single account holder; user administration is not available.</p>}
    {business && !active && <p className="text-sm text-muted">Reactivate the customer to change its users.</p>}
    {!current && <StateNotice loading>Loading users</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {current?.items && <DataTable label="Customer Users" rows={current.items} empty="No users." columns={[
      ["User", row => <><strong>{row.fullName}</strong><small className="block break-all text-muted">{row.email}</small></>],
      ["Role", row => roleLabel(row.role)],
      ["Status", row => row.invitationPending ? "Invitation pending" : <StatusBadge domain="lifecycle" status={row.isActive ? "active" : "inactive"} />],
      ["Actions", row => writable ? <Button disabled={busy} onClick={() => setDialog({ user: row })}
        aria-label={`Edit ${row.fullName}`}>Edit</Button> : "—"],
    ]} />}
    {dialog && <UserDialog key={dialog.user?.id ?? "new"} user={dialog.user} busy={busy} onSubmit={save} onClose={() => setDialog(null)} />}
  </Panel>;
}
