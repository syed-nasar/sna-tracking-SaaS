import { lazy, Suspense, useState } from "react";
import { Building2, ChartNoAxesColumn, Eye, EyeOff, MapPin, Radar } from "lucide-react";
import BrandMark from "../BrandMark";
import ThemeSelector from "../ThemeSelector";
import lightLogo from "./sna-logo-light.png";
import darkLogo from "./sna-logo-dark.png";
import "./auth.css";

const AuthGlobe = lazy(() => import("./AuthGlobe"));
const features = [[MapPin, "Live Tracking"], [Radar, "Geofencing"], [ChartNoAxesColumn, "Reports"], [Building2, "Fleet Management"]];

export default function AuthLayout({ brand, title, description, children, navigation, success = false }) {
  const company = brand?.display_name || "SNA Technologies";
  return <main className="auth-layout">
    <section className="auth-visual" aria-label="Product identity">
      <div className="auth-identity">
        {brand ? <div className="auth-reseller-logo"><BrandMark brand={brand} size={32} /></div> :
          <div className="auth-corporate-logo">
            <img className="auth-logo-light" src={lightLogo} alt="SNA Technologies" width="800" height="291" />
            <img className="auth-logo-dark" src={darkLogo} alt="SNA Technologies" width="800" height="291" />
          </div>}
        <div className="auth-product">
          <p>{brand ? brand.display_name : "SNA Fleet Management"}</p>
          <span>{brand ? "Fleet Management" : "GPS tracking, fleet operations and reporting."}</span>
        </div>
      </div>
      <Suspense fallback={<div className="auth-globe" aria-hidden="true" />}>
        <AuthGlobe />
      </Suspense>
      <ul className="auth-features">
        {features.map(([Icon, label]) => <li key={label}><Icon size={19} aria-hidden="true" />{label}</li>)}
      </ul>
    </section>
    <div className="auth-form-area">
      <section className="auth-panel" aria-labelledby="auth-heading">
        <header className="auth-heading" role={success ? "status" : undefined}>
          <h1 id="auth-heading">{title}</h1>
          <p>{description}</p>
        </header>
        {brand?.welcome && !success && <p className="auth-welcome">{brand.welcome}</p>}
        {children}
        {navigation && <nav className="auth-links" aria-label="Authentication options">{navigation}</nav>}
        <div className="auth-theme"><span aria-hidden="true">Theme</span><ThemeSelector segmented /></div>
        <footer className="auth-footer">
          {(brand?.support_email || brand?.support_phone || brand?.support_website) && <div className="auth-support">
            {brand.support_email && <a href={`mailto:${brand.support_email}`}>Email Support</a>}
            {brand.support_phone && <a href={`tel:${brand.support_phone}`}>Call Support</a>}
            {brand.support_website && <a href={brand.support_website}>Support Website</a>}
          </div>}
          <small>© {new Date().getFullYear()} {company}. All rights reserved.</small>
        </footer>
      </section>
    </div>
  </main>;
}

export function AuthField({ label, icon: Icon, password = false, ...props }) {
  const [visible, setVisible] = useState(false);
  return <div className="auth-field">
    <label htmlFor={props.id}>{label}</label>
    <div className="auth-input" data-password={password || undefined}>
      {Icon && <Icon size={17} aria-hidden="true" />}
      <input {...props} type={password ? (visible ? "text" : "password") : props.type} />
      {password && <button className="auth-reveal" type="button" aria-controls={props.id}
        aria-label={visible ? "Hide Password" : "Show Password"} onMouseDown={event => {
          if (document.activeElement?.id === props.id) event.preventDefault();
        }} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>}
    </div>
  </div>;
}
