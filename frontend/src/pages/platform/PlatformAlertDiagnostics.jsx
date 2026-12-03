import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader, RefreshButton, StateNotice } from "../../components/WorkspaceUi";
import { Panel, SectionHeading } from "../../components/EnterpriseUi";
import { date, label } from "./platform-operations-data";
import { platformApi } from "../../services/api";

export default function PlatformAlertDiagnostics() {
  const [data,setData]=useState(null);
  const [error,setError]=useState(false);
  const [busy, setBusy] = useState(true);
  const request = useRef(null);
  const refresh = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const result = await platformApi.get("/platform/alerts", { signal: controller.signal, timeout: 12000 });
      if (!controller.signal.aborted) { setData(result.data); setError(false); }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, []);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);
  return <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
    <PageHeader title="Alert Diagnostics" description="Telemetry processing, email delivery and geofence synchronization.">
      <RefreshButton busy={busy} onRefresh={refresh} />
    </PageHeader>
    {error?<StateNotice error onRetry={busy ? undefined : refresh}>Could not load alert diagnostics.</StateNotice>:!data?<StateNotice loading>Loading diagnostics…</StateNotice>:
      <div className="grid gap-3 md:grid-cols-2"><Panel className="space-y-2">
        <SectionHeading>Telemetry Processing</SectionHeading>
        <p>{data.workerEnabled?"Telemetry forwarding enabled":"Telemetry forwarding disabled"}</p>
        <p className="text-sm text-muted">{data.lastWorkerSuccess?`Last worker success ${date(data.lastWorkerSuccess)}`:"No successful worker run recorded."}</p>
        {!data.ingestion.length?<p className="text-muted">No telemetry batches recorded.</p>:<dl className="mt-4 space-y-2">
          {data.ingestion.map(row=><div key={row.status} className="flex flex-wrap gap-2"><dt >{label(row.status)}</dt><dd>{row.count} · {date(row.latest)}{row.retrying>0&&` · ${row.retrying} retrying`}</dd></div>)}
        </dl>}
        </Panel><Panel className="space-y-2"><SectionHeading>Email Delivery</SectionHeading>
        <p>{data.smtpEnabled?"SMTP configured":"SMTP disabled"}</p>
        {data.email.map(row=><p key={row.status}>{label(row.status)} · {row.count}</p>)}
        </Panel><Panel className="space-y-2"><SectionHeading>Geofence Synchronization</SectionHeading>
        <p>{data.nativeGeofences?"Traccar synchronization enabled":"Evaluating forwarded positions in SNA"}</p>
        {data.geofenceSync.map(row=><p key={row.status}>{label(row.status)} · {row.count}</p>)}
      </Panel></div>}
  </main>;
}
