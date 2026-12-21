import { useEffect, useId, useRef, useState } from "react";
import { tenantApi } from "../services/api";
import { ICON_KEYS, VEHICLE_ICONS, vehicleIconKey, vehicleIconSvg } from "./vehicle-icons";
import { ILLUSTRATION_KEYWORDS, vehicleIllustrationSvg } from "./vehicle-illustrations";

// VEH-ICON-01 / WC-06: the vehicle type chosen here sets both the side-view illustration (shown where no photo
// was uploaded) and the top-down map icon. It shows the automatic suggestion and allows an authorized override
// through an image-based, searchable, keyboard-operable selector with a live preview.
function Illustration({ iconKey, label = null, className = "" }) {
  return <span className={`vehicle-appearance-art ${className}`}
    dangerouslySetInnerHTML={{ __html: vehicleIllustrationSvg(iconKey, { label }) }} />;
}
function MapIcon({ iconKey, heading = 0, label }) {
  return <span className="vehicle-appearance-marker" role="img" aria-label={label}>
    <span style={{ transform: `rotate(${heading}deg)` }} dangerouslySetInnerHTML={{ __html: vehicleIconSvg(iconKey, 22) }} /></span>;
}

const matches = (key, text) => {
  if (!text) return true;
  const haystack = `${key.replaceAll("_", " ")} ${VEHICLE_ICONS[key].label} ${ILLUSTRATION_KEYWORDS[key] ?? ""}`.toLowerCase();
  return text.toLowerCase().split(/\s+/).filter(Boolean).every(word => haystack.includes(word));
};

// Customer sessions read the tenant's icon list; Platform and Reseller operators pass `client` and `base`
// (for example the operator vehicle path) and use the single-vehicle endpoint in their own scope.
export default function VehicleIconPicker({ vehicleId, canEdit, client = tenantApi, base = null }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState("");
  const grid = useRef(null);
  const toggle = useRef(null);
  const ids = useId();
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


  if (!state || state.unavailable) return null;
  const effective = vehicleIconKey(state.icon);
  const suggested = vehicleIconKey(state.suggested);
  const shown = key => key === "" ? suggested : key;
  const term = query.trim().toLowerCase();
  const automatic = !term || matches(suggested, term) || "automatic".startsWith(term) || "suggested".startsWith(term);
  const options = [...(automatic ? [""] : []), ...ICON_KEYS.filter(key => matches(key, term))];
  const labelOf = key => key === "" ? `Automatic (${VEHICLE_ICONS[suggested].label})` : VEHICLE_ICONS[key].label;

  function begin() {
    setPending(state.override ?? "");
    setQuery("");
    setError("");
    setOpen(true);
    requestAnimationFrame(() => grid.current?.querySelector('[aria-checked="true"]')?.focus());
  }
  function close() {
    setOpen(false);
    requestAnimationFrame(() => toggle.current?.focus());
  }
  async function save() {
    setBusy(true); setError("");
    try {
      const { data } = await client.put(path, pending ? { icon: pending } : {});
      setState(data);
      close();
    } catch (failure) { setError(failure.response?.data?.message || "The vehicle type could not be saved."); } finally { setBusy(false); }
  }
  function keys(event) {
    const buttons = [...(grid.current?.querySelectorAll('[role="radio"]') ?? [])];
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    const columns = getComputedStyle(grid.current).gridTemplateColumns.split(" ").length || 1;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + columns, ArrowUp: index - columns,
      Home: 0, End: buttons.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = buttons[Math.max(0, Math.min(buttons.length - 1, next))];
    target.focus();
    setPending(target.dataset.value);
  }
  const preview = shown(pending);
  const checked = options.includes(pending) ? pending : options[0];

  return <div className="vehicle-appearance" aria-label="Vehicle appearance" role="group">
    <div className="vehicle-appearance-current">
      <Illustration iconKey={effective} label={`Vehicle type illustration: ${VEHICLE_ICONS[effective].label}`} />
      <div className="min-w-0 grow">
        <p className="font-semibold">Vehicle type: {VEHICLE_ICONS[effective].label}</p>
        <p className="text-muted">{state.override ? "Chosen for this vehicle." : `Suggested from the make and model${state.suggested ? "" : " (generic)"}.`} Sets the illustration shown without a photo and the map icon used on maps, playback and lists.</p>
      </div>
      <MapIcon iconKey={effective} label={`Map icon: ${VEHICLE_ICONS[effective].label}`} />
      {canEdit && <button ref={toggle} type="button" className="ds-button" data-variant="secondary" aria-expanded={open}
        aria-controls={`${ids}-panel`} onClick={() => open ? close() : begin()}>Change Vehicle Type</button>}
    </div>
    {open && <div id={`${ids}-panel`} className="vehicle-appearance-panel" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <div className="vehicle-appearance-search">
        <label className="grid gap-1" htmlFor={`${ids}-search`}>Search vehicle types</label>
        <input id={`${ids}-search`} type="search" className="field-control" value={query} placeholder="For example van, pickup or rickshaw"
          aria-describedby={`${ids}-count`} onChange={event => setQuery(event.target.value)} />
        <p id={`${ids}-count`} className="text-muted" role="status">{options.length ? `${options.length} ${options.length === 1 ? "type" : "types"} shown` : "No vehicle types match the search."}</p>
      </div>
      <div className="vehicle-appearance-body">
        <div ref={grid} className="vehicle-appearance-grid" role="radiogroup" aria-label="Vehicle types" onKeyDown={keys}>
          {options.map(key => <button key={key || "automatic"} type="button" role="radio" data-value={key}
            aria-checked={pending === key} tabIndex={checked === key ? 0 : -1}
            className="vehicle-appearance-option" onClick={() => setPending(key)}>
            <Illustration iconKey={shown(key)} />
            <span className="vehicle-appearance-option-label">{labelOf(key)}</span>
            {key !== "" && key === suggested && <span className="vehicle-appearance-tag">Suggested</span>}
          </button>)}
        </div>
        <section className="vehicle-appearance-preview" aria-label="Vehicle type preview" aria-live="polite">
          <Illustration iconKey={preview} label={`Preview: ${labelOf(pending)}`} className="is-large" />
          <p className="font-semibold">{labelOf(pending)}</p>
          <div className="vehicle-appearance-markers">
            <figure><MapIcon iconKey={preview} label="Map icon heading north" /><figcaption>North</figcaption></figure>
            <figure><MapIcon iconKey={preview} heading={90} label="Map icon heading east" /><figcaption>East</figcaption></figure>
            <figure><MapIcon iconKey={preview} heading={225} label="Map icon heading south-west" /><figcaption>South-west</figcaption></figure>
          </div>
          <p className="text-muted">{pending === "" ? "Follows the make and model; changes if they change." : "Kept even if the make or model changes."}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ds-button" data-variant="primary" disabled={busy} onClick={() => void save()}>Save Vehicle Type</button>
            <button type="button" className="ds-button" data-variant="secondary" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </section>
      </div>
    </div>}
    {error && <p role="alert" className="w-full text-negative">{error}</p>}
    {busy && <span className="sr-only" role="status">Saving vehicle type</span>}
  </div>;
}
