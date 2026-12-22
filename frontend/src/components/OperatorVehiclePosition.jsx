import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker } from "react-leaflet";
import L from "leaflet";
import { EnterpriseTileLayer, MapLayerButtons } from "./EnterpriseMap";
import { PanelHeader, RefreshButton, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatTimestamp } from "./design-system-format";
import VehicleTelemetryFacts from "./VehicleTelemetryFacts";

// PO Decision 4 tracking access: the latest valid position of a customer vehicle, read-only. The server
// records every view under the operator's identity.
const REASONS = {
  no_gps: "No GPS tracker is installed on this vehicle.",
  no_fix: "No valid position has been received since the current tracker was installed.",
  provider_unavailable: "The tracking service is temporarily unavailable.",
};
const LIVE_MS = 5 * 60 * 1000;

export default function OperatorVehiclePosition({ client, base, vehicleId }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [layer, setLayer] = useState("street");
  useEffect(() => {
    const controller = new AbortController();
    client.get(`${base}/${vehicleId}/position`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState({ revision, data, receivedAt: Date.now() }); })
      .catch(error => { if (!controller.signal.aborted) setState({ revision, error: error.response?.data?.message || "The position is unavailable." }); });
    return () => controller.abort();
  }, [base, client, revision, vehicleId]);
  const current = state?.revision === revision ? state : null;
  const position = current?.data?.position;
  const icon = useMemo(() => L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14],
    html: `<span aria-hidden="true" style="display:grid;place-items:center;width:28px;height:28px;border-radius:9999px;border:2px solid #fff;background:var(--ui-accent,#2563eb);color:#fff;font-size:13px;box-shadow:0 1px 4px rgb(0 0 0/.4);transform:rotate(${position?.course ?? 0}deg)">${position?.course != null ? "▲" : "●"}</span>` }), [position?.course]);
  const live = position && current.receivedAt - Date.parse(position.fixTime) <= LIVE_MS;
  return <section className="grid gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Current vehicle location">
    <PanelHeader title="Current Location">
      <RefreshButton busy={!current} onRefresh={() => setRevision(value => value + 1)} />
    </PanelHeader>
    <p className="text-sm text-muted">Viewing a customer's location is recorded under your identity.</p>
    {!current && <StateNotice loading>Loading position</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {current?.data && !position && <StateNotice>{REASONS[current.data.reason] ?? "No position is available."}</StateNotice>}
    {position && <>
      <div className="flex flex-wrap gap-2 text-sm">
        <StatusBadge tone={live ? "positive" : "caution"}>{live ? "Live" : "Last known position"}</StatusBadge>
        <span>Position time: {formatTimestamp(position.fixTime)}</span>
        {position.speedKmh != null && <span>Speed: {position.speedKmh} km/h</span>}
      </div>
      {/* WC-12: whitelisted tracker telemetry; connectivity is inferred only from the position age. */}
      <VehicleTelemetryFacts className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3" omit={["speed"]}
        vehicle={{ installed: true, gpsStatus: live ? "online" : undefined, position }} now={current.receivedAt} />
      <div className="relative isolate z-0 h-72 overflow-hidden rounded-lg border border-line">
        <MapContainer key={`${position.latitude},${position.longitude}`} center={[position.latitude, position.longitude]} zoom={15}
          className="h-full w-full" aria-label="Vehicle location map">
          <EnterpriseTileLayer layer={layer} />
          <Marker position={[position.latitude, position.longitude]} icon={icon} keyboard={false} />
        </MapContainer>
        <MapLayerButtons className="map-floating-layers" layer={layer} onChange={setLayer} />
      </div>
    </>}
  </section>;
}
