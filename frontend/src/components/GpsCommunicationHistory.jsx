import { useEffect, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatTimestamp } from "./design-system-format";
import { APPLICATION_TIME_LABEL } from "../services/application-time";

// WC-04 / WC-D03: the tracker's retained communication, shown without starting a capture. Raw packets (HEX and
// ASCII) are kept for a limited period, connection and error events for longer; the availability line says exactly
// what the selected period can contain. Only the current installation is visible, identifiers are masked, and the
// first page of each view and every export are recorded under the operator's name.
const PERIODS = [["1h", "Last Hour", 3600000], ["6h", "Last 6 Hours", 6 * 3600000], ["24h", "Last 24 Hours", 86400000],
  ["72h", "Last 72 Hours", 72 * 3600000], ["7d", "Last 7 Days", 7 * 86400000], ["30d", "Last 30 Days", 30 * 86400000]];
const KINDS = [["all", "All Records"], ["packet", "Packets"], ["connection", "Connection Events"], ["error", "Errors"]];
const DIRECTIONS = [["all", "Both Directions"], ["inbound", "From Tracker"], ["outbound", "To Tracker"]];
const VIEWS = { summary: "Summary", hex: "HEX", ascii: "ASCII", decoded: "Decoded" };
const KIND_LABEL = { packet: "Packet", connection: "Connection", error: "Decoding error" };
const DIRECTION_LABEL = { inbound: "Inbound", outbound: "Outbound", none: "Event" };
const valid = data => Array.isArray(data?.records) && data.availability && data.retention;

