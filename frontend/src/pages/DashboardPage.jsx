import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Bell, Clock3, Cpu, History, MapPinned, Receipt, Truck, Users } from "lucide-react";
import { useMapIcons } from "../components/vehicle-icons";
import VehicleImage from "../components/VehicleImage";
import CustomerVehicleCard, { VehicleGpsBadges } from "../components/CustomerVehicleCard";
import { gpsOnlineValue, hasInstalledGps } from "../components/customer-vehicle-metrics";
import { formatCount, formatTimestamp } from "../components/design-system-format";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { AnalyticsPanel, CountDonut } from "../components/AnalyticsCharts";
import { countDistribution } from "../components/analytics-data";
import { MetricCard, RefreshButton, SearchField, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { Pagination, Panel, SectionHeading } from "../components/EnterpriseUi";
import { useAuth } from "../context/auth-context";
import { useBrand } from "../context/brand";
import VehicleCapacity from "../components/VehicleCapacity";
import DailyOperations from "../components/DailyOperations";
import TenantLayout from "../components/TenantLayout";
import { tenantApi } from "../services/api";
import vehicleArt from "../assets/enterprise/vehicle.webp";
import gpsArt from "../assets/enterprise/gps-tracker.webp";

// WC-15 Phase 3: a personal customer sees their own vehicle first, with the actions they actually take on it.
function MyVehicleSpotlight({ vehicle, iconKey, others }) {
  const name = vehicle.name || `Vehicle ${vehicle.id}`;
  const model = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ");
  const base = `/vehicles?vehicle=${encodeURIComponent(vehicle.id)}`;
  return <section className="wc15-spotlight" aria-labelledby="my-vehicle-title">
    <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} iconKey={iconKey} className="wc15-spotlight-image" />
    <div className="wc15-spotlight-body">
      <p className="wc15-eyebrow">{others > 0 ? "Your Vehicle" : "My Vehicle"}</p>
      <h2 id="my-vehicle-title" className="wc15-spotlight-title">{name}</h2>
      <p className="wc15-entity-meta">{vehicle.registrationNumber && <span className="wc15-plate">{vehicle.registrationNumber}</span>}
        {model && <span>{model}</span>}</p>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge domain="lifecycle" status={vehicle.status} />
        <VehicleGpsBadges vehicle={vehicle} />
      </div>
      <nav className="wc15-spotlight-actions" aria-label="My vehicle actions">
        <Link className="control control-primary" to={`${base}&section=tracking`}><MapPinned size={16} aria-hidden="true" />Track My Vehicle</Link>
        <Link className="control" to={`${base}&section=playback`}><History size={16} aria-hidden="true" />Trip History</Link>
        <Link className="control" to={`${base}&section=alerts`}><Bell size={16} aria-hidden="true" />Alerts</Link>
        <Link className="control" to={base}>Vehicle Details</Link>
      </nav>
    </div>
  </section>;
}

