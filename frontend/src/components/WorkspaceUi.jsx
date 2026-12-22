import { useEffect, useId, useRef } from "react";
import { Inbox, ArrowLeft, CircleAlert, Eye, RefreshCw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { statusPresentation } from "./design-system-format";

const tones = {
  positive: "bg-positive-soft text-positive",
  caution: "bg-caution-soft text-caution",
  negative: "bg-negative-soft text-negative",
  accent: "bg-accent-soft text-accent",
  special: "bg-special-soft text-special",
  neutral: "bg-hover text-muted",
  info: "bg-info-soft text-info",
};

const legacyBadgeLabels = { online: "Online", offline: "Offline", unknown: "Unknown" };

export function StatusBadge({ children, tone, dot = true, domain, status }) {
  const mapped = domain ? statusPresentation(domain, status) : null;
  const label = typeof children === "string" && Object.hasOwn(legacyBadgeLabels, children)
    ? legacyBadgeLabels[children] : children ?? mapped?.label;
  return <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone ?? mapped?.tone] ?? tones.neutral}`}>
    {dot && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}
    {label}
  </span>;
}

export function MetricCard({ title, value, description, icon: Icon, busy, tone = "accent", to, variant = "standard", artwork }) {
  const Component = to ? Link : "div";
  return <Component {...(to ? { to } : {})} aria-busy={busy || undefined}
    className={`ds-panel ds-metric block h-full ${to ? "hover:border-accent-line hover:bg-field" : ""}`} data-variant={variant} data-tone={tone}>
    {artwork && (typeof artwork === "string"
      ? <img className="ds-metric-artwork" src={artwork} alt="" draggable={false}/>
      : <span className="ds-metric-artwork ds-metric-artwork-svg" aria-hidden="true">{artwork}</span>)}
    <div className="ds-metric-head flex items-center justify-between gap-3">
      <p className="text-sm font-medium text-muted">{title}</p>
      {Icon && <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tones[tone] ?? tones.neutral}`}>
        <Icon size={17} aria-hidden="true" />
      </span>}
    </div>
    {busy ? <p role="status" className="mt-2 h-8 w-16 motion-safe:animate-pulse rounded bg-hover"><span className="sr-only">Loading {title}</span></p>
      : <p data-value-kind={typeof value === "number" ? "number" : "text"} className="ds-metric-value mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums">{value ?? "Unavailable"}</p>}
    {description && <p className="ds-metric-description mt-1 text-xs text-muted">{description}</p>}
  </Component>;
}

export function PageHeader({ title, description, children, compact = false }) {
  return <div className={`ds-page-heading flex flex-wrap items-end justify-between gap-3 ${compact ? "mb-4" : "mb-6"}`}>
    <div className="ds-page-heading-copy min-w-0">
      <h1 className="break-words text-(length:--ui-text-heading) font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
    </div>
    {children && <div className="ds-page-actions">{children}</div>}
  </div>;
}

export function BackLink({ to, children }) {
  return <Link to={to}
    className="mb-1 inline-flex items-center gap-2 text-sm font-medium text-muted transition hover:text-ink">
    <ArrowLeft size={17} aria-hidden="true" />
    {children}
  </Link>;
}

export function SearchField({ label, value, onChange, placeholder, maxLength, showLabel = false }) {
  return <label className="ds-field">
    <span className={showLabel ? undefined : "sr-only"}>{label}</span>
    <span className="relative block">
    <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" size={16} aria-hidden="true" />
    <input type="search" className="field-control ps-9" value={value} maxLength={maxLength}
      onChange={(event) => onChange(event.target.value)} placeholder={placeholder || label} />
    </span>
  </label>;
}

export function StateNotice({ children, error = false, loading = false, onRetry }) {
  if (error) return <div role="alert" className="flex flex-wrap items-start gap-2 rounded-lg border border-negative-line bg-negative-soft p-3 text-sm text-negative">
    <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" /><div className="min-w-0 grow">{children}</div>
    {onRetry && <Button onClick={onRetry}>Retry</Button>}
  </div>;
  if (loading) return <div role="status" className="space-y-2 p-4 text-sm text-muted">
    <span>{children || "Loading…"}</span>
    <Skeleton className="h-2 w-2/3" />
    <Skeleton className="h-2 w-2/5" />
  </div>;
  return <p className="ds-empty"><Inbox size={17} aria-hidden="true" /><span className="min-w-0">{children}</span></p>;
}

