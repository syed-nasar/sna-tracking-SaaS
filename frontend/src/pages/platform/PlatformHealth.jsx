import { CircleAlert, CircleCheck, CircleMinus } from "lucide-react";
import { Panel, SectionHeading } from "../../components/EnterpriseUi";
import { RefreshButton, PageHeader, StatusBadge } from "../../components/WorkspaceUi";
import BrandIllustration from "../../components/BrandIllustration";
import { formatUptime } from "../../components/design-system-format";
import { ReadState } from "./PlatformOperationsUi";
import HistoryRetentionPanel from "./HistoryRetentionPanel";
import { date,label,panel,usePlatformRead } from "./platform-operations-data";

const titles={api:"Backend API",postgres:"PostgreSQL",traccar:"Traccar",gps:"GPS Provisioning Worker",
  alerts:"Telemetry, Alerts and Notifications",customerEmail:"Customer Invitation Email",resellerEmail:"Reseller Administrator Email"};
const counts = data => Object.entries(data??{}).map(([key,value])=>`${label(key)}: ${value}`).join(", ") || "No recorded statuses";
// WC-15 (D-09): a failed probe is never shown with the same weight as a healthy one. Disabled services are neutral.
const toneOf = status => status==="healthy" ? "positive" : status==="degraded" ? "caution"
  : status==="disabled"||status==="not_configured" ? "neutral" : "negative";

function Summary({ services }) {
  const attention = services.filter(([,,value])=>!["positive","neutral"].includes(toneOf(value.status)));
  const healthy = services.filter(([,,value])=>value.status==="healthy").length;
  const disabled = services.filter(([,,value])=>toneOf(value.status)==="neutral").length;
  const latest = services.map(([,,value])=>value.checkedAt).filter(Boolean).sort().at(-1);
  const ok = attention.length===0;
  return <section className="wc15-health-summary" data-state={ok?"ok":"attention"} aria-label="Health summary">
    <div className="wc15-health-summary-text">
      <p className="wc15-health-headline">{ok ? <CircleCheck size={22} aria-hidden="true"/> : <CircleAlert size={22} aria-hidden="true"/>}
        {ok ? `All ${services.length - disabled} monitored services are healthy` :
          `${attention.length} ${attention.length===1?"service needs":"services need"} attention`}</p>
      {!ok && <p className="wc15-health-attention">{attention.map(([key,title,value])=><span key={key}>{title}: <b>{label(value.status)}</b></span>)}</p>}
      <dl className="wc15-health-counts">
        <div><dt>Healthy</dt><dd>{healthy}</dd></div>
        <div><dt>Need Attention</dt><dd>{attention.length}</dd></div>
        <div><dt>Disabled</dt><dd>{disabled}</dd></div>
        <div><dt>Last Checked</dt><dd>{latest ? date(latest) : "Not reported"}</dd></div>
      </dl>
    </div>
    <BrandIllustration subject="health" className="wc15-health-art"/>
  </section>;
}

function Detail({ children }) {
  return <details className="wc15-health-details"><summary>Technical Details</summary><div className="space-y-1 text-sm">{children}</div></details>;
}

export default function PlatformHealth() {
  const result=usePlatformRead("/platform/ops/health");
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <PageHeader title="System Health" description="Service probes and platform availability.">
      <RefreshButton compact busy={result.loading} onRefresh={result.refresh}>Refresh Probes</RefreshButton>
    </PageHeader>
    <ReadState result={result}>{data=>{
      const services=Object.entries(titles).map(([key,title])=>[key,title,data[key]??{status:"unavailable"}]);
      return <>
      <Summary services={services}/>
      <div className="wc15-health-grid">
      {services.map(([key,title,value])=>{
        const tone=toneOf(value.status);
        const Icon=tone==="positive"?CircleCheck:tone==="neutral"?CircleMinus:CircleAlert;
        return <section key={key} className={`${panel} wc15-service`} data-tone={tone}>
          <div className="wc15-service-head">
            <h2 className="font-semibold">{title}</h2>
            <StatusBadge tone={tone}>{label(value.status)}</StatusBadge>
          </div>
          <p className="wc15-service-line"><Icon size={15} aria-hidden="true"/>
            <span>Checked {date(value.checkedAt)}{value.durationMs!=null?` · ${value.durationMs} ms`:""}</span></p>
          {key==="api"&&<p className="wc15-service-line"><span>{Number.isFinite(Number(value.uptimeSeconds)) && value.uptimeSeconds !== null ? formatUptime(value.uptimeSeconds) : "Uptime not reported"}</span></p>}
          {value.reachable!==undefined&&<Detail><p>HTTP reachability {value.reachable?"confirmed":"unconfirmed"}.
            Authenticated API readiness {value.authenticated?"confirmed":"unconfirmed"}.</p></Detail>}
          {value.processLocal&&<Detail>
            <p>Process local worker {value.processLocal.running?"running":"unconfirmed"}</p>
            <p>Started {date(value.processLocal.startedAt)}</p><p>Last poll {date(value.processLocal.lastPollAt)}</p>
            <p>Last error {date(value.processLocal.lastErrorAt)}</p><p>Oldest work {date(value.oldest_work_at)}</p>
          </Detail>}
          {value.forwardingConfigured!==undefined&&<Detail>
            <p>Forwarding configuration {value.forwardingConfigured?"present":"disabled"}</p>
            <p>Last observed receipt {date(value.last_receipt)}</p><p>Last successful processing {date(value.last_success)}</p>
            <p>{value.pending} pending, {value.retrying} retrying, {value.failed} failed</p>
            <p>Oldest pending receipt {date(value.oldest_pending)}</p>
            <p>Geofence sync {value.nativeGeofences?counts(value.geofences):"disabled; SNA evaluates positions"}</p>
            <p>In-app notifications recorded {value.notifications_recorded}</p>
            <p>Alert email {value.alertEmailConfigured?counts(value.alert_email):"disabled or unconfigured"}</p>
          </Detail>}
          {Array.isArray(value.counts)&&<Detail><ul>{value.counts.map(row=><li key={row.status}>
            {label(row.status)} {row.total} · oldest update {date(row.oldest)} · latest update {date(row.latest)}</li>)}</ul></Detail>}
        </section>;
      })}
      </div>
      {data.gps?.processLocal && <div className="wc15-health-grid">
        <Panel><SectionHeading>Current Provisioning States</SectionHeading><p className="text-sm">{counts(data.gps.device_counts)}</p></Panel>
        <Panel><SectionHeading>Outstanding Work</SectionHeading>
          <p className="text-sm">{data.gps.outstanding} outstanding attempts · {data.gps.expired_claims} expired claims</p>
          <p className="text-sm">Oldest outstanding work {date(data.gps.oldest_work_at)}</p>
        </Panel>
        <Panel><SectionHeading>Historical Provisioning Attempts</SectionHeading><p className="text-sm">{counts(data.gps.counts)}</p>
          <p className="text-sm">Currently provisioned devices with previously failed attempts {data.gps.recovered_devices}</p>
        </Panel>
      </div>}
    </>;}}</ReadState>
    <HistoryRetentionPanel />
  </main>;
}
