import { Panel, SectionHeading } from "../../components/EnterpriseUi";
import { RefreshButton, PageHeader, StatusBadge } from "../../components/WorkspaceUi";
import { ReadState } from "./PlatformOperationsUi";
import HistoryRetentionPanel from "./HistoryRetentionPanel";
import { date,label,panel,usePlatformRead } from "./platform-operations-data";

const titles={api:"Backend API",postgres:"PostgreSQL",traccar:"Traccar",gps:"GPS Provisioning Worker",
  alerts:"Telemetry, Alerts and Notifications",customerEmail:"Customer Invitation Email",resellerEmail:"Reseller Administrator Email"};
const counts = data => Object.entries(data??{}).map(([key,value])=>`${label(key)}: ${value}`).join(", ") || "No recorded statuses";

export default function PlatformHealth() {
  const result=usePlatformRead("/platform/ops/health");
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <PageHeader title="System Health" description="Review service probes and platform availability."><RefreshButton busy={result.loading} onRefresh={result.refresh}>Refresh Probes</RefreshButton></PageHeader>
    <ReadState result={result}>{data=><div className="grid gap-4 md:grid-cols-2">
      {Object.entries(titles).map(([key,title])=>{
        const value=data[key]??{status:"unavailable"};
        return <section key={key} className={panel}>
          <h2 className="font-semibold">{title}</h2>
          <StatusBadge tone={value.status==="healthy"?"positive":value.status==="degraded"?"caution":"neutral"}>{label(value.status)}</StatusBadge>
          <p className="text-sm text-muted">Checked {date(value.checkedAt)}{value.durationMs!=null?` (${value.durationMs} ms)`:""}</p>
          {key==="api"&&<p>Uptime {value.uptimeSeconds} seconds</p>}
          {value.reachable!==undefined&&<p>HTTP reachability {value.reachable?"confirmed":"unconfirmed"}.
            Authenticated API readiness {value.authenticated?"confirmed":"unconfirmed"}.</p>}
          {value.processLocal&&<div className="space-y-1 text-sm">
            <p>Process local worker {value.processLocal.running?"running":"unconfirmed"}</p>
            <p>Started {date(value.processLocal.startedAt)}</p><p>Last poll {date(value.processLocal.lastPollAt)}</p>
            <p>Last error {date(value.processLocal.lastErrorAt)}</p><p>Oldest work {date(value.oldest_work_at)}</p>

          </div>}
          {value.forwardingConfigured!==undefined&&<div className="space-y-1 text-sm">
            <p>Forwarding configuration {value.forwardingConfigured?"present":"disabled"}</p>
            <p>Last observed receipt {date(value.last_receipt)}</p><p>Last successful processing {date(value.last_success)}</p>
            <p>{value.pending} pending, {value.retrying} retrying, {value.failed} failed</p>
            <p>Oldest pending receipt {date(value.oldest_pending)}</p>
            <p>Geofence sync {value.nativeGeofences?counts(value.geofences):"disabled; SNA evaluates positions"}</p>
            <p>In-app notifications recorded {value.notifications_recorded}</p>
            <p>Alert email {value.alertEmailConfigured?counts(value.alert_email):"disabled or unconfigured"}</p>
          </div>}
          {Array.isArray(value.counts)&&<ul className="text-sm">{value.counts.map(row=><li key={row.status}>
            {label(row.status)} {row.total} · oldest update {date(row.oldest)} · latest update {date(row.latest)}</li>)}</ul>}
        </section>;
      })}
    {data.gps?.processLocal && <>
        <Panel><SectionHeading>Current Provisioning States</SectionHeading><p>{counts(data.gps.device_counts)}</p></Panel>
        <Panel><SectionHeading>Outstanding Work</SectionHeading>
          <p>{data.gps.outstanding} outstanding attempts · {data.gps.expired_claims} expired claims</p>
          <p>Oldest outstanding work {date(data.gps.oldest_work_at)}</p>
        </Panel>
        <Panel><SectionHeading>Historical Provisioning Attempts</SectionHeading><p>{counts(data.gps.counts)}</p>
          <p>Currently provisioned devices with previously failed attempts {data.gps.recovered_devices}</p>
        </Panel>
      </>}
    </div>}</ReadState>
    <HistoryRetentionPanel />
  </main>;
}