export default function GpsCommunicationHistory({ client, path }) {
  const [period, setPeriod] = useState("24h");
  const [kind, setKind] = useState("all");
  const [direction, setDirection] = useState("all");
  const [view, setView] = useState("summary");
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [more, setMore] = useState({ busy: false, error: "" });
  const [exporting, setExporting] = useState("");
  // The period is anchored when the filters change, so paging stays inside one stable window.
  const [anchor, setAnchor] = useState(() => Date.now());
  const span = PERIODS.find(([key]) => key === period)[2];
  const filters = new URLSearchParams({ from: new Date(anchor - span).toISOString(), to: new Date(anchor).toISOString(), kind, direction });
  const query = filters.toString();
  useEffect(() => {
    const controller = new AbortController();
    client.get(`${path}/history?${query}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(valid(data) ? { query, data, rows: data.records } : { query, error: "Communication history is unavailable." }); })
      .catch(error => { if (!controller.signal.aborted) setState({ query, error: error.response?.data?.message || "Communication history is unavailable." }); });
    return () => controller.abort();
  }, [client, path, query, revision]);
  const current = state?.query === query ? state : null;
  const change = setter => value => { setter(value); setAnchor(Date.now()); setMore({ busy: false, error: "" }); };
  async function loadOlder() {
    const before = current?.data.nextBefore;
    if (!before) return;
    setMore({ busy: true, error: "" });
    try {
      const { data } = await client.get(`${path}/history?${query}&before=${encodeURIComponent(before)}`);
      if (!valid(data)) throw new Error("invalid");
      setState(value => value?.query === query ? { ...value, data: { ...value.data, nextBefore: data.nextBefore }, rows: [...value.rows, ...data.records] } : value);
      setMore({ busy: false, error: "" });
    } catch (error) { setMore({ busy: false, error: error.response?.data?.message || "Older records could not be loaded." }); }
  }
  async function download(format) {
    setExporting(format);
    try {
      const { data } = await client.get(`${path}/history/export?${query}&format=${format}`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url; link.download = `gps-communication-history.${format}`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setMore({ busy: false, error: "The export could not be downloaded." }); } finally { setExporting(""); }
  }
  const data = current?.data;
  const rows = current?.rows ?? [];
  const availability = data?.availability;
  return <section className="grid min-w-0 gap-3" aria-label="Communication history">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="text-base font-semibold">Communication History</h3>
      {data?.simulated && <StatusBadge tone="caution">Synthetic history</StatusBadge>}
      <span className="grow" />
      <Button onClick={() => { setAnchor(Date.now()); setRevision(value => value + 1); }}>Refresh</Button>
    </div>
    <p className="text-sm text-muted">Retained communication of the installed tracker, newest first, shown without starting a capture. Times are {APPLICATION_TIME_LABEL}.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Period
        <select className="control" value={period} onChange={event => change(setPeriod)(event.target.value)}>
          {PERIODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Records
        <select className="control" value={kind} onChange={event => change(setKind)(event.target.value)}>
          {KINDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Direction
        <select className="control" value={direction} onChange={event => change(setDirection)(event.target.value)}>
          {DIRECTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <div role="radiogroup" aria-label="History view" className="flex flex-wrap gap-1">
        {Object.entries(VIEWS).map(([key, label]) => <Button key={key} role="radio" aria-checked={view === key}
          variant={view === key ? "primary" : "secondary"} onClick={() => setView(key)}>{label}</Button>)}
      </div>
      <span className="grow" />
      <Button disabled={!rows.length || Boolean(exporting)} onClick={() => void download("csv")}>Export CSV</Button>
      <Button disabled={!rows.length || Boolean(exporting)} onClick={() => void download("json")}>Export JSON</Button>
    </div>
    {availability && <ul className="flex flex-wrap gap-2 text-xs" aria-label="History availability">
      <li><StatusBadge tone={availability.rawPackets.partial ? "caution" : "positive"}>
        Raw packets: last {data.retention.rawPacketHours} hours{availability.rawPackets.retainedFrom ? ` (since ${formatTimestamp(availability.rawPackets.retainedFrom)})` : ""}</StatusBadge></li>
      <li><StatusBadge tone={availability.events.partial ? "caution" : "positive"}>
        Connection and error events: last {data.retention.eventDays} days{availability.events.retainedFrom ? ` (since ${formatTimestamp(availability.events.retainedFrom)})` : ""}</StatusBadge></li>
      <li><StatusBadge tone="neutral">Automatic deletion: {data.retention.enforcement === "enabled" ? "on" : "off"}</StatusBadge></li>
    </ul>}
    {availability?.rawPackets.partial && <p className="text-sm text-muted" role="note">Part of this period is older than the raw packet window, so those records show events only, without payloads.</p>}
    {!current && <StateNotice loading>Loading communication history</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {data && !availability.installed && <StateNotice>No tracker is installed, so there is no communication history.</StateNotice>}
    {data && availability.installed && !availability.supported && <StateNotice>The configured diagnostic provider does not keep communication history.</StateNotice>}
    {data && availability.installed && availability.supported && rows.length === 0 && <p className="text-sm">No records match these filters in this period.</p>}
    {rows.length > 0 && <ol className="grid max-h-[32rem] min-w-0 gap-2 overflow-auto" aria-label="Communication records">
      {rows.map(row => <li key={row.id} className="min-w-0 rounded-lg border border-line p-2 text-sm" data-kind={row.kind} data-direction={row.direction} data-retention={row.retention}>
        <div className="flex flex-wrap items-center gap-2">
          <time className="text-xs text-muted" dateTime={row.occurredAt}>{formatTimestamp(row.occurredAt, { seconds: true })}</time>
          <StatusBadge tone={row.kind === "error" ? "negative" : row.kind === "connection" ? "caution" : row.direction === "inbound" ? "info" : "neutral"}>
            {row.kind === "packet" ? DIRECTION_LABEL[row.direction] : KIND_LABEL[row.kind]}</StatusBadge>
          <span className="min-w-0 break-words">{row.summary}</span>
        </div>
        {row.error && <p className="mt-1 text-negative">{row.error}</p>}
        {view !== "summary" && <pre className="mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded bg-hover p-2 font-mono text-xs">
          {view === "hex" ? row.payloadHex ?? row.payloadNotice ?? "No payload (event)" : view === "ascii" ? row.payloadAscii ?? row.payloadNotice ?? "No payload (event)"
            : row.decoded ? JSON.stringify(row.decoded, null, 2) : "Not decoded"}</pre>}
      </li>)}
    </ol>}
    {more.error && <p role="alert" className="text-sm text-negative">{more.error}</p>}
    {data?.nextBefore && <Button disabled={more.busy} onClick={() => void loadOlder()}>{more.busy ? "Loading…" : "Load Older Records"}</Button>}
  </section>;
}