export function Skeleton({ className = "" }) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded bg-hover ${className}`} />;
}

export function Modal({ labelId, descriptionId, onClose, busy, children, className = "", placement = "center" }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    if (!node.open) node.showModal();
    return () => {
      requestAnimationFrame(() => {
        if (!node.isConnected && previous?.isConnected) previous.focus();
      });
    };
  }, []);
  return <dialog ref={dialog} aria-labelledby={labelId} aria-describedby={descriptionId} onClose={onClose}
    onCancel={(event) => {
      event.preventDefault();
      if (!busy) onClose?.();
    }}
    className={`w-[calc(100%-2rem)] max-w-xl overflow-y-auto border border-line bg-elevated text-ink shadow-overlay
      ${placement === "end" ? "ds-drawer" : "m-auto max-h-[calc(100dvh-2rem)] rounded-panel"} ${className}`}>
    {children}
  </dialog>;
}

export function Drawer(props) {
  return <Modal {...props} placement="end" />;
}

export function Button({ variant = "secondary", type = "button", className = "", ...props }) {
  return <button {...props} type={type} data-variant={variant} className={`ds-button ${className}`} />;
}

// WC-15 consistency: the one Refresh pattern for every workspace (PRODUCT_DESIGN_SYSTEM.md, Refresh).
// - Secondary button at control height, 16 px icon, visible label "Refresh". On phones the label is visually
//   hidden (icon-only square); it stays in the accessible name and as a tooltip.
// - A more specific name ("Refresh Summary") keeps "Refresh" visible and adds the rest for assistive technology,
//   so the accessible name always contains the visible label.
// - Loading: disabled, aria-busy and a spinning icon at full opacity. Errors are reported by the page; Refresh
//   stays enabled so the user can try again.
// - Placement: first control in the page or panel header actions (PageHeader, PanelHeader), before the primary.
export function RefreshButton({ busy, onRefresh, children = "Refresh" }) {
  const name = typeof children === "string" ? children : "Refresh";
  const visible = name.startsWith("Refresh") ? "Refresh" : name;
  const rest = name.slice(visible.length);
  return <Button className="ds-refresh" variant="secondary" disabled={busy} aria-busy={busy || undefined} title={name}
    onClick={onRefresh}>
    <RefreshCw size={16} aria-hidden="true" className={busy ? "motion-safe:animate-spin" : undefined} />
    <span className="ds-refresh-label">{visible}</span>{rest && <span className="sr-only">{rest}</span>}
  </Button>;
}

// WC-15 consistency: panel (section) header. Title and optional description on the left; actions on the right,
// Refresh first and the primary action last. Wraps below the title on narrow panels.
export function PanelHeader({ title, description, children, as: Heading = "h2", id }) {
  return <div className="ds-panel-header">
    <div className="ds-panel-heading">
      <Heading id={id} className="ds-panel-title">{title}</Heading>
      {description && <p className="ds-panel-description">{description}</p>}
    </div>
    {children && <div className="ds-panel-actions">{children}</div>}
  </div>;
}

export function IconButton({ label, icon: Icon, ...props }) {
  return <Button {...props} aria-label={label} className={`aspect-square ${props.className ?? ""}`}>
    <Icon size={17} aria-hidden="true" />
  </Button>;
}

export function ConfirmDialog({ title, description, onClose, onConfirm, busy, confirmLabel = "Confirm", destructive }) {
  const titleId = useId();
  const descriptionId = useId();
  return <Modal labelId={titleId} descriptionId={descriptionId} busy={busy} onClose={onClose}>
    <div className="space-y-4 p-5">
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <p id={descriptionId} className="text-sm text-muted">{description}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button autoFocus disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant={destructive ? "danger" : "primary"} disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </div>
  </Modal>;
}

// WC-15 D-18: tells a Viewer, on every page, that records can be viewed but not changed (the API enforces it).
export function ReadOnlyBadge({ label = "View Only" }) {
  return <span className="ds-readonly-badge" title="Your role can view records but not change them.">
    <Eye size={14} aria-hidden="true" /><span className="ds-readonly-label">{label}</span><span className="sr-only">: your role can view records but not change them</span>
  </span>;
}
