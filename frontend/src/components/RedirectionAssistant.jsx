import { useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatTimestamp } from "./design-system-format";
import RedirectionOperations from "./RedirectionOperations";

// Step 43.6 MIG-03: manual redirection plan and stage-by-stage connection evidence for one tracker.
// Nothing here sends anything to a tracker. The server never reports a later stage than it observed.
const STAGES = [["commandAccepted", "Command accepted"], ["deviceAcknowledged", "Device acknowledged"],
  ["serverConnection", "Server connection"], ["validTelemetry", "Valid GPS telemetry"]];
const STATE = { observed: ["Observed", "positive"], not_observed: ["Not observed", "caution"], not_applicable: ["Not applicable", "neutral"], unknown: ["Unknown", "negative"] };
const OUTCOMES = {
  confirmed_by_telemetry: ["Confirmed by telemetry", "positive"], connected_without_valid_fix: ["Connected, no valid fix yet", "caution"],
  awaiting_connection: ["Awaiting connection", "neutral"], unknown: ["Unknown: provider unavailable", "negative"],
  stopped_reporting_to_sna: ["Stopped reporting to SNA", "neutral"], still_reporting_to_sna: ["Still reporting to SNA", "caution"],
};
const isObject = value => Boolean(value && typeof value === "object" && !Array.isArray(value));
const validPlan = data => isObject(data) && isObject(data.destination) && isObject(data.protocol) && isObject(data.device) && isObject(data.remote) && Array.isArray(data.steps) && Array.isArray(data.warnings);
const validEvidence = data => isObject(data) && isObject(data.stages) && STAGES.every(([key]) => isObject(data.stages[key]));
const message = (error, fallback) => error.response?.data?.message || fallback;
const localInput = value => { const date = new Date(value); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16); };

export default function RedirectionAssistant({ client, base, deviceId }) {
  const [destination, setDestination] = useState("sna");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [since, setSince] = useState(() => localInput(Date.now() - 3600000));
  const [plan, setPlan] = useState(null);
  const [planQuery, setPlanQuery] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `${base}/devices/${deviceId}/redirection`;

  async function loadPlan(event) {
    event.preventDefault();
    setBusy(true); setError(""); setEvidence(null);
    try {
      const params = destination === "sna" ? { destination } : { destination, host: host.trim(), port: port.trim() };
      const { data } = await client.get(url, { params });
      if (!validPlan(data)) throw new Error("The redirection plan is unavailable.");
      setPlan(data); setPlanQuery(params);
    } catch (failure) { setPlan(null); setPlanQuery(null); setError(message(failure, failure.message || "The redirection plan is unavailable.")); }
    finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setError("");
    try {
      const at = new Date(since);
      if (!Number.isFinite(+at)) throw new Error("Enter the time of the change.");
      const { data } = await client.get(`${url}/evidence`, { params: { since: at.toISOString(), direction: plan?.direction ?? "inbound" } });
      if (!validEvidence(data)) throw new Error("The connection check failed.");
      setEvidence(data);
    } catch (failure) { setEvidence(null); setError(message(failure, failure.message || "The connection check failed.")); }
    finally { setBusy(false); }
  }

  return <section className="grid min-w-0 gap-3 border-t border-line pt-4" aria-label="Redirection assistance">
    <h3 className="font-semibold">Redirection Assistance</h3>
    <p className="text-sm text-muted">Manual configuration only. SNA sends no command or SMS to the tracker. Physical verification on this model is pending.</p>
    <form className="grid gap-2 md:grid-cols-4" onSubmit={event => void loadPlan(event)}>
      <label className="ds-field">Destination
        <select className="field-control" value={destination} onChange={event => { setDestination(event.target.value); setPlan(null); setPlanQuery(null); setEvidence(null); }}>
          <option value="sna">SNA Fleet (inbound)</option>
          <option value="other">Another provider (outbound)</option>
        </select>
      </label>
      {destination === "other" && <>
        <label className="ds-field">Provider server host
          <input className="field-control" value={host} maxLength={253} required onChange={event => setHost(event.target.value)} />
        </label>
        <label className="ds-field">Provider server port
          <input className="field-control" value={port} inputMode="numeric" pattern="[0-9]{1,5}" required onChange={event => setPort(event.target.value)} />
        </label>
      </>}
      <div className="flex items-end"><Button type="submit" disabled={busy}>Show Redirection Plan</Button></div>
    </form>
    {error && <StateNotice error>{error}</StateNotice>}
    {plan && <div className="grid gap-3 text-sm" aria-label="Redirection plan">
      <dl className="grid gap-2 sm:grid-cols-3">
        <div><dt className="text-muted">Server address</dt><dd className="break-words">{plan.destination.host ?? "Not configured"}</dd></div>
        <div><dt className="text-muted">Port</dt><dd>{plan.destination.port ?? "Not known"}</dd></div>
        <div><dt className="text-muted">Protocol</dt><dd>{plan.protocol.value ? `${plan.protocol.value} (${plan.protocol.source === "verified_profile" ? "verified profile" : "observed by SNA"})` : "Not known"}</dd></div>
        <div><dt className="text-muted">Tracker identifier</dt><dd className="break-words">{plan.device.identifier ?? "None recorded"}</dd></div>
        <div><dt className="text-muted">Method</dt><dd>Manual configuration</dd></div>
        <div><dt className="text-muted">Remote configuration</dt><dd>Unavailable</dd></div>
      </dl>
      <p className="text-muted">{plan.remote.reason}</p>
      <ol className="list-decimal space-y-1 ps-5">{plan.steps.map(step => <li key={step}>{step}</li>)}</ol>
      {plan.warnings.length > 0 && <ul className="space-y-1 text-caution">{plan.warnings.map(text => <li key={text}>{text}</li>)}</ul>}
      {plan.device.providerLinked ? <div className="flex flex-wrap items-end gap-2">
        <label className="ds-field">Time of the change
          <input className="field-control" type="datetime-local" value={since} onChange={event => setSince(event.target.value)} />
        </label>
        <Button disabled={busy} onClick={() => void check()}>Check Connection</Button>
      </div> : <p className="text-muted">The connection can be checked once the tracker is linked to the SNA provider.</p>}
    </div>}
    <RedirectionOperations client={client} base={base} deviceId={deviceId} plan={plan} planQuery={planQuery} />
    {evidence && <div className="grid gap-2 text-sm" aria-label="Redirection evidence">
      <p><StatusBadge tone={OUTCOMES[evidence.outcome]?.[1] ?? "neutral"}>{OUTCOMES[evidence.outcome]?.[0] ?? evidence.outcome}</StatusBadge></p>
      <ul className="grid gap-1 sm:grid-cols-2">{STAGES.map(([key, text]) => {
        const stage = evidence.stages[key];
        return <li key={key} className="flex flex-wrap items-center gap-2">{text}: <StatusBadge tone={STATE[stage.state]?.[1]}>{STATE[stage.state]?.[0] ?? stage.state}</StatusBadge>
          {stage.at && <span className="text-muted">{formatTimestamp(stage.at)}</span>}</li>;
      })}</ul>
      {evidence.note && <p className="text-muted">{evidence.note}</p>}
    </div>}
  </section>;
}
