import { Building2, Cpu, PackageCheck, ShieldCheck, Users } from "lucide-react";
import { AnalyticsPanel, CountDonut } from "../components/AnalyticsCharts";
import { countDistribution, countPercent } from "../components/analytics-data";
import { MetricCard } from "../components/WorkspaceUi";
import customersArtwork from "../assets/enterprise/customers.webp?no-inline";
import trackerArtwork from "../assets/enterprise/gps-tracker.webp?no-inline";

const customers = "/reseller/customers";
const inventory = "/reseller/inventory";
const colors = name => `var(--analysis-${name})`;
const metrics = [
  ["counts","total","Total Customers",Users,customers,"accent",customersArtwork],
  ["counts","active","Active Customers",ShieldCheck,customers+"?status=active","info",customersArtwork],
  ["inventory","total","Total GPS Devices",Cpu,inventory,"special",trackerArtwork],
  ["inventory","ready_available","Ready and Available GPS Devices",PackageCheck,inventory+"?lifecycle=available&readiness=ready","positive",trackerArtwork],
];
const types = [["business","Business",colors("blue")],["personal","Personal",colors("personal")]];
const states = [["active","Active",colors("success")],["suspended","Suspended",colors("error")],["inactive","Inactive",colors("neutral")]];
const filters = (rows, key) => Object.fromEntries(rows.map(([value])=>[value,`${customers}?${key}=${value}`]));
const stock = [["allocated","Allocated","blue"],["installed","Installed","success"],
  ["available","Available","cyan"],["unverified","Unverified","warning"]];
const number = new Intl.NumberFormat();

function metricValue(value){
  return Number.isSafeInteger(value)&&value>=10_000
    ? <span className="reseller-large-metric">{number.format(value)}</span>
    : value;
}

export default function ResellerDashboard({data}) {
  const {counts, inventory: devices}=data;
  const accountStatuses=countDistribution(counts,states,counts.total);
  const activePercent=countPercent(counts.active,accountStatuses?.total);
  return <div className="grid min-w-0 gap-4">
    <section aria-label="Reseller Overview" className="analysis-primary-grid reseller-kpis">
      {metrics.map(([group,key,title,icon,to,tone,artwork])=><MetricCard key={title} variant="primary" icon={icon}
        title={title} to={to} value={metricValue(data[group]?.[key])} tone={tone} artwork={artwork}/>)}
    </section>
    <div className="reseller-analytics grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      <AnalyticsPanel title="Customer Type" icon={Users} action={{to:customers,label:"Customers"}}>
        <CountDonut distribution={countDistribution(counts,types,counts.total)} links={filters(types,"type")}/>
      </AnalyticsPanel>
      <AnalyticsPanel title="Customer Account Status" icon={Building2}>
        <CountDonut distribution={accountStatuses} links={filters(states,"status")}
          centerValue={activePercent==null?undefined:`${activePercent}%`} centerLabel="Active Accounts"/>
      </AnalyticsPanel>
      <AnalyticsPanel title="GPS Stock Summary" icon={Cpu} action={{to:inventory,label:"Inventory"}}>
        <dl className="reseller-stock grid gap-2.5 text-sm">{stock.map(([key,label,tone])=>{
          const value=devices[key], ratio=countPercent(value,devices.total);
          return <div key={key}>
            <div className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-semibold tabular-nums">{value??"Unavailable"}
              {ratio!==null&&<span className="ms-2 font-normal text-muted">{ratio}%</span>}</dd></div>
            {ratio!==null&&<div className="reseller-stock-track" aria-hidden="true">
              <span style={{inlineSize:`${ratio}%`,background:colors(tone)}}/>
            </div>}
          </div>;
        })}</dl>
        {devices.total===0&&<p className="text-sm text-muted">No GPS devices in reseller stock.</p>}
        <p className="text-sm text-muted">Allocation, lifecycle, and verification counts can overlap.</p>
      </AnalyticsPanel>
    </div>
  </div>;
}
