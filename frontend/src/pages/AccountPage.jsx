import { Button } from "../components/WorkspaceUi";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { useEffect, useState } from "react";
import TenantLayout from "../components/TenantLayout";
import ThemeSelector from "../components/ThemeSelector";
import ProviderCommandConsent from "../components/ProviderCommandConsent";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";

const inputClass = "field-control";
const panelClass = "space-y-4 rounded-xl border border-line bg-panel p-5";

export default function AccountPage() {
  const { session, logout, refreshTenantProfile } = useAuth();
  const isBusiness = session.profile.customerType === "business";
  const title = isBusiness ? "Company Account" : "My Account";
  const [account, setAccount] = useState(null);
  const [fullName, setFullName] = useState("");
  const [loadError, setLoadError] = useState("");
  const [profileResult, setProfileResult] = useState(null);
  const [passwordError, setPasswordError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    tenantApi.get("/users/me", { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setAccount(data);
      setFullName(data.fullName);
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setLoadError(error.response?.data?.message || "Could not load your account.");
      }
    });
    return () => controller.abort();
  }, []);

  async function saveProfile(event) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileResult(null);
    try {
      const { data } = await tenantApi.patch("/users/me", { fullName: fullName.trim() });
      setFullName(data.fullName);
      void refreshTenantProfile();
      setProfileResult({ message: "Profile saved.", success: true });
    } catch (error) {
      setProfileResult({ message: error.response?.data?.message || "Could not save your profile." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordError("");
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = fields.get("currentPassword");
    const newPassword = fields.get("newPassword");

    if ([...newPassword].length < 12 || new TextEncoder().encode(newPassword).length > 72) {
      setPasswordError("Use at least 12 characters and at most 72 UTF-8 bytes.");
      return;
    }
    if (newPassword !== fields.get("confirmPassword")) {
      setPasswordError("The new passwords must match.");
      return;
    }

    setSavingPassword(true);
    try {
      await tenantApi.patch("/users/me/password", { currentPassword, newPassword });
      form.reset();
      logout();
    } catch (error) {
      setPasswordError(error.response?.data?.message || "Could not change your password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <TenantLayout title={title}>
      <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
        <CustomerPageHeader title={title} description="Manage your profile and password." />
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-panel p-4 shadow-panel">
          <h2 className="font-semibold">Display Preferences</h2>
          <ThemeSelector showLabel />
        </section>
        {loadError && <p role="alert" className="text-negative">{loadError}</p>}
        {!account && !loadError && <p role="status">Loading account…</p>}
        {account && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form className={panelClass} onSubmit={saveProfile}>
              <h2 className="text-lg font-semibold">Profile</h2>
              <dl className="space-y-3 text-sm">
                {isBusiness && (
                  <>
                    <div><dt className="text-muted">Company</dt><dd className="break-words">{session.profile.tenantName}</dd></div>
                    <div><dt className="text-muted">Company Slug</dt><dd className="break-words">{session.profile.tenantSlug ?? account.tenantSlug}</dd></div>
                  </>
                )}
                <div><dt className="text-muted">Email</dt><dd className="break-all">{session.profile.email}</dd></div>
                <div><dt className="text-muted">Role</dt><dd>{{tenant_admin:"Administrator",manager:"Manager",viewer:"Viewer"}[session.profile.role] ?? "Unknown"}</dd></div>
              </dl>
              <label className="block space-y-1">
                <span>Full name</span>
                <input className={inputClass} autoComplete="name" required maxLength={150}
                  value={fullName} onChange={(event) => setFullName(event.target.value)} />
              </label>
              <Button type="submit" variant="primary" disabled={savingProfile || !fullName.trim()}>
                {savingProfile ? "Saving…" : "Save profile"}
              </Button>
              {profileResult && (
                <p role={profileResult.success ? "status" : "alert"}
                  className={profileResult.success ? "text-positive" : "text-negative"}>
                  {profileResult.message}
                </p>
              )}
            </form>
            <form className={panelClass} onSubmit={changePassword}>
              <h2 className="text-lg font-semibold">Change Password</h2>
              <p className="text-sm text-muted">Changing your password signs you out of all sessions.</p>
              <fieldset disabled={savingPassword} className="space-y-4">
                <label className="block space-y-1">
                  <span>Current Password</span>
                  <input className={inputClass} name="currentPassword" type="password" autoComplete="current-password" required />
                </label>
                <label className="block space-y-1">
                  <span>New Password</span>
                  <input className={inputClass} name="newPassword" type="password" autoComplete="new-password" required />
                </label>
                <label className="block space-y-1">
                  <span>Confirm New Password</span>
                  <input className={inputClass} name="confirmPassword" type="password" autoComplete="new-password" required />
                </label>
                <Button type="submit" variant="primary">{savingPassword ? "Changing…" : "Change Password"}</Button>
              </fieldset>
              {passwordError && <p role="alert" className="text-negative">{passwordError}</p>}
            </form>
          </div>
        )}
        {session.profile.role === "tenant_admin" && <ProviderCommandConsent panelClass={panelClass} />}
      </main>
    </TenantLayout>
  );
}
