import { Button, Modal, RefreshButton, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import CustomerPageHeader from "../components/CustomerPageHeader";
import VehicleSafetySettings from "../components/VehicleSafetySettings";
import { useEffect, useRef, useState } from "react";
import TenantLayout from "../components/TenantLayout";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import { TenantPageNotice } from "../components/PageNotice";
import { requestedRecordClass, useRequestedRecord } from "../components/use-requested-record";

const roles = [
  ["viewer", "Viewer"],
  ["manager", "Manager"],
  ["tenant_admin", "Company Administrator"],
];
const inputClass = "field-control";
const panelClass = "rounded-xl border border-line bg-panel p-5";

function RoleOptions() {
  return roles.map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

function UserManagement({ profile }) {
  const { refreshTenantProfile } = useAuth();
  const createRequest = useRef(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [completed, setCompleted] = useState(-1);
  const reading = revision !== completed;
  const refresh = () => setRevision(value => value + 1);
  const [users, setUsers] = useState(null);
  const target = useRequestedRecord("user", users, "company-user");
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const [updateError, setUpdateError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    tenantApi.get("/users", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setUsers(data); setLoadError(""); }
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setLoadError(error.response?.data?.message || "Could not load users.");
        if (error.response?.status === 403) void refreshTenantProfile();
      }
    }).finally(() => {
      if (!controller.signal.aborted) setCompleted(revision);
    });
    return () => controller.abort();
  }, [refreshTenantProfile, revision]);

  async function createUser(event) {
    event.preventDefault();
    if (createRequest.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const fullName = fields.get("fullName").trim();
    const email = fields.get("email").trim();
    const password = fields.get("password");
    const role = fields.get("role");
    setFormError("");
    setNotice("");

    if (!fullName) {
      setFormError("Enter a full name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Enter a valid email address.");
      return;
    }
    if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
      setFormError("Use a password of at least 12 characters and at most 72 UTF-8 bytes.");
      return;
    }

    createRequest.current = true;
    setCreating(true);
    try {
      const { data } = await tenantApi.post("/users", { fullName, email, password, role });
      setUsers((current) => [...current, data]);
      form.reset();
      setCreateOpen(false);
      setNotice(`${data.fullName} was added.`);
    } catch (error) {
      setFormError(error.response?.data?.message || "Could not create the user.");
      if (error.response?.status === 403) void refreshTenantProfile();
    } finally {
      createRequest.current = false;
      setCreating(false);
    }
  }

  async function updateUser(user, changes) {
    setPendingId(user.id);
    setUpdateError("");
    setNotice("");
    try {
      const { data } = await tenantApi.patch(`/users/${user.id}`, changes);
      setUsers((current) => current.map((entry) => entry.id === data.id ? data : entry));
      setNotice(`${data.fullName} was updated.`);
    } catch (error) {
      setUpdateError(error.response?.data?.message || "Could not update the user.");
      if (error.response?.status === 403) void refreshTenantProfile();
    } finally {
      setPendingId(null);
    }
  }

  return (
    <TenantLayout title="User Management">
      <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
        <CustomerPageHeader title="User Management" description="Manage company access, roles, and account status.">
          <RefreshButton busy={reading || creating || pendingId !== null || createOpen} onRefresh={refresh} />
          {users && <Button disabled={reading} variant="primary" onClick={() => setCreateOpen(true)}>Add User</Button>}
        </CustomerPageHeader>
        {loadError && <StateNotice error onRetry={reading || creating || pendingId !== null || createOpen ? undefined : refresh}>{loadError}</StateNotice>}
        {!users && !loadError && <p role="status">Loading users…</p>}
        {notice && <p role="status" className="text-positive">{notice}</p>}
        {users && (
          <>
            {createOpen && <Modal labelId="add-customer-user" descriptionId={formError ? "add-user-error" : undefined} busy={creating} onClose={() => setCreateOpen(false)}>
            <form className={panelClass} onSubmit={createUser} autoComplete="off">
              <div className="mb-4 flex items-center justify-between gap-2"><h2 id="add-customer-user" className="text-lg font-semibold">Add User</h2>
                <Button disabled={creating} onClick={() => setCreateOpen(false)}>Close</Button></div>
              <fieldset disabled={creating} className="grid gap-4 sm:grid-cols-2">
                <label className="ds-field">
                  <span>Full Name</span>
                  <input className={inputClass} name="fullName" maxLength={150} required />
                </label>
                <label className="ds-field">
                  <span>Email Address</span>
                  <input className={inputClass} name="email" type="email" maxLength={255} required />
                </label>
                <label className="ds-field">
                  <span>Password</span>
                  <input className={inputClass} name="password" type="password" autoComplete="new-password" minLength={12} required />
                </label>
                <label className="ds-field">
                  <span>Role</span>
                  <select className={inputClass} name="role" defaultValue="viewer"><RoleOptions /></select>
                </label>
                <Button type="submit" variant="primary" className="justify-self-start">
                  {creating ? "Adding…" : "Add User"}
                </Button>
              </fieldset>
              {formError && <p id="add-user-error" role="alert" className="mt-3 text-negative">{formError}</p>}
            </form></Modal>}
            <section className={panelClass}>
              <h2 className="mb-4 text-lg font-semibold">Company Users</h2>
              {updateError && <StateNotice error>{updateError}</StateNotice>}
              {target.missing && <p role="status" className="text-sm text-muted">The requested user is no longer listed.</p>}
              <ul className="divide-y divide-line">
                {users.map((user) => {
                  const isSelf = String(user.id) === String(profile.id);
                  return (
                    <li key={user.id} id={`company-user-${user.id}`} tabIndex={-1} aria-current={String(user.id) === target.requested ? "true" : undefined}
                      className={"grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_13rem_7rem_7rem] md:items-center" + requestedRecordClass(String(user.id) === target.requested)}>
                      <div className="min-w-0">
                        <p className="break-words font-medium">{user.fullName}{isSelf && " (you)"}</p>
                        <p className="break-all text-sm text-muted">{user.email}</p>
                      </div>
                      {isSelf ? <div className="space-y-1">
                        <StatusBadge tone="neutral" dot={false}>{roles.find(([role]) => role === user.role)?.[1] ?? "Unknown Role"}</StatusBadge>
                        <p className="text-xs text-muted">You cannot change your own role.</p>
                      </div> : <select className={inputClass} aria-label={`Role for ${user.email}`} value={user.role}
                        disabled={reading || pendingId !== null}
                        onChange={(event) => updateUser(user, { role: event.target.value })}>
                        <RoleOptions />
                      </select>}
                      <StatusBadge domain="lifecycle" status={user.isActive ? "active" : "inactive"}/>
                      {!isSelf && (
                        <Button disabled={reading || pendingId !== null}
                          aria-label={`${user.isActive ? "Deactivate" : "Activate"} ${user.email}`}
                          className="justify-self-start"
                          onClick={() => updateUser(user, { isActive: !user.isActive })}>
                          {user.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
            <VehicleSafetySettings panelClass={panelClass} usersKey={users.map(user => `${user.id}:${user.role}:${user.isActive}`).join(",")} />
          </>
        )}
      </main>
    </TenantLayout>
  );
}

export default function UserManagementPage() {
  const { session } = useAuth();
  const profile = session.profile;
  // D-22: explain the restriction instead of silently redirecting; the API enforces it independently.
  if (profile.customerType !== "business") return <TenantPageNotice kind="access" title="Not available on personal accounts"
    message="User Management is part of business accounts. Your personal account has a single owner." />;
  if (profile.role !== "tenant_admin") return <TenantPageNotice kind="access"
    message="User Management is available to your company administrator. Ask them to add, change or remove users." />;
  return <UserManagement profile={profile} />;
}
