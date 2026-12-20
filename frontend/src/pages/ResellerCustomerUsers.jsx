import { useEffect, useId, useState } from "react";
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

// PO Decision 4 with PO Decision 1: the reseller sees which trackers are billed for this customer.
// Subscription changes stay with SNA billing.
export function ResellerCustomerSubscriptions({ customerId, version }) {
  const [result, setResult] = useState(null);
  const path = `/reseller/customers/${customerId}/tracking-subscriptions`;
  useEffect(() => {
    const controller = new AbortController();
    resellerApi.get(path, { params: { limit: 50 }, signal: controller.signal })
      .then(({ data }) => setResult({ path, version, items: Array.isArray(data?.data) ? data.data : [], more: Boolean(data?.pagination?.hasMore) }))
      .catch(error => { if (!controller.signal.aborted) setResult({ path, version, error: error.response?.data?.message || "Subscriptions could not be loaded." }); });
    return () => controller.abort();
  }, [path, version]);
  const current = result?.path === path ? result : null;
  return <Panel className="grid gap-3 lg:col-span-2">
    <SectionHeading>GPS Tracking Subscriptions</SectionHeading>
    <p className="text-sm text-muted">Only active subscriptions are billed. Contact SNA billing to activate, suspend or cancel tracking.</p>
    {!current && <StateNotice loading>Loading subscriptions</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {current?.items && <DataTable label="GPS Tracking Subscriptions" rows={current.items} empty="No tracking subscriptions." columns={[
      ["Vehicle", row => row.vehicle_name ? `${row.vehicle_name}${row.vehicle_archived ? " (archived)" : ""}` : "—"],
      ["GPS Device", row => row.device_name || row.device_identifier],
      ["Status", row => <StatusBadge tone={{ active: "positive", suspended: "caution" }[row.status] ?? "neutral"}>{row.status[0].toUpperCase() + row.status.slice(1)}</StatusBadge>],
      ["Service Period", row => `${row.starts_on} – ${row.ends_on ?? "ongoing"}`],
    ]} />}
    {current?.more && <p className="text-sm text-muted">Showing the first 50 subscriptions.</p>}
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
