import { useState } from "react";
import { platformApi } from "../../services/api";
import { Button, PanelHeader, RefreshButton, StateNotice, StatusBadge } from "../../components/WorkspaceUi";
import { formatTimestamp } from "../../components/design-system-format";

// GPS-TRACE-01: connections from identifiers the provider could not match to a registered device.
// Platform-only, masked, and loaded on request because each view is audited.
export default function UnknownDeviceConnections() {
  const [state, setState] = useState(null);
  async function load() {
    setState({ loading: true });
    try { const { data } = await platformApi.get("/platform/diagnostics/unknown-devices"); setState({ data }); }
    catch (error) { setState({ error: error.response?.data?.message || "Unrecognized connections are unavailable." }); }
  }
  const data = state?.data;
  return <section className="ds-panel grid min-w-0 gap-3 p-4" aria-label="Unrecognized device connections">
    <PanelHeader title="Unrecognized Device Connections"
      description="Trackers that reached the provider with an identifier that is not registered. Identifiers are masked and each view is audited.">
      {data?.provider.simulated && <StatusBadge tone="caution">Simulated — synthetic data</StatusBadge>}
      {/* WC-15: the first, audited view is an explicit action; once shown, the standard Refresh reloads it. */}
      {data ? <RefreshButton busy={state?.loading} onRefresh={() => void load()} />
        : <Button type="button" disabled={state?.loading} onClick={() => void load()}>Show Connections</Button>}
    </PanelHeader>
    {state?.loading && <StateNotice loading>Loading unrecognized connections</StateNotice>}
    {state?.error && <StateNotice error>{state.error}</StateNotice>}
    {data && !data.provider.available && <StateNotice>{data.provider.label}.</StateNotice>}
    {data?.devices.length === 0 && data.provider.available && <StateNotice>No unrecognized connections.</StateNotice>}
    {data?.devices.length > 0 && <ul className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3" aria-label="Unrecognized identifiers">
      {data.devices.map(row => <li key={`${row.identifier}-${row.protocol}`} className="min-w-0 rounded-lg border border-line p-3">
        <p className="font-semibold">{row.identifier} <span className="font-normal text-muted">· {row.protocol.toUpperCase()}</span></p>
        <p className="text-muted">{row.attempts} attempt{row.attempts === 1 ? "" : "s"} from {row.remoteAddress}</p>
        <p className="text-muted">Last seen {formatTimestamp(row.lastSeen)}</p>
      </li>)}
    </ul>}
  </section>;
}
