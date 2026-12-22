import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import api from "../services/api";
import { EnterpriseTileLayer, MapLayerButtons } from "../components/EnterpriseMap";
import { Button, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";
import { shareFreshness } from "../components/vehicle-safety-format";

// PO Decision 5 — public, account-less view of one shared vehicle location.
// The token lives in the URL fragment so it never appears in server logs or Referer headers.
// Only the unauthenticated client is used: no tenant, platform or reseller credential is ever sent.
const REFRESH_MS = 30000;

function Recenter({ position }) {
  const map = useMap();
  useEffect(() => { map.setView([position.latitude, position.longitude], Math.max(map.getZoom(), 15)); }, [map, position.latitude, position.longitude]);
  return null;
}

export default function PublicSharePage() {
  const token = useMemo(() => window.location.hash.slice(1), []);
  const [access, setAccess] = useState(null);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState(() => token ? { status: "loading" } : { status: "invalid" });
  const [pinError, setPinError] = useState("");
  const [busy, setBusy] = useState(false);
  const [layer, setLayer] = useState("street");
  const statusRef = useRef(state.status);
  useEffect(() => { statusRef.current = state.status; }, [state.status]);

  useEffect(() => {
    if (!token) return undefined;
    let current = true;
    api.post("/public/location-shares/view", { token, ...(access && { access }) })
      .then(({ data }) => { if (current) setState({ status: "ready", data }); })
      .catch(failure => {
        if (!current) return;
        const status = failure.response?.status;
        if (status === 401 && failure.response?.data?.pinRequired) { setAccess(null); setState({ status: "pin" }); }
        else if (status === 410) setState({ status: "ended" });
        else if (status === 404 || status === 400) setState({ status: "invalid" });
        else setState(previous => previous.status === "ready" ? { ...previous, stale: true } : { status: "error", message: failure.response?.data?.message });
      });
    return () => { current = false; };
  }, [token, access, tick]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && ["ready", "error"].includes(statusRef.current)) setTick(value => value + 1);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  async function unlock(event) {
    event.preventDefault();
    setBusy(true); setPinError("");
    try {
      const { data } = await api.post("/public/location-shares/unlock", { token, pin: String(new FormData(event.currentTarget).get("pin")) });
      setAccess(data.access);
    } catch (failure) {
      const status = failure.response?.status;
      if (status === 410) setState({ status: "ended" });
      else setPinError(failure.response?.data?.message || "The PIN could not be checked.");
    } finally { setBusy(false); }
  }

  const data = state.data;
  const fresh = shareFreshness(data);
  const icon = useMemo(() => L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14],
    html: `<span aria-hidden="true" style="display:grid;place-items:center;width:28px;height:28px;border-radius:9999px;border:2px solid #fff;background:var(--ui-accent,#2563eb);color:#fff;font-size:13px;box-shadow:0 1px 4px rgb(0 0 0/.4);transform:rotate(${data?.position?.course ?? 0}deg)">${data?.position?.course != null ? "▲" : "●"}</span>` }), [data?.position?.course]);

  return <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-canvas text-ink">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-3">
      <div className="min-w-0"><h1 className="break-words text-lg font-semibold">{data?.label ?? "Shared Location"}</h1>
        {data && <p className="text-sm text-muted">Link expires {formatTimestamp(data.expiresAt)}</p>}</div>
      {data && <div className="flex flex-wrap items-center gap-2"><StatusBadge tone={fresh.tone}>{fresh.label}</StatusBadge>
        {state.stale && <StatusBadge tone="caution">Connection interrupted</StatusBadge>}</div>}
    </header>
    <section className="grid min-h-0 place-items-stretch">
      {state.status === "loading" && <StateNotice loading>Loading shared location</StateNotice>}
      {state.status === "invalid" && <StateNotice>This location link is not valid. Check that you copied the complete link.</StateNotice>}
      {state.status === "ended" && <StateNotice>This location link has expired or was revoked by the vehicle owner.</StateNotice>}
      {state.status === "error" && <div className="p-4"><StateNotice error onRetry={() => setTick(value => value + 1)}>{state.message || "The shared location is temporarily unavailable."}</StateNotice></div>}
      {state.status === "pin" && <form onSubmit={unlock} className="m-auto grid w-full max-w-sm gap-3 p-4" aria-label="Enter PIN">
        <p>This location is protected. Enter the PIN you received with the link.</p>
        <label>PIN<input className="field-control" name="pin" inputMode="numeric" pattern="\d{4,8}" maxLength={8} required autoComplete="off" autoFocus /></label>
        {pinError && <p role="alert" className="text-negative">{pinError}</p>}
        <Button type="submit" variant="primary" disabled={busy}>View Location</Button>
      </form>}
      {state.status === "ready" && (data.position ? <div className="relative grid min-h-[60dvh]">
        <MapContainer center={[data.position.latitude, data.position.longitude]} zoom={15} className="h-full min-h-[60dvh] w-full" aria-label="Shared vehicle location map">
          <EnterpriseTileLayer layer={layer} />
          <Marker position={[data.position.latitude, data.position.longitude]} icon={icon} keyboard={false} />
          <Recenter position={data.position} />
        </MapContainer>
        <MapLayerButtons className="map-floating-layers" layer={layer} onChange={setLayer} />
        <dl className="absolute bottom-3 left-3 z-[500] grid gap-1 rounded-lg border border-line bg-elevated p-3 text-sm shadow-overlay">
          <div><dt className="inline text-muted">Position time: </dt><dd className="inline">{formatTimestamp(data.position.fixTime)}</dd></div>
          {data.position.speedKmh != null && <div><dt className="inline text-muted">Speed: </dt><dd className="inline">{data.position.speedKmh} km/h</dd></div>}
        </dl>
      </div> : <StateNotice>The vehicle's location is not available right now. This page refreshes automatically.</StateNotice>)}
    </section>
  </main>;
}
