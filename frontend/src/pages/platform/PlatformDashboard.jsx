import { Activity, ArrowUpRight, BarChart3, Building2, CalendarDays, CircleCheck, ClipboardList, Cpu, History, Layers3, Radio, ShieldAlert, Truck, Unplug, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { AnalyticsPanel, CountColumns, CountDonut, CountStack, CoverageRing } from "../../components/AnalyticsCharts";
import { countDistribution } from "../../components/analytics-data";
import { MetricCard, PageHeader, RefreshButton, StateNotice } from "../../components/WorkspaceUi";
import { kpiLabel } from "../../components/design-system-format";
import ConnectivitySummary from "./connectivity/ConnectivitySummary";
import { useConnectivityGet } from "./connectivity/connectivity-data";
import { BillingReport } from "../billing/BillingOverview";
import { date,usePlatformRead } from "./platform-operations-data";
import customerArt from "../../assets/enterprise/customers.webp?no-inline";
import vehicleArt from "../../assets/enterprise/vehicle.webp?no-inline";
import trackerArt from "../../assets/enterprise/gps-tracker.webp?no-inline";
import resellerArt from "../../assets/enterprise/reseller-building.webp?no-inline";
import networkArt from "../../assets/enterprise/fleet-network.webp?no-inline";

const paths = {
  customers:"/platform/customers", resellers:"/platform/resellers", vehicles:"/platform/vehicles",
  gps:"/platform/devices", provisioning:"/platform/operations",
};
const filters={
  customers:{personal:"type=personal",business:"type=business",active:"status=active",
    suspended:"status=suspended",direct:"ownership=direct",reseller_owned:"ownership=reseller"},
  resellers:{active:"status=active",suspended:"status=suspended"},
  vehicles:{active:"status=active",with_gps:"gps=installed",without_gps:"gps=uninstalled",unverified_history:"gps=unverified"},
  gps:Object.fromEntries(["available","reserved","installed","faulty","retired"].map(value=>[value,"lifecycle="+value])),
  provisioning:Object.fromEntries(["pending","processing","retry","provisioned","failed","conflict","legacy"]
    .map(value=>[value,"status="+value])),
};
const gpsStates = [
  ["available","Available","cyan"],["reserved","Reserved","violet"],["installed","Installed","installed"],
  ["faulty","Faulty","error"],["retired","Retired","neutral"],
];
const customerTypes = [["business","Business","blue"],["personal","Personal","personal"]];
const ownership = [["direct","Direct SNA","direct"],["reseller_owned","Reseller-Owned","warning"]];
const provisioningStates = [
  ["provisioned","Provisioned","success"],["pending","Pending","blue"],["processing","Processing","cyan"],
  ["retry","Retry Scheduled","warning"],["failed","Failed","error"],["conflict","Conflict Requires Review","violet"],
  ["legacy","Unverified Legacy Mapping","neutral"],
];
const primary = [
  // WC-15: original SNA Fleet illustrations replace the photographic KPI artwork.
  ["customers","total",Users,"accent","active","Active",customerArt],
  ["vehicles","total",Truck,"info","active","Active",vehicleArt],
  ["gps","total",Cpu,"special","installed","Installed",trackerArt],
  ["resellers","active",Building2,"positive","total","Total",resellerArt],
];
const number = new Intl.NumberFormat();
const metric = value => Number.isSafeInteger(value) && value>=0 ? number.format(value) : null;
const href = (domain,key) => paths[domain] + (filters[domain]?.[key] ? "?" + filters[domain][key] : "");
const chartLinks = (domain,items) => Object.fromEntries(items.map(([key])=>[key,href(domain,key)]));
const distribution = (source,items,total) => countDistribution(source,
  items.map(([key,name,tone])=>[key,name,`var(--analysis-${tone})`]),total);

function MetricLinks({ domain, values, keys }) {
  const icons = domain === "vehicles" ? { active: Truck, with_gps: Radio, without_gps: Unplug, unverified_history: History } : {};
  return <ul className="analysis-metric-links">
    {keys.map(key=>{
      const Icon = icons[key];
      return <li key={key}><Link to={href(domain,key)}>
      {Icon && <Icon className="analysis-fleet-status" size={15} aria-hidden="true"/>}
      <span>{kpiLabel(domain,key)}</span><b>{metric(values?.[key])??"Unavailable"}</b><ArrowUpRight size={14} aria-hidden="true"/>
    </Link></li>;
    })}
  </ul>;
}

function Analysis({ data, connectivity }) {
  const { customers, gps, vehicles, resellers, provisioning }=data;
  const lifecycle = distribution(gps,gpsStates,gps.total??null);
  const types = distribution(customers,customerTypes,customers.total??null);
  const customerOwnership = distribution(customers,ownership,customers.total??null);
  const provisioningCounts = distribution(provisioning.counts,provisioningStates,gps.total??null);
  const customerRemaining = [customers.total,customers.active,customers.suspended].every(value=>metric(value)!==null)
    ? customers.total-customers.active-customers.suspended : null;
  return <div className="platform-analysis-grid">
    <AnalyticsPanel title="GPS Inventory Lifecycle" description="Device count by inventory state." icon={BarChart3}
      action={{to:paths.gps,label:"Inventory"}} className="analysis-lifecycle">
      <CountColumns distribution={lifecycle} links={chartLinks("gps",gpsStates)}/>
      {!lifecycle && <MetricLinks domain="gps" values={gps} keys={gpsStates.map(([key])=>key)}/>}
    </AnalyticsPanel>
    <AnalyticsPanel title="Customer Composition" description="Customer type and ownership." icon={Users}
      action={{to:paths.customers,label:"Customers"}} className="analysis-customers">
      <div className="analysis-breakdowns analysis-dual-donut">
      <div className="analysis-type">
      <h3>Customer Type</h3>
      <CountDonut distribution={types} links={chartLinks("customers",customerTypes)}/>
      {!types && <MetricLinks domain="customers" values={customers} keys={["business","personal"]}/>}
      </div>
      <div className="analysis-subsection">
        <h3>Customer Ownership</h3>
        <CountDonut distribution={customerOwnership} links={chartLinks("customers",ownership)}/>
        {!customerOwnership && <MetricLinks domain="customers" values={customers} keys={["direct","reseller_owned"]}/>}
      </div>
      </div>
    </AnalyticsPanel>
    <AnalyticsPanel title="Fleet Overview" description="Installation and trusted history." icon={Truck} className="analysis-fleet">
      <CoverageRing value={vehicles.with_gps} total={vehicles.total}/>
      <MetricLinks domain="vehicles" values={vehicles} keys={["active","with_gps","without_gps","unverified_history"]}/>
    </AnalyticsPanel>
    <div className="analysis-secondary-grid">
    <div className="analysis-secondary-column">
    <AnalyticsPanel title="Current Provisioning Distribution" icon={Layers3}
      action={{to:paths.provisioning,label:"Worklist"}} className="analysis-provisioning">
      <CountStack distribution={provisioningCounts}
        links={chartLinks("provisioning",provisioningStates)}/>
      {!provisioningCounts && <MetricLinks domain="provisioning" values={provisioning.counts}
        keys={provisioningStates.map(([key])=>key)}/>}
      <p className="analysis-note">{provisioning.oldest_work_at
        ? `Oldest outstanding request · ${date(provisioning.oldest_work_at)}` : "No outstanding provisioning requests."}</p>
    </AnalyticsPanel>
    </div>
    <div className="analysis-secondary-column">
      <div className="analysis-sim"><ConnectivitySummary {...connectivity} compact /></div>
    </div>
    <div className="analysis-secondary-column">
      <AnalyticsPanel title="Customer Account Status" icon={ShieldAlert} className="analysis-account-status">
        <MetricLinks domain="customers" values={customers} keys={["active","suspended"]}/>
        <dl className="analysis-inline-stat"><dt>Other Account Statuses</dt><dd>{metric(customerRemaining)??"Unavailable"}</dd></dl>
      </AnalyticsPanel>
      <AnalyticsPanel title="Reseller Accounts" icon={Building2} className="analysis-reseller-status">
        <MetricLinks domain="resellers" values={resellers} keys={["total","suspended"]}/>
      </AnalyticsPanel>
    <AnalyticsPanel title="GPS Ownership and Allocation" description="Ownership and allocation can overlap." icon={Layers3}
      className="analysis-stock">
      <MetricLinks domain="gps" values={gps} keys={["platform_stock","reseller_assigned","customer_allocated"]}/>
    </AnalyticsPanel>
    </div>
    <div className="analysis-billing"><BillingReport compact /></div>
    </div>
  </div>;
}

function NeedsAttention({ data, connectivity }) {
  const sim = connectivity?.data;
  const items = [
    ["Failed provisioning requests", data.provisioning?.counts?.failed, href("provisioning","failed")],
    ["Provisioning conflicts to review", data.provisioning?.counts?.conflict, href("provisioning","conflict")],
    ["Faulty GPS devices", data.gps?.faulty, href("gps","faulty")],
    ["SIM cards expired", sim?.expired, "/platform/connectivity"],
    ["SIM cards expiring soon", sim?.expiringSoon, "/platform/connectivity"],
    ["Suspended customers", data.customers?.suspended, href("customers","suspended")],
    ["Suspended resellers", data.resellers?.suspended, href("resellers","suspended")],
  ].filter(([,count])=>Number.isSafeInteger(count)&&count>0);
  return <AnalyticsPanel title="Needs Attention" icon={ShieldAlert} className="wc15-attention">
    {items.length ? <ul className="wc15-attention-list">
      {items.map(([label,count,to])=><li key={label}><Link to={to}><b>{number.format(count)}</b><span>{label}</span><ArrowUpRight size={14} aria-hidden="true"/></Link></li>)}
    </ul> : <p className="wc15-attention-clear"><CircleCheck size={16} aria-hidden="true"/> Nothing needs attention right now.</p>}
  </AnalyticsPanel>;
}

const destinations=[
  [ClipboardList,"Operations Center","/platform/operations"],
  [Activity,"System Health","/platform/health"],
  [ShieldAlert,"Alert Diagnostics","/platform/alerts"],
  [Radio,"Invitation Delivery","/platform/operations?queue=invitations"],
];

export default function PlatformDashboard() {
  const result=usePlatformRead("/platform/ops/summary");
  const connectivity=useConnectivityGet("/summary");
  return <main className="platform-dashboard">
    <div className="platform-dashboard-hero">
    <picture><source media="(min-width: 75rem)" srcSet={networkArt}/>
      <img alt="" className="dashboard-network-art"/></picture>
    <PageHeader title="Platform Dashboard" description="Fleet intelligence, device provisioning, and platform operations at a glance.">
      <div className="analysis-header-actions">
        {result.data?.generatedAt && <div className="analysis-freshness">
          <CalendarDays size={16} aria-hidden="true"/>
          <div><span>Summary Generated</span><time dateTime={result.data.generatedAt}>{date(result.data.generatedAt)}</time></div>
        </div>}
        <RefreshButton compact busy={result.loading} onRefresh={result.refresh}>Refresh Summary</RefreshButton>
      </div>
    </PageHeader>
    </div>
    {result.error && <StateNotice error>{result.error}</StateNotice>}
    <div className="analysis-primary-grid wc15-metrics">
      {primary.map(([domain,key,icon,tone,support,suffix,artwork])=>{
        const count=metric(result.data?.[domain]?.[support]);
        return <MetricCard key={domain} variant="primary" icon={icon} tone={tone} artwork={artwork} to={href(domain,key)}
          title={kpiLabel(domain,key)} value={metric(result.data?.[domain]?.[key])} busy={result.loading}
          description={count===null?undefined:`${suffix}: ${count}`}/>;
      })}
    </div>
    {result.data && <NeedsAttention data={result.data} connectivity={connectivity}/>}
    {result.data && <Analysis data={result.data} connectivity={connectivity}/>}
    {!result.data && <div className="analysis-service-grid">
      <ConnectivitySummary {...connectivity} compact />
      <BillingReport compact />
    </div>}
    <AnalyticsPanel title="Platform Operations">
      <nav aria-label="Platform Operations Destinations" className="analysis-destinations">
        {destinations.map(([Icon,label,to])=><Link key={to} to={to}><Icon size={18} aria-hidden="true"/>{label}<ArrowUpRight size={14} aria-hidden="true"/></Link>)}
      </nav>
    </AnalyticsPanel>
  </main>;
}
