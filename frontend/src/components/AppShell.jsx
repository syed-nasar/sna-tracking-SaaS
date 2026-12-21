import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, UserRound, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/auth-context";
import { useBrand } from "../context/brand";
import BrandMark from "./BrandMark";
import snaLogoDark from "./auth/sna-logo-dark.png";
import snaMarkDark from "../assets/brand/sna-mark-dark.png";
import "./wc15-foundation.css";
import NotificationBell from "./NotificationBell";
import ThemeSelector from "./ThemeSelector";
import HeaderDisclosure from "./HeaderDisclosure";
import PlatformSearch, { ResellerSearch, TenantSearch } from "./PlatformSearch";
import { IconButton, ReadOnlyBadge } from "./WorkspaceUi";
import { resolveWorkspacePage } from "./workspace-navigation";

const roleLabels = { tenant_admin: "Administrator", manager: "Manager", viewer: "Viewer" };

function Navigation({ groups, active, collapsed = false, onNavigate, id }) {
  return <nav id={id} aria-label="Workspace Navigation" className="workspace-navigation min-h-0 flex-1 space-y-4 overflow-y-auto p-2.5">
    {groups.filter(group => group.items.some(item => !item.hidden)).map(({ name, items }) => (
      <div key={name} className="space-y-1">
        {!collapsed && <p className="px-2 pb-1 text-xs font-semibold text-muted">{name}</p>}
        {items.filter(item => !item.hidden).map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined} aria-current={to === active ? "page" : undefined}
            onClick={onNavigate}
            className={`workspace-nav-link relative flex min-h-10 items-center gap-2.5 rounded-lg text-sm font-medium text-secondary hover:bg-hover ${collapsed ? "justify-center px-2" : "px-3"}`}>
            <Icon size={18} aria-hidden="true" className="shrink-0" />
            {!collapsed && <span className="min-w-0 break-words">{label}</span>}
          </Link>
        ))}
      </div>
    ))}
  </nav>;
}

function Breadcrumbs({ home, workspace, page, entityName }) {
  return <nav aria-label="Breadcrumb" className="min-w-0">
    <ol className="flex min-w-0 items-center gap-1.5 text-sm">
      {page.active !== home && <li className="hidden shrink-0 items-center gap-1.5 md:flex">
        <Link to={home} className="text-muted hover:text-ink">{workspace}</Link>
        <ChevronRight size={13} aria-hidden="true" className="text-muted" />
      </li>}
      {page.parent && <li className="hidden shrink-0 items-center gap-1.5 md:flex">
        <Link to={page.parent.to} className="text-muted hover:text-ink">{page.parent.label}</Link>
        <ChevronRight size={13} aria-hidden="true" className="text-muted" />
      </li>}
      <li aria-current="page" className="min-w-0 truncate font-semibold" title={page.title}>{page.title}</li>
      {entityName && <li className="hidden min-w-0 items-center gap-1.5 text-muted xl:flex" aria-hidden="true">
        <span className="truncate" title={entityName}>{entityName}</span>
      </li>}
    </ol>
  </nav>;
}

function AccountMenu({ identity, role, brand, tenant, logout, showIdentity }) {
  const initials = identity.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return <HeaderDisclosure label="Account menu" trigger={<>
    <span aria-hidden="true" className="workspace-avatar grid size-6 place-items-center rounded-full bg-accent-soft text-[10px] font-bold text-accent">{initials}</span>
    {showIdentity && <span className="workspace-account-title hidden min-w-0 text-start md:block" aria-hidden="true">
      <strong className="block truncate">{identity}</strong><small className="block truncate text-muted">{role}</small>
    </span>}
    <ChevronDown size={14} className="hidden sm:block" aria-hidden="true" />
  </>}>
      <div className="border-b border-line px-2 pb-2">
        <p className="break-words text-sm font-semibold">{identity}</p>
        {role && <p className="break-words text-xs text-muted">{role}</p>}
      </div>
      {tenant && <Link to="/account" data-close-disclosure className="workspace-menu-action">
        <UserRound size={16} aria-hidden="true" /> Account Settings
      </Link>}
      {brand?.support_email && <a className="workspace-menu-action" href={`mailto:${brand.support_email}`}>Email Support</a>}
      {brand?.support_phone && <a className="workspace-menu-action" href={`tel:${brand.support_phone}`}>Call Support</a>}
      {brand?.support_website && <a className="workspace-menu-action" href={brand.support_website}
        target="_blank" rel="noreferrer">Support Website</a>}
      <button type="button" onClick={logout} className="workspace-menu-action w-full text-start">
        <LogOut size={16} aria-hidden="true" /> Sign Out
      </button>
  </HeaderDisclosure>;
}