export default function DashboardPage() {
  const brand = useBrand();
  const { session } = useAuth();
  const personal = session?.profile?.customerType === "personal";
  const title = personal ? "My Vehicle Dashboard" : "Fleet Dashboard";
  // WC-15 D-18: the business dashboard speaks to what each role does. Permissions are unchanged (server-enforced).
  const role = session?.profile?.role;
  const viewer = !personal && role === "viewer";
  const operates = !personal && (role === "tenant_admin" || role === "manager");
  const description = personal ? "Review your vehicles, GPS devices, and tracking at a glance."
    : role === "manager" ? "Run day-to-day fleet operations: vehicle availability, GPS status, alerts and assignments."
    : viewer ? "Monitor fleet vehicles, GPS status and alerts. Your role can view records but not change them."
    : "Review fleet availability, GPS installation, and vehicle records.";
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastRefresh, setLastRefresh] = useState(null);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const refreshRequest = useRef(null);
  const mapIcons = useMapIcons(lastRefresh, personal);

  const loadVehicles = useCallback(async (signal) => {
    try {
      const response = await tenantApi.get("/vehicles", { signal });
      const payload = response.data;

      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.vehicles)
            ? payload.vehicles
            : null;

      if (!items) {
        throw new Error("Unexpected vehicles API response");
      }

      if (signal?.aborted) return;
      setError("");
      setVehicles(items);
      setOffset(0);
      setLastRefresh(new Date().toISOString());
    } catch (err) {
      if (signal?.aborted) return;
      setVehicles([]);

      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to load vehicles"
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadVehicles(controller.signal);
    });
    return () => { controller.abort(); refreshRequest.current?.abort(); };
  }, [loadVehicles]);

  async function refreshVehicles() {
    if (loading || refreshRequest.current) return;
    const controller = new AbortController();
    refreshRequest.current = controller;
    setLoading(true);
    setError("");
    try {
      await loadVehicles(controller.signal);
    } finally {
      refreshRequest.current = null;
    }
  }

  const total = vehicles.length;
  const active = vehicles.filter(vehicle => vehicle.status === "active").length;
  const inactive = vehicles.filter(vehicle => vehicle.status === "inactive").length;
  const query = search.trim().toLowerCase();
  const matching = query ? vehicles.filter(vehicle => [
    vehicle.name, vehicle.registrationNumber, vehicle.traccarDeviceId, vehicle.make, vehicle.model, vehicle.id,
  ].some(field => String(field ?? "").toLowerCase().includes(query))) : vehicles;
  const limit = personal ? 3 : 5;
  const visible = matching.slice(offset, offset + limit);
  const installed = vehicles.filter(hasInstalledGps).length;
  const value = metric => error ? undefined : metric;
  const coverage = countDistribution({ installed, without: total - installed }, [
    ["installed", "GPS Installed", "var(--analysis-blue)"],
    ["without", "Without GPS", "var(--ui-muted)"],
  ], total);

  return <TenantLayout title={title}>
    <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
      <CustomerPageHeader dashboard title={title} description={description}>
        <div className="customer-dashboard-actions flex flex-wrap items-center gap-2">
          <div className="analysis-freshness" aria-live="polite">
            <Clock3 size={16} aria-hidden="true" />
            <div><span>Last Successful Refresh</span>{lastRefresh
              ? <time dateTime={lastRefresh}>{formatTimestamp(lastRefresh)}</time>
              : <span>Awaiting Data</span>}</div>
          </div>
          <RefreshButton busy={loading} compact={personal} onRefresh={() => void refreshVehicles()} />
        </div>
      </CustomerPageHeader>
      {error && <StateNotice error>{error}</StateNotice>}
      {personal && !loading && !error && vehicles[0] &&
        <MyVehicleSpotlight vehicle={vehicles[0]} iconKey={mapIcons.get(String(vehicles[0].id))} others={total - 1} />}
      <div className={`customer-dashboard-kpis grid gap-3 sm:grid-cols-2 xl:grid-cols-4${personal ? " wc15-metrics" : ""}`}>
        <MetricCard title={personal ? "My Vehicles" : "Total Vehicles"} value={value(total)} busy={loading} icon={Truck}
          artwork={vehicleArt} variant="primary" to="/vehicles" />
        <MetricCard title={personal ? "Active" : "Active Vehicles"} value={value(active)} busy={loading} icon={Activity}
          artwork={vehicleArt} variant="primary" tone="info" />
        <MetricCard title={personal ? "GPS Installed" : "GPS-Equipped Vehicles"} value={value(installed)} busy={loading} icon={Cpu}
          artwork={gpsArt} variant="primary" tone="special" to="/devices" />
        <MetricCard title="GPS Online" value={value(gpsOnlineValue(vehicles))} busy={loading} icon={MapPinned}
          artwork={gpsArt} variant="primary" tone="positive" />
      </div>
      <div className={personal ? "grid items-start gap-4" : "customer-fleet-overview grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"}>
        {!personal && <AnalyticsPanel title="GPS Installation Coverage" icon={Cpu} description="Installation recorded on vehicles in this workspace.">
          {loading ? <StateNotice loading>Loading GPS installation coverage…</StateNotice> :
            <CountDonut distribution={error ? null : coverage} centerLabel="Vehicles" />}
        </AnalyticsPanel>}
        <Panel className="min-w-0 space-y-3" aria-label={personal ? "My Vehicles" : "Fleet Vehicles"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeading>{personal ? "My Vehicles" : "Fleet Vehicles"}</SectionHeading>
            <nav aria-label="Vehicle shortcuts" className="flex flex-wrap gap-2">
              <Link className="control" to="/tracking"><MapPinned size={16} aria-hidden="true"/>Live Tracking</Link>
              <Link className="control" to="/vehicles">View All Vehicles</Link>
              <Link className="control" to="/devices"><Cpu size={16} aria-hidden="true"/>GPS Devices</Link>
              {!personal && <Link className="control" to="/alerts"><Bell size={16} aria-hidden="true"/>Alerts</Link>}
              {operates && <Link className="control" to="/fleet"><Users size={16} aria-hidden="true"/>Fleet Operations</Link>}
              {session?.profile?.role === "tenant_admin" && <Link className="control" to="/billing"><Receipt size={16} aria-hidden="true"/>Billing</Link>}
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full sm:w-64">
              <SearchField label="Search vehicles" value={search} onChange={value => { setSearch(value); setOffset(0); }} />
            </div>
            {!loading && !error && <p className="text-sm text-muted">{formatCount(inactive, "Inactive Vehicle")}</p>}
          </div>
          {loading ? <StateNotice loading>Loading vehicles…</StateNotice> : error
            ? <StateNotice>Unable to display vehicles. Use Refresh to try again.</StateNotice> : (visible.length
            ? personal ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map(vehicle => <CustomerVehicleCard key={vehicle.id} vehicle={vehicle} showVehicleId iconKey={mapIcons.get(String(vehicle.id)) ?? null}>
                  <Link className="control" to={`/vehicles?vehicle=${encodeURIComponent(vehicle.id)}`}>Vehicle Details</Link>
                </CustomerVehicleCard>)}
              </ul> : <ul className="divide-y divide-line">
                {visible.map(vehicle => <li className="flex flex-wrap items-center gap-3 py-3" key={vehicle.id}>
                  <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} className="h-12 w-[4.5rem] shrink-0 rounded-md" />
                  <div className="min-w-0 grow"><p className="break-words font-semibold"><Link className="hover:text-accent hover:underline" to={`/vehicles?vehicle=${encodeURIComponent(vehicle.id)}`}>{vehicle.name || `Vehicle ${vehicle.id}`}</Link></p>
                    <p className="break-words text-sm text-muted">{vehicle.registrationNumber || "Registration unavailable"} · Vehicle ID #{vehicle.id}</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge domain="lifecycle" status={vehicle.status} />
                    <VehicleGpsBadges vehicle={vehicle} />
                  </div>
                </li>)}
              </ul>
            : <StateNotice>{query ? "No vehicles match your search." : personal ? `No vehicles are registered. Contact ${brand?.display_name || "SNA Technologies"} to get started.` :
              "No vehicles are registered for your company."}</StateNotice>)}
          {!loading && !error && total > 0 && <div className="border-t border-line pt-3">
            {matching.length > limit ? <Pagination label="Dashboard Vehicles Pagination"
              pageData={{ offset, limit, total:matching.length }} onOffsetChange={setOffset} /> :
              <p className="text-sm text-muted" aria-live="polite">Showing {matching.length} of {formatCount(total, "vehicle")}</p>}
          </div>}
        </Panel>
      </div>
      {/* Sibling keys must differ: a shared key let a stale capacity panel survive a profile or refresh change. */}
      {/* D-27: plan capacity is a fleet operator's concern; a personal owner manages it from Billing, not the dashboard. */}
      {!personal && !viewer && <VehicleCapacity key={JSON.stringify(["capacity",session?.profile?.tenantId,session?.profile?.id,lastRefresh])} />}
      <DailyOperations key={JSON.stringify(["operations",session?.profile?.tenantId,session?.profile?.id,lastRefresh])}
        vehicles={vehicles} vehicleListReady={!loading && !error} personal={personal} />
    </main>
  </TenantLayout>;
}
