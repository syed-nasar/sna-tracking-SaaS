import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { ICON_KEYS, VEHICLE_ICONS, vehicleIconKey, vehicleIconSvg } from "./vehicle-icons";

// VEH-ICON-01: shows the vehicle's map icon, the automatic suggestion, and an authorized override.
function IconPreview({ iconKey }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"
    dangerouslySetInnerHTML={{ __html: vehicleIconSvg(iconKey, 22) }} />;
}

// Customer sessions read the tenant's icon list; Platform and Reseller operators pass `client` and `base`
// (for example the operator vehicle path) and use the single-vehicle endpoint in their own scope.
export default function VehicleIconPicker({ vehicleId, canEdit, client = tenantApi, base = null }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = base ? `${base}/${vehicleId}/map-icon` : `/vehicles/${vehicleId}/map-icon`;
  useEffect(() => {
    const controller = new AbortController();
    const load = base ? client.get(path, { signal: controller.signal }).then(({ data }) => data)
      : client.get("/vehicles/map-icons", { signal: controller.signal })
        .then(({ data }) => data.vehicles?.find(row => String(row.vehicleId) === String(vehicleId)) ?? { unavailable: true });
    load.then(data => { if (!controller.signal.aborted) setState(typeof data?.icon === "string" ? data : { unavailable: true }); })
      .catch(() => { if (!controller.signal.aborted) setState({ unavailable: true }); });
    return () => controller.abort();
  }, [vehicleId, client, base, path]);

  async function choose(event) {
    const icon = event.target.value || null;
    setBusy(true); setError("");
    try {
      const { data } = await client.put(path, icon ? { icon } : {});
      setState(data);
    } catch (failure) { setError(failure.response?.data?.message || "The map icon could not be saved."); } finally { setBusy(false); }
  }

  if (!state || state.unavailable) return null;
  const effective = vehicleIconKey(state.icon);
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3 text-sm" aria-label="Vehicle map icon" role="group">
    <IconPreview iconKey={effective} />
    <div className="min-w-0 grow">
      <p className="font-semibold">Map icon: {VEHICLE_ICONS[effective].label}</p>
      <p className="text-muted">{state.override ? "Chosen for this vehicle." : `Suggested from the make and model${state.suggested ? "" : " (generic)"}.`} Used on maps, playback and lists.</p>
    </div>
    {canEdit && <label className="grid gap-1">Change icon
      <select className="field-control" value={state.override ?? ""} disabled={busy} onChange={event => void choose(event)}>
        <option value="">Automatic ({VEHICLE_ICONS[vehicleIconKey(state.suggested)].label})</option>
        {ICON_KEYS.map(key => <option key={key} value={key}>{VEHICLE_ICONS[key].label}</option>)}
      </select></label>}
    {error && <p role="alert" className="w-full text-negative">{error}</p>}
    {busy && <span className="sr-only" role="status">Saving map icon</span>}
  </div>;
}
