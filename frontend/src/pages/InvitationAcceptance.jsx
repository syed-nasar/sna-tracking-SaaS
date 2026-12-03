
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useBrand,useBrandResolution,brandLogin } from "../context/brand";
import AuthLayout, { AuthBrandFeedback, AuthField } from "../components/auth/AuthLayout";
import { ArrowRight, CheckCircle2, LoaderCircle, LockKeyhole } from "lucide-react";
import { resellerBrandLogin } from "../context/auth-brand-routing";
import api from "../services/api";

export default function InvitationAcceptance({reseller=false}) {
  const navigate = useNavigate();
  const brand=useBrand();
  const resolution=useBrandResolution();
  const brandReady=resolution.status==="ready";
  const brandSlug=brandReady?brand?.slug:undefined;
  const loginPath=reseller?resellerBrandLogin(brandSlug):brandLogin(brand);
  const [activatedLogin,setActivatedLogin]=useState(null);

  const [form, setForm] = useState(() => ({
    token: new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "",
    password: "",
    confirmPassword: "",
  }));

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("token")) {
      window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
    }
  },[]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError("");
    setInvalidField(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading || !brandReady) return;

    setError("");
    setInvalidField(null);
    function fieldError(name, message) {
      setError(message);
      setInvalidField(name);
      event.currentTarget.elements.namedItem(name)?.focus();
    }

    const token = form.token.trim();

    if (!/^[a-f0-9]{64}$/.test(token)) {
      fieldError("token", "Enter a valid 64-character invitation token.");
      return;
    }

    if (form.password.length < 12) {
      fieldError("password", "Password must contain at least 12 characters.");
      return;
    }

    if (
      new TextEncoder().encode(form.password).length > 72
    ) {
      fieldError("password", "Password must not exceed 72 UTF-8 bytes.");
      return;
    }

    if (form.password !== form.confirmPassword) {
      fieldError("confirmPassword", "Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const response = await api.post(
        reseller?"/reseller/auth/accept":"/auth/invitations/accept",
        {
          token,
          password: form.password,
          brandSlug,
        }
      );

      if (response.data?.accountActivated !== true) {
        throw new Error("Unexpected activation response");
      }

      setForm({
        token: "",
        password: "",
        confirmPassword: "",
      });

      setActivatedLogin(loginPath);
      setSuccess(true);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to accept invitation."
      );
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return <AuthLayout brand={brand} title="Account Activated" success
      description={reseller ? "Your reseller administrator account is ready. Sign in with your reseller slug, email address and new password." :
        "Your account is ready. Sign in with your email address and new password. For Business accounts, use your company slug."}>
      <div className="auth-success">
        <CheckCircle2 size={32} aria-hidden="true" />
        <button type="button" onClick={() => navigate(activatedLogin)} className="auth-primary">
          {reseller ? "Continue to Reseller Login" : "Continue to Fleet Login"}<ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </AuthLayout>;
  }

  return <AuthLayout brand={brand} title={reseller ? "Activate Your Reseller Account" : "Accept Your Invitation"}
    description={reseller ? "Use your invitation to create your reseller administrator password." :
      "Create a password to activate your fleet account."}
    navigation={brandReady?<Link to={loginPath}>Already activated? Sign in</Link>:<Link to="/login">Return to Fleet Login</Link>}>
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={loading}>
      <div className="auth-field">
        <label htmlFor="token">Invitation Token</label>
        <textarea id="token" name="token" required rows={2} spellCheck={false} autoComplete="off"
          value={form.token} onChange={handleChange} placeholder="Paste your invitation token"
          aria-invalid={invalidField === "token" || undefined}
          aria-describedby={invalidField === "token" ? "invitation-guidance invitation-error" : "invitation-guidance"} disabled={loading} />
        <p className="auth-guidance" id="invitation-guidance">Invitation tokens expire after 24 hours and work once.
          To recover a cleared token, reopen your invitation link or paste it here.</p>
      </div>
      <AuthField id="password" name="password" label="New Password" password icon={LockKeyhole} required minLength={12}
        aria-invalid={invalidField === "password" || undefined}
        aria-describedby={invalidField === "password" ? "invitation-error" : undefined}
        autoComplete="new-password" value={form.password} onChange={handleChange} disabled={loading}
        placeholder="Minimum 12 characters" />
      <AuthField id="confirmPassword" name="confirmPassword" label="Confirm Password" password icon={LockKeyhole} required minLength={12}
        aria-invalid={invalidField === "confirmPassword" || undefined}
        aria-describedby={invalidField === "confirmPassword" ? "invitation-error" : undefined}
        autoComplete="new-password" value={form.confirmPassword} onChange={handleChange} disabled={loading}
        placeholder="Re-enter your password" />
      <AuthBrandFeedback {...resolution} />
      {error && <p id="invitation-error" className="auth-error" role="alert">{error}</p>}
      <button type="submit" className="auth-primary" disabled={loading || !brandReady}>
        {loading ? <><LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />Activating account&hellip;</> :
          <>Activate Account<ArrowRight size={18} aria-hidden="true" /></>}
      </button>
    </form>
  </AuthLayout>;
}
