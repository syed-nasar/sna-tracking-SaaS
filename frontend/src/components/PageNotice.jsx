import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, SearchX } from "lucide-react";
import { useAuth } from "../context/auth-context";
import AppShell from "./AppShell";
import TenantLayout from "./TenantLayout";
import { resellerGroups } from "./workspace-navigation";

// WC-15 D-22: a page the user cannot open, or that does not exist, says so plainly inside the user's own workspace
// instead of silently redirecting. The server remains the authority on access; this only explains the outcome.
export default function PageNotice({ kind = "not-found", title, message, home, homeLabel }) {
  const navigate = useNavigate();
  const Icon = kind === "access" ? Lock : SearchX;
  const heading = title ?? (kind === "access" ? "You don't have access to this page" : "Page not found");
  const text = message ?? (kind === "access"
    ? "Your role does not include this page. Ask your account administrator if you need it."
    : "This page does not exist or has moved. Check the address, or continue from your dashboard.");
  return <section className="ds-page-notice" data-kind={kind} aria-labelledby="page-notice-title">
    <span className="ds-page-notice-icon" aria-hidden="true"><Icon size={28} /></span>
    <h1 id="page-notice-title">{heading}</h1>
    <p>{text}</p>
    <div className="ds-page-notice-actions">
      <Link className="ds-button" data-variant="primary" to={home}>{homeLabel}</Link>
      {window.history.length > 1 && <button type="button" className="ds-button" data-variant="secondary" onClick={() => navigate(-1)}>
        <ArrowLeft size={16} aria-hidden="true" />Go Back</button>}
    </div>
  </section>;
}

export function TenantPageNotice(props) {
  const { session } = useAuth();
  const personal = session?.profile?.customerType === "personal";
  const title = props.kind === "access" ? "Access Restricted" : "Page Not Found";
  return <TenantLayout title={title}>
    <main className="mx-auto max-w-screen-2xl p-4 sm:p-6">
      <PageNotice home="/dashboard" homeLabel={personal ? "Go to My Dashboard" : "Go to Fleet Dashboard"} {...props} />
    </main>
  </TenantLayout>;
}

export function PlatformPageNotice() {
  return <main className="mx-auto max-w-screen-2xl p-4 sm:p-6">
    <PageNotice home="/platform/dashboard" homeLabel="Go to Platform Dashboard" />
  </main>;
}

export function ResellerPageNotice() {
  const { session } = useAuth();
  return <AppShell reseller title="Page Not Found" workspaceLabel="Reseller"
    workspace={session?.profile?.display_name || "Reseller Workspace"} groups={resellerGroups}>
    <main className="mx-auto max-w-screen-2xl p-4 sm:p-6">
      <PageNotice home="/reseller/dashboard" homeLabel="Go to Reseller Dashboard" />
    </main>
  </AppShell>;
}
