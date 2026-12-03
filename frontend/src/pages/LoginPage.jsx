
import { useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import {
  Mail,
  LockKeyhole,
  Building2,
  UserRound,
  ArrowRight,
  LoaderCircle,
  ShieldCheck,
  UsersRound,
} from "lucide-react";

import { useAuth } from "../context/auth-context";
import AuthLayout, { AuthBrandFeedback, AuthField } from "../components/auth/AuthLayout";
import { resellerBrandLogin } from "../context/auth-brand-routing";
import { useBrand, useBrandResolution } from "../context/brand";

export default function LoginPage({ type = "tenant" }) {
  const {brandSlug}=useParams();
  return <LoginForm key={brandSlug} type={type} brandSlug={brandSlug} />;
}

function LoginForm({ type,brandSlug }) {
  const { state } = useLocation();
  if (type === "tenant" && brandSlug && state?.signInType === "reseller") type = "reseller";
  const isPlatform = type === "platform";
  const isReseller=type==="reseller";
  const brand=useBrand();
  const resolution=useBrandResolution();
  const brandReady=resolution.status==="ready";
  const resellerSlug=brandReady?brand?.slug:undefined;
  const fleetLogin=resellerSlug?`/r/${resellerSlug}/login`:"/login";
  const resellerLogin=resellerBrandLogin(resellerSlug);

  const { session, signInTenant, signInPlatform,signInReseller } = useAuth();

  const [customerType, setCustomerType] = useState(() => state?.customerType === "business" ? "business" : "personal");

  const [form, setForm] = useState({
    tenantSlug: "",
    email: "",
    password: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const defaultDestination = isPlatform
    ? "/platform/dashboard"
    : isReseller ? "/reseller/dashboard" : "/dashboard";
  const requested = state?.returnTo;
  const pathname = requested?.pathname;
  const validReturn = state?.authType === type && typeof pathname === "string" &&
    pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.includes("\\") &&
    pathname !== "/login" && pathname !== "/platform/login" &&
    pathname.startsWith("/platform/") === isPlatform &&
    pathname.startsWith("/reseller/") === isReseller && pathname!=="/reseller/login";
  const destination = validReturn ? requested : defaultDestination;

  if (session?.type === type) {
    return <Navigate to={destination} replace />;
  }

  const updateField = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const selectCustomerType = (value) => {
    if (loading) return;

    setCustomerType(value);
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading || !brandReady) return;

    setError("");
    setLoading(true);

    try {
      const email = form.email.trim();
      const password = form.password;

      if (isPlatform) {
        await signInPlatform({
          email,
          password,
        });
      } else if (isReseller) {
        await signInReseller({slug:resellerSlug??form.tenantSlug.trim().toLowerCase(),email,password});
      } else if (customerType === "business") {
        await signInTenant({
          tenantSlug: form.tenantSlug.trim().toLowerCase(),
          resellerSlug,
          email,
          password,
        });
      } else {
        // Personal customers do not need a tenant slug.
        await signInTenant({
          resellerSlug,
          email,
          password,
        });
      }

    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to sign in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const navigation = !brandReady ? <Link to="/login">Return to Fleet Login</Link> : isPlatform || isReseller
    ? <Link to={isReseller ? fleetLogin : "/login"}>Switch to Fleet Login</Link>
    : <><p>Administrator Access</p><div>
      {brandReady && !brand && <Link to="/platform/login"><ShieldCheck size={17} aria-hidden="true" />Platform Administrator Login</Link>}
      <Link to={resellerLogin}><UsersRound size={17} aria-hidden="true" />Reseller Administrator Login</Link>
    </div></>;

  return <AuthLayout brand={brand}
    title={isPlatform ? "Platform Administration" : isReseller ? "Reseller Administration" : "Welcome back"}
    description={isPlatform ? "Sign in to manage the fleet platform." : isReseller ?
      "Sign in to manage your reseller customers and inventory." : "Sign in to your fleet workspace."}
    navigation={navigation}>
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={loading}>
      {!isPlatform && !isReseller && <div className="auth-account-types" role="group" aria-label="Account type">
        <button type="button" aria-pressed={customerType === "personal"} disabled={loading} onClick={() => selectCustomerType("personal")}>
          <UserRound size={19} aria-hidden="true" /><span>Personal</span>
        </button>
        <button type="button" aria-pressed={customerType === "business"} disabled={loading} onClick={() => selectCustomerType("business")}>
          <Building2 size={19} aria-hidden="true" /><span>Business</span>
        </button>
      </div>}
      {!isPlatform && (isReseller || customerType === "business") &&
        <AuthField label={isReseller ? "Reseller Slug" : "Company Slug"} id="tenantSlug" name="tenantSlug" type="text"
          icon={Building2} required maxLength={100} autoComplete="organization" disabled={loading}
          placeholder={isReseller ? "Enter your reseller slug" : "Enter your company slug"}
          value={isReseller ? (resellerSlug ?? form.tenantSlug) : form.tenantSlug} readOnly={isReseller && Boolean(resellerSlug)}
          onChange={updateField} />}
      <AuthField id="email" name="email" type="email" label="Email address" icon={Mail}
        required maxLength={255} autoComplete="username" value={form.email} onChange={updateField}
        placeholder="Enter your email address" disabled={loading} />
      <AuthField id="password" name="password" label="Password" icon={LockKeyhole} password required
        autoComplete="current-password" value={form.password} onChange={updateField}
        placeholder="Enter your password" disabled={loading} />
      <AuthBrandFeedback {...resolution} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button type="submit" className="auth-primary" disabled={loading || !brandReady}>
        {loading ? <><LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />Signing in&hellip;</> :
          <><span>Sign in</span><ArrowRight size={19} aria-hidden="true" /></>}
      </button>
    </form>
  </AuthLayout>;
}
