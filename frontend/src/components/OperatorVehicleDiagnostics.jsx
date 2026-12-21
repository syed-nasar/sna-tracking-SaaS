import { useCallback, useEffect, useRef, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatCount, formatTimestamp } from "./design-system-format";
import GpsCommunicationHistory from "./GpsCommunicationHistory";

// GPS-TRACE-01: bounded, audited diagnostic captures of the installed tracker for Platform and Reseller
// administrators. Only the mock provider exists, so every trace shown here is synthetic and labelled as such.
const VIEWS = { summary: "Summary", hex: "HEX", ascii: "ASCII", decoded: "Decoded" };
const STATUS_TONE = { active: "info", completed: "positive", stopped: "neutral" };
const KIND_LABEL = { packet: "Packet", connection: "Connection", error: "Decoding error" };
const DIRECTION_LABEL = { inbound: "Inbound", outbound: "Outbound", none: "Event" };

function Trace({ client, path, capture, onChanged }) {
  const [rows, setRows] = useState([]);
  const [state, setState] = useState(capture);
  const [error, setError] = useState("");
  const [view, setView] = useState("summary");
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const active = state.status === "active";

  useEffect(() => {
    let timer;
    const controller = new AbortController();
    async function load() {
      try {
        const { data } = await client.get(`${path}/${capture.id}/records?after=${last.current}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.records.length) {
          last.current = data.records.at(-1).seq;
          setRows(current => [...current, ...data.records]);
        }
        setState(data.capture); setError("");
        if (data.capture.status === "active") timer = setTimeout(() => void load(), 5000);
        else if (capture.status === "active") onChanged();
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.response?.data?.message || "The diagnostic trace could not be loaded.");
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [client, path, capture.id, capture.status, onChanged]);

  async function stop() {
    setBusy(true);
    try { const { data } = await client.post(`${path}/${capture.id}/stop`, {}); setState(data); onChanged(); }
    catch (failure) { setError(failure.response?.data?.message || "The capture could not be stopped."); }
    finally { setBusy(false); }
  }
  async function download(format) {
    setBusy(true);
    try {
      const { data } = await client.get(`${path}/${capture.id}/export?format=${format}`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url; link.download = `gps-diagnostics-${capture.id}.${format}`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("The export could not be downloaded."); } finally { setBusy(false); }
  }

  return <section className="grid min-w-0 gap-3 border-t border-line pt-3" aria-label="Diagnostic trace">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-semibold">Trace #{state.id}</h3>
      <StatusBadge tone={STATUS_TONE[state.status]}>{state.status === "active" ? "Capturing" : state.status === "completed" ? "Completed" : "Stopped"}</StatusBadge>
      <span className="text-sm text-muted">{state.recordCount} of {state.maxRecords} records · ends {formatTimestamp(state.finishedAt ?? state.endsAt)}</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label="Trace view" className="flex flex-wrap gap-1">
        {Object.entries(VIEWS).map(([key, label]) => <Button key={key} type="button" role="radio" aria-checked={view === key}
          variant={view === key ? "primary" : "secondary"} onClick={() => setView(key)}>{label}</Button>)}
      </div>
      <span className="grow" />
      {active && <Button type="button" variant="danger" disabled={busy} onClick={() => void stop()}>Stop Capture</Button>}
      <Button type="button" disabled={busy || !rows.length} onClick={() => void download("csv")}>Export CSV</Button>
      <Button type="button" disabled={busy || !rows.length} onClick={() => void download("json")}>Export JSON</Button>
    </div>
    {error && <p role="alert" className="text-negative">{error}</p>}
    {!rows.length && !error && <StateNotice loading={active}>{active ? "Waiting for diagnostic records…" : "This capture has no records."}</StateNotice>}
    {rows.length > 0 && <ol className="grid max-h-[28rem] min-w-0 gap-2 overflow-auto" aria-label="Diagnostic records">
      {rows.map(row => <li key={row.seq} className="min-w-0 rounded-lg border border-line p-2 text-sm" data-kind={row.kind} data-direction={row.direction}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted">#{row.seq}</span>
          <time className="text-xs text-muted" dateTime={row.occurredAt}>{formatTimestamp(row.occurredAt)}</time>
          <StatusBadge tone={row.kind === "error" ? "negative" : row.direction === "inbound" ? "info" : "neutral"}>
            {row.kind === "packet" ? DIRECTION_LABEL[row.direction] : KIND_LABEL[row.kind]}</StatusBadge>
          <span className="min-w-0 break-words">{row.summary}</span>
        </div>
        {row.error && <p className="mt-1 text-negative">{row.error}</p>}
        {view !== "summary" && <pre className="mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded bg-hover p-2 font-mono text-xs">
          {view === "hex" ? row.payloadHex ?? "No payload (event)" : view === "ascii" ? row.payloadAscii ?? "No payload (event)"
            : row.decoded ? JSON.stringify(row.decoded, null, 2) : "Not decoded"}</pre>}
      </li>)}
    </ol>}
  </section>;
}

export default function OperatorVehicleDiagnostics({ client, base, vehicleId }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const path = `${base}/${vehicleId}/diagnostics`;
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    client.get(path, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setState(Array.isArray(data?.captures) && data.provider && data.limits ? { revision, data } : { revision, error: "Diagnostics are unavailable." });
      })
      .catch(error => { if (!controller.signal.aborted) setState({ revision, error: error.response?.data?.message || "Diagnostics are unavailable." }); });
    return () => controller.abort();
  }, [client, path, revision]);
  const data = state?.data;
  const running = data?.captures.some(capture => capture.status === "active");

  async function start(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setFeedback(null);
    try {
      const { data: capture } = await client.post(`${path}/captures`, { durationMinutes: Number(form.get("durationMinutes")),
        maxRecords: Number(form.get("maxRecords")), reason: String(form.get("reason") ?? "").trim() });
      setSelected(capture.id); setFeedback({ tone: "success", text: "Diagnostic capture started." }); refresh();
    } catch (error) {
      setFeedback({ tone: "error", text: error.response?.data?.message || "The capture could not be started." });
    } finally { setBusy(false); }
  }

  const chosen = data?.captures.find(capture => capture.id === selected);
  return <section className="grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="GPS diagnostics">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">GPS Diagnostics</h2>
      {data?.provider.simulated && <StatusBadge tone="caution">Simulated — synthetic data</StatusBadge>}
    </div>
    <p className="text-sm text-muted">Review the tracker's retained communication, or capture it live for a limited time: packets in HEX and ASCII, decoded values, connection events and decoding errors. Every view and capture is attributed to you and audited, identifiers are masked, and captures are deleted after {formatCount(data?.limits.retentionDays ?? 7, "day")}.</p>
    {!state && <StateNotice loading>Loading diagnostics</StateNotice>}
    {state?.error && <StateNotice error>{state.error}</StateNotice>}
    {data && <>
      {!data.provider.available && <StateNotice>{data.provider.label}. Real tracker diagnostics need a provider integration.</StateNotice>}
      <details className="text-sm">
        <summary className="cursor-pointer text-accent">Provider limitations</summary>
        <ul className="mt-1 list-disc ps-5 text-muted">{data.dependencies.map(item => <li key={item}>{item}</li>)}</ul>
      </details>
      <p className="break-words text-sm">{data.device ? <>Tracker: <strong>{data.device.name}</strong> ({data.device.identifier}){data.device.protocol ? ` · protocol ${data.device.protocol.toUpperCase()}` : ""}</> : "No tracker is installed, so no capture can be started."}</p>
      {data.device && data.history?.supported && <GpsCommunicationHistory client={client} path={path} />}
      <h3 className="border-t border-line pt-3 text-base font-semibold">Live Capture</h3>
      {feedback && <p role={feedback.tone === "error" ? "alert" : "status"} className={feedback.tone === "error" ? "text-negative" : "text-positive"}>{feedback.text}</p>}
      {data.device && data.provider.available && !running && <form className="grid gap-2 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:items-end" aria-label="Start diagnostic capture" onSubmit={start}>
        <label className="grid gap-1 text-sm">Duration
          <select className="control" name="durationMinutes" defaultValue="5" disabled={busy}>
            {[1, 5, 15, 30].filter(value => value <= data.limits.maxDurationMinutes).map(value => <option key={value} value={value}>{value} min</option>)}
          </select></label>
        <label className="grid gap-1 text-sm">Record limit
          <select className="control" name="maxRecords" defaultValue="100" disabled={busy}>
            {[50, 100, 250, 500].filter(value => value <= data.limits.maxRecords).map(value => <option key={value} value={value}>{value}</option>)}
          </select></label>
        <label className="grid min-w-0 gap-1 text-sm">Reason
          <input className="control w-full min-w-0" name="reason" required minLength={5} maxLength={500} disabled={busy} placeholder="Why is this capture needed?" /></label>
        <Button type="submit" variant="primary" disabled={busy}>Start Capture</Button>
      </form>}
      {data.captures.length > 0 && <ul className="grid gap-1 text-sm" aria-label="Diagnostic captures">
        {data.captures.map(capture => <li key={capture.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
          <StatusBadge tone={STATUS_TONE[capture.status]}>{capture.status === "active" ? "Capturing" : capture.status === "completed" ? "Completed" : "Stopped"}</StatusBadge>
          <span className="min-w-0 grow break-words">#{capture.id} · {formatTimestamp(capture.startedAt)} · {capture.startedBy} · {capture.reason}</span>
          <Button type="button" variant={selected === capture.id ? "primary" : "secondary"} aria-pressed={selected === capture.id}
            onClick={() => setSelected(capture.id)}>View Trace</Button>
        </li>)}
      </ul>}
      {chosen && <Trace key={chosen.id} client={client} path={`${path}/captures`} capture={chosen} onChanged={refresh} />}
    </>}
  </section>;
}