export default function AppShell({ children, title, workspace, workspaceLabel, entityName, groups, platform = false, reseller = false }) {
  const { session, logout } = useAuth();
  const identityBrand = useBrand();
  const location = useLocation();
  const page = resolveWorkspacePage(groups, location.pathname, title);
  const drawer = useRef(null);
  const openDrawer = useRef(null);
  const dismissDrawer = useRef(null);
  const desktopToggle = useRef(null);
  const profile = session?.profile;
  const tenant = !platform && !reseller;
  const collapseKey = platform ? "sna-fleet.platform-sidebar" : reseller ? "sna-fleet.reseller-sidebar" : "sna-fleet.tenant-sidebar";
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const preference = sessionStorage.getItem(collapseKey) ?? (reseller ? sessionStorage.getItem("sna-fleet.tenant-sidebar") : null);
      return preference === "collapsed";
    } catch { return false; }
  });
  const home = platform ? "/platform/dashboard" : reseller ? "/reseller/dashboard" : "/dashboard";

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => { if (desktop.matches && drawer.current?.open) drawer.current.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (drawer.current?.open) drawer.current.close();
  }, [location.key]);

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try { sessionStorage.setItem(collapseKey, next ? "collapsed" : "expanded"); } catch {
      // Keep the current shell preference in memory.
    }
  }

  function closeDrawer() {
    drawer.current?.close();
  }

  function showDrawer() {
    drawer.current.showModal();
    dismissDrawer.current?.focus();
  }

  const identity = profile?.fullName || profile?.full_name || (platform ? "Platform Administrator" : "Account");
  const role = platform ? "Platform Administrator" : reseller ? "Reseller Administrator" : roleLabels[profile?.role];
  const brandName = identityBrand?.display_name || "SNA Fleet";
  // WC-15: without a reseller brand the shell carries the approved SNA Technologies logo (full lock-up, or the
  // compact mark when collapsed). A reseller brand keeps its existing white-label rendering unchanged.
  const brand = (compact, mobile = false) => identityBrand ? (
    <Link to={home} onClick={mobile ? closeDrawer : undefined}
      className={`flex min-w-0 items-center gap-2.5 ${compact ? "justify-center" : ""}`} aria-label={`${brandName} Home`}>
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-action"><BrandMark brand={identityBrand} size={18} /></span>
      {!compact && <span className="min-w-0">
        <span title={brandName} className="workspace-brand-name block truncate text-sm font-semibold tracking-tight">{brandName}</span>
        <span title={platform?"Fleet Management":workspace} className="block truncate text-xs text-muted">{platform?"Fleet Management":workspace}</span>
      </span>}
    </Link>
  ) : (
    <Link to={home} onClick={mobile ? closeDrawer : undefined}
      className={`flex min-w-0 items-center ${compact ? "justify-center" : ""}`} aria-label="SNA Fleet Home">
      {compact ? <img className="sna-brand-mark" src={snaMarkDark} alt="" />
        : <span className="sna-brand-lockup">
          <img className="sna-brand-logo" src={snaLogoDark} alt="SNA Technologies" />
          <span className="sna-brand-product"><strong>SNA Fleet</strong><span>Fleet Intelligence</span></span>
        </span>}
    </Link>
  );

  return <div data-collapsed={collapsed} data-workspace={platform?"platform":reseller?"reseller":"tenant"}
    className="workspace-shell min-h-screen bg-canvas text-ink">
    <a href="#workspace-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-panel focus:p-3">Skip to Content</a>
    <aside className="workspace-sidebar fixed inset-y-0 start-0 z-40 hidden flex-col border-e border-line bg-nav lg:flex">
      <div className={`workspace-brand-row flex h-14 shrink-0 items-center border-b border-line ${collapsed ? "justify-center" : "px-3"}`}>{brand(collapsed)}</div>
      {platform&&!collapsed&&<p className="platform-workspace-role">{workspace}</p>}
      {reseller&&!collapsed&&<p className="reseller-workspace-role">Reseller Administration</p>}
      <Navigation id="workspace-desktop-navigation" groups={groups} active={page.active} collapsed={collapsed} />
      <div className="workspace-sidebar-footer border-t border-line p-2.5">
        <button ref={desktopToggle} type="button" className="ds-button w-full" aria-expanded={!collapsed} aria-controls="workspace-desktop-navigation"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand Sidebar" : undefined} onClick={toggleSidebar}>
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <><PanelLeftClose size={18} aria-hidden="true" /> Collapse Sidebar</>}
        </button>
      </div>
    </aside>
    <dialog id="workspace-navigation-drawer" ref={drawer} aria-label="Workspace Navigation"
      onClick={event => { if (event.target === event.currentTarget) closeDrawer(); }}
      onClose={() => {
        const focused = document.activeElement;
        if (focused && focused !== document.body && !drawer.current?.contains(focused) && focused.getClientRects().length) return;
        const target = openDrawer.current?.getClientRects().length ? openDrawer : desktopToggle;
        target.current?.focus();
      }}
      className="workspace-drawer fixed inset-y-0 start-0 m-0 h-dvh max-h-none w-[min(88vw,18rem)] max-w-none border-e border-line bg-nav text-ink open:flex open:flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        {brand(false, true)}
        <IconButton ref={dismissDrawer} label="Close navigation" icon={X} onClick={closeDrawer} />
      </div>
      <Navigation groups={groups} active={page.active} onNavigate={closeDrawer} />
    </dialog>
    <div className="workspace-content">
      <header className="workspace-topbar sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-line bg-panel px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <IconButton ref={openDrawer} label="Open sidebar" icon={Menu} aria-haspopup="dialog" aria-controls="workspace-navigation-drawer"
            className="lg:hidden" onClick={showDrawer} />
          <div className="min-w-0">
            <p className="workspace-header-identity truncate text-xs text-muted" title={workspace}>
              {identityBrand && identityBrand.display_name !== workspace ? identityBrand.display_name : workspace}
            </p>
            <Breadcrumbs home={home} workspace={workspaceLabel} page={page} entityName={entityName} />
          </div>
          {!platform && !reseller && profile?.role === "viewer" && <ReadOnlyBadge />}
        </div>
        {platform && session?.type === "platform" && <div className="platform-search-slot">
          <PlatformSearch key={profile?.id ?? "platform"} groups={groups} />
        </div>}
        {/* PO Decision 7: role-scoped search in customer and reseller workspaces. */}
        {tenant && session?.type === "tenant" && <div className="platform-search-slot">
          <TenantSearch key={profile?.id ?? "tenant"} groups={groups} />
        </div>}
        {reseller && session?.type === "reseller" && <div className="platform-search-slot">
          <ResellerSearch key={profile?.id ?? "reseller"} groups={groups} />
        </div>}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeSelector />
          {tenant && <NotificationBell />}
          <AccountMenu identity={identity} role={role} brand={identityBrand} tenant={tenant} logout={logout} showIdentity={platform||reseller} />
        </div>
      </header>
      <div id="workspace-content" tabIndex={-1} data-layout={page.layout} className="workspace-page outline-none">{children}</div>
    </div>
  </div>;
}
