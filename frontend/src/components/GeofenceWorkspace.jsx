import { useEffect, useMemo, useRef, useState } from "react";
import { divIcon } from "leaflet";
import { Circle, Marker, Polygon, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { Check, ChevronDown, CircleDot, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import EnterpriseMap from "./EnterpriseMap";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { Pagination } from "./EnterpriseUi";
import { formatCount } from "./design-system-format";
import { geometryProblem, isCoordinate } from "../pages/geofence-geometry";
import { tenantApi } from "../services/api";
import { useConfirm } from "./use-confirm";
import "./geofence-workspace.css";

const DEFAULT_CENTER = [24.8607, 67.0011];
const PAGE_SIZE = 25;
const EMPTY_FENCES = [];
const blankFence = () => ({
  name: "", description: "", enabled: true, vehicles: [],
  geometry: { type: "circle", center: [...DEFAULT_CENTER], radius: 200 },
});
const fieldClass = "field-control";
const centerIcon = divIcon({ className: "geofence-vertex", html: '<span class="geofence-center-handle"></span>',
  iconSize: [20, 20], iconAnchor: [10, 10] });
const vertexIcon = divIcon({ className: "geofence-vertex", html: '<span class="geofence-vertex-handle"></span>',
  iconSize: [18, 18], iconAnchor: [9, 9] });

function pointBounds(fence) {
  const geometry = fence?.geometry;
  if (geometry?.type === "circle" && isCoordinate(geometry.center) &&
    Number.isFinite(geometry.radius) && geometry.radius > 0) {
    const [lat, lon] = geometry.center;
    const latDelta = geometry.radius / 111320;
    const lonDelta = geometry.radius / (111320 * Math.max(.01, Math.cos(lat * Math.PI / 180)));
    return [
      [Math.max(-90, lat - latDelta), Math.max(-180, lon - lonDelta)],
      [Math.min(90, lat + latDelta), Math.min(180, lon + lonDelta)],
    ];
  }
  return geometry?.type === "polygon" && geometry.vertices?.every(isCoordinate) ? geometry.vertices : [];
}

function MapClicks({ geometry, completed, onChange }) {
  useMapEvents({
    click(event) {
      const point = [event.latlng.lat, event.latlng.lng];
      if (geometry.type === "circle") onChange({ ...geometry, center: point }, false);
      else if (!completed && geometry.vertices.length < 100) {
        onChange({ ...geometry, vertices: [...geometry.vertices, point] }, true);
      }
    },
  });
  return null;
}

function MapCenterReporter({ onCenter }) {
  const map = useMap();
  useEffect(() => {
    const update = () => {
      const point = map.getCenter();
      onCenter([point.lat, point.lng]);
    };
    map.on("moveend", update);
    update();
    return () => map.off("moveend", update);
  }, [map, onCenter]);
  return null;
}

function GeometryMap({ geometry, completed, onChange, onUndo, canUndo, enabled }) {
  const mapCenter = useRef(DEFAULT_CENTER);
  const point = geometry.type === "circle" ? geometry.center : geometry.vertices[0];
  const center = isCoordinate(point) ? point : DEFAULT_CENTER;
  const fitPoints = pointBounds({ geometry });
  const validCircle = geometry.type === "circle" && isCoordinate(geometry.center) &&
    Number.isFinite(geometry.radius) && geometry.radius > 0;
  const validPolygon = geometry.type === "polygon" && geometry.vertices.length >= 3 &&
    geometry.vertices.every(isCoordinate);

  function updateVertex(index, nextPoint, recordUndo = false) {
    onChange({ ...geometry, vertices: geometry.vertices.map((current, position) =>
      position === index ? nextPoint : current) }, recordUndo);
  }

  return <div className="geofence-editor-map">
    <EnterpriseMap label="Geofence editor map" center={center} zoom={14} initialBounds={fitPoints}
      fitPoints={fitPoints} fitKey={geometry.type} heightClass="h-[24rem]">
      <MapClicks geometry={geometry} completed={completed} onChange={onChange} />
      <MapCenterReporter onCenter={value => { mapCenter.current = value; }} />
      {validCircle && <Circle center={geometry.center} radius={geometry.radius}
        pathOptions={{ color: "#2563eb", weight: 3, fillOpacity: .16 }}>
        <Tooltip sticky>Circle boundary · {geometry.radius.toLocaleString()} m</Tooltip>
      </Circle>}
      {validCircle && <Marker position={geometry.center} icon={centerIcon} draggable keyboard
        alt="Drag to adjust geofence center" eventHandlers={{ dragend: event => {
          const value = event.target.getLatLng();
          onChange({ ...geometry, center: [value.lat, value.lng] }, false);
        } }}>
        <Tooltip>Geofence center</Tooltip>
      </Marker>}
      {validPolygon && (completed
        ? <Polygon positions={geometry.vertices}
          pathOptions={{ color: "#2563eb", weight: 3, fillOpacity: .16 }}>
          <Tooltip sticky>Polygon boundary · {formatCount(geometry.vertices.length, "vertex", "vertices")}</Tooltip>
        </Polygon>
        : <Polyline positions={geometry.vertices}
          pathOptions={{ color: "#2563eb", weight: 3, dashArray: "6 5" }}>
          <Tooltip sticky>Polygon preview · {geometry.vertices.length} vertices</Tooltip>
        </Polyline>)}
      {geometry.type === "polygon" && geometry.vertices.map((vertex, index) => isCoordinate(vertex) &&
        <Marker key={`vertex-${index}`} position={vertex} icon={vertexIcon} draggable keyboard
          alt={`Drag to adjust polygon vertex ${index + 1}`}
          eventHandlers={{ dragend: event => {
            const value = event.target.getLatLng();
            updateVertex(index, [value.lat, value.lng], true);
          } }}>
          <Tooltip>Vertex {index + 1} · drag to adjust</Tooltip>
        </Marker>)}
    </EnterpriseMap>
    <div className="geofence-drawing-tools" aria-label="Polygon drawing controls">
      {geometry.type === "polygon" && <>
        <span className="geofence-drawing-state" role="status">
          {completed ? "Polygon complete — vertices remain editable." : "Drawing polygon — select map points or enter coordinates."}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={completed || geometry.vertices.length >= 100}
            onClick={() => onChange({ ...geometry, vertices: [...geometry.vertices, [...mapCenter.current]] }, true)}>
            <Plus size={15} aria-hidden="true" />Add Vertex at Map Center
          </Button>
          <Button type="button" disabled={!canUndo} onClick={onUndo}>
            <RotateCcw size={15} aria-hidden="true" />Undo
          </Button>
          {completed ? <Button type="button" onClick={() => onChange({ ...geometry, drawing: true }, false)}>
            <Pencil size={15} aria-hidden="true" />Continue Editing
          </Button> : <Button type="button" disabled={Boolean(geometryProblem(geometry))}
            onClick={() => onChange({ ...geometry, drawing: false }, false)}>
            <Check size={15} aria-hidden="true" />Finish Polygon
          </Button>}
          <Button type="button" variant="secondary" disabled={!geometry.vertices.length}
            onClick={() => onChange({ ...geometry, vertices: [], drawing: true }, true)}>
            Clear and Restart
          </Button>
        </div>
      </>}
      <p className="text-sm text-muted">
        {geometry.type === "circle"
          ? "Click the map or drag the center handle to reposition the circle. Adjust its radius in metres."
          : "Map clicks add recorded vertices only while drawing. Drag handles or edit the coordinate fields to adjust them."}
      </p>
      {!enabled && <p className="text-sm text-caution">This geofence is disabled and will not trigger alerts.</p>}
    </div>
  </div>;
}

function GeometryFields({ geometry, onChange }) {
  if (geometry.type === "circle") return <fieldset className="geofence-coordinate-fields">
    <legend>Circle geometry</legend>
    {["Latitude", "Longitude"].map((label, index) => <label key={label} className="ds-field">
      {label}<input className={fieldClass} type="number" step="any" value={Number.isFinite(geometry.center[index]) ? geometry.center[index] : ""}
        onChange={event => onChange({ ...geometry, center: geometry.center.map((value, position) =>
          position === index ? event.target.valueAsNumber : value) }, false)} />
    </label>)}
    <label className="ds-field">Radius (metres)
      <input className={fieldClass} type="number" min="10" max="100000" step="1" value={Number.isFinite(geometry.radius) ? geometry.radius : ""}
        onChange={event => onChange({ ...geometry, radius: event.target.valueAsNumber }, false)} />
    </label>
  </fieldset>;

  return <fieldset className="geofence-coordinate-fields">
    <legend>Polygon vertices ({geometry.vertices.length}/100)</legend>
    {!geometry.vertices.length && <p className="text-sm text-muted">Add at least three distinct points to begin the boundary.</p>}
    <ol className="geofence-vertex-list">
      {geometry.vertices.map((vertex, index) => <li key={`point-${index}`}>
        <span className="geofence-vertex-number">{index + 1}</span>
        {["Latitude", "Longitude"].map((label, coordinate) => <label key={label} className="grid min-w-0 gap-1 text-xs text-muted">
          {label}<input aria-label={`Vertex ${index + 1} ${label}`} className={fieldClass} type="number" step="any"
            value={Number.isFinite(vertex[coordinate]) ? vertex[coordinate] : ""}
            onChange={event => onChange({ ...geometry, vertices: geometry.vertices.map((point, position) =>
              position === index ? point.map((value, axis) => axis === coordinate ? event.target.valueAsNumber : value) : point) }, false)} />
        </label>)}
        <Button type="button" variant="secondary" aria-label={`Remove vertex ${index + 1}`}
          onClick={() => onChange({ ...geometry, vertices: geometry.vertices.filter((_, position) => position !== index) }, true)}>
          <Trash2 size={15} aria-hidden="true" />Remove
        </Button>
      </li>)}
    </ol>
  </fieldset>;
}

function GeofenceEditor({ initial, data, onCancel, onSave }) {
  const [draft, setDraft] = useState(() => ({ ...initial, vehicles: initial.vehicles.map(String) }));
  const [completed, setCompleted] = useState(initial.geometry.type === "circle" || Boolean(initial.id));
  const [undoStack, setUndoStack] = useState([]);
  const [ask, confirmation] = useConfirm();
  const problem = geometryProblem(draft.geometry);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const ready = Boolean(draft.name.trim()) && draft.description.length <= 500 && !problem &&
    (draft.geometry.type !== "polygon" || completed);

  function changeGeometry(geometry, recordUndo = false) {
    if (recordUndo) setUndoStack(stack => [...stack.slice(-39), { geometry: draft.geometry, completed }]);
    if (geometry.type === "polygon" && geometry.drawing !== undefined) setCompleted(!geometry.drawing);
    setDraft(value => ({ ...value, geometry: Object.fromEntries(Object.entries(geometry).filter(([key]) => key !== "drawing")) }));
  }

  function undo() {
    const previous = undoStack.at(-1);
    if (!previous) return;
    setUndoStack(stack => stack.slice(0, -1));
    setDraft(value => ({ ...value, geometry: previous.geometry }));
    setCompleted(previous.completed);
  }

  async function changeShape(type) {
    if (type === draft.geometry.type) return;
    const hasSavedGeometry = Boolean(initial.id);
    if (hasSavedGeometry && !(await ask({ title: "Switch Geofence Shape", confirmLabel: "Switch Shape",
      description: "Switching shapes replaces the current draft geometry. Continue?" }))) return;
    const geometry = type === "circle" ? blankFence().geometry : { type: "polygon", vertices: [] };
    setUndoStack([]);
    setCompleted(type === "circle");
    setDraft(value => ({ ...value, geometry }));
  }

  async function cancel() {
    if (dirty && !(await ask({ title: "Discard Changes", confirmLabel: "Discard Changes", destructive: true,
      description: "Discard unsaved geofence changes?" }))) return;
    onCancel();
  }

  return <><form className="geofence-editor ds-panel" aria-label={initial.id ? "Edit geofence" : "Create geofence"}
    onSubmit={event => { event.preventDefault(); if (ready) void onSave(draft); }}>
    <div className="geofence-editor-heading">
      <div><p className="text-xs font-semibold uppercase tracking-wide text-accent">{initial.id ? "Geofence settings" : "New geofence"}</p>
        <h2 className="text-xl font-semibold">{initial.id ? "Edit Geofence" : "Create Geofence"}</h2></div>
      <StatusBadge tone={draft.enabled ? "positive" : "neutral"}>{draft.enabled ? "Enabled" : "Disabled"}</StatusBadge>
    </div>
    <div className="geofence-editor-grid">
      <div className="grid content-start gap-3">
        <label className="ds-field">Name
          <input className={fieldClass} maxLength={100} required value={draft.name}
            onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} />
        </label>
        <label className="ds-field">Description
          <textarea className={fieldClass} rows={3} maxLength={500} value={draft.description}
            onChange={event => setDraft(value => ({ ...value, description: event.target.value }))} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled}
          onChange={event => setDraft(value => ({ ...value, enabled: event.target.checked }))} />Enable geofence alerts</label>
        <label className="ds-field">Shape
          <select className={fieldClass} value={draft.geometry.type} onChange={event => void changeShape(event.target.value)}>
            <option value="circle">Circle</option><option value="polygon">Polygon</option>
          </select>
        </label>
        <label className="ds-field">Assigned vehicles
          <select multiple size={Math.min(7, Math.max(3, data.vehicles.length))}
            className={`${fieldClass} geofence-vehicle-select`} value={draft.vehicles}
            onChange={event => setDraft(value => ({ ...value, vehicles: [...event.target.selectedOptions].map(option => option.value) }))}>
            {data.vehicles.map(vehicle => <option key={vehicle.id} value={String(vehicle.id)}>{vehicle.name}</option>)}
          </select>
        </label>
        <p className="text-sm text-muted">Vehicle assignments are checked against this account's vehicles before saving.</p>
        <GeometryFields geometry={draft.geometry} onChange={changeGeometry} />
        {problem && <p role="alert" className="text-sm text-negative">{problem}</p>}
        {draft.geometry.type === "polygon" && !completed && !problem &&
          <p role="status" className="text-sm text-caution">Finish the polygon before saving.</p>}
      </div>
      <GeometryMap geometry={draft.geometry} completed={completed} onChange={changeGeometry}
        onUndo={undo} canUndo={undoStack.length > 0} enabled={draft.enabled} />
    </div>
    <div className="geofence-editor-actions">
      <Button type="submit" variant="primary" disabled={!ready}>
        <Check size={15} aria-hidden="true" />Save Geofence
      </Button>
      <Button type="button" onClick={() => void cancel()}>Cancel</Button>
      {dirty && <span className="text-sm text-caution" role="status">Unsaved changes</span>}
    </div>
  </form>{confirmation}</>;
}

function FenceMapLayer({ fence, selected }) {
  const geometry = fence.geometry;
  const color = selected ? "#2563eb" : fence.enabled ? "#0f8a66" : "#64748b";
  const pathOptions = { color, fillColor: color, weight: selected ? 4 : 2, fillOpacity: selected ? .2 : .12,
    dashArray: fence.enabled ? undefined : "7 6" };
  if (geometry?.type === "circle" && isCoordinate(geometry.center) && Number.isFinite(geometry.radius) && geometry.radius > 0) {
    return <Circle key={fence.id || "draft-circle"} center={geometry.center} radius={geometry.radius} pathOptions={pathOptions}>
      <Tooltip sticky>{fence.name || "New geofence"} · {fence.enabled ? "Enabled" : "Disabled"}</Tooltip>
    </Circle>;
  }
  if (geometry?.type === "polygon" && geometry.vertices?.length >= 3 && geometry.vertices.every(isCoordinate)) {
    return <Polygon key={fence.id || "draft-polygon"} positions={geometry.vertices} pathOptions={pathOptions}>
      <Tooltip sticky>{fence.name || "New geofence"} · {fence.enabled ? "Enabled" : "Disabled"}</Tooltip>
    </Polygon>;
  }
  return null;
}

function assignmentNames(fence, vehicles) {
  const names = fence.vehicles.map(id => vehicles.find(vehicle => String(vehicle.id) === String(id))?.name).filter(Boolean);
  return names.length ? names.join(", ") : "No assigned vehicles";
}

export default function GeofenceWorkspace({ data, reload, run, canWrite, client = tenantApi, base = "/alerts", initialSelectedId }) {
  const [ask, confirmation] = useConfirm();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  // AUTODEV-03: a requested geofence (from search) starts selected, on its own list page, and visible even if disabled.
  const requestedIndex = initialSelectedId ? (data.fences ?? EMPTY_FENCES).findIndex(fence => String(fence.id) === initialSelectedId) : -1;
  const [showDisabled, setShowDisabled] = useState(false);
  const [offset, setOffset] = useState(() => requestedIndex > 0 ? Math.floor(requestedIndex / PAGE_SIZE) * PAGE_SIZE : 0);
  const [selectedId, setSelectedId] = useState(() => requestedIndex >= 0 ? initialSelectedId : "");
  const [draft, setDraft] = useState(null);
  const fences = data.fences ?? EMPTY_FENCES;
  const filtered = useMemo(() => fences.filter(fence =>
    fence.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!status || String(fence.enabled) === status)), [fences, query, status]);
  const pageOffset = Math.min(offset, Math.max(0, Math.floor((filtered.length - 1) / PAGE_SIZE) * PAGE_SIZE));
  const selected = filtered.find(fence => String(fence.id) === selectedId) ?? filtered[0] ?? null;
  const pageItems = filtered.slice(pageOffset, pageOffset + PAGE_SIZE);
  const mapFences = useMemo(() => filtered.filter(fence =>
    showDisabled || fence.enabled || String(fence.id) === String(selected?.id)), [filtered, showDisabled, selected?.id]);
  const fitPoints = useMemo(() => selected ? pointBounds(selected) : [], [selected]);
  const title = data.nativeGeofences ? "Geofences and their synchronization state." : "SNA evaluates geofences against eligible GPS positions.";

  function editFence(fence) {
    setDraft({
      id: String(fence.id), name: fence.name, description: fence.description ?? "", enabled: fence.enabled,
      vehicles: fence.vehicles.map(String), geometry: JSON.parse(JSON.stringify(fence.geometry)),
    });
  }

  async function saveFence(value) {
    const payload = {
      name: value.name.trim(), description: value.description, enabled: value.enabled,
      vehicles: value.vehicles, geometry: value.geometry,
    };
    let savedId = value.id;
    const success = await run(async () => {
        if (value.id) await client.put(`${base}/geofences/${value.id}`, payload);
        else {
          const { data: created } = await client.post(`${base}/geofences`, payload);
          savedId = String(created.id);
        }
    },value.id ? "Geofence updated." : "Geofence created.",reload);
    if (success) {
        setSelectedId(savedId ?? "");
      setDraft(null);
    }
  }

  async function toggleFence(fence) {
    await run(async () => {
      await client.put(`${base}/geofences/${fence.id}`, {
        name: fence.name, description: fence.description ?? "", enabled: !fence.enabled,
        vehicles: fence.vehicles.map(String), geometry: fence.geometry,
      });
    },fence.enabled?"Geofence disabled.":"Geofence enabled.",reload);
  }

  async function deleteFence(fence) {
    if (!(await ask({ title: "Delete Geofence", confirmLabel: "Delete Geofence", destructive: true, description: `Delete ${fence.name}?` }))) return;
    await run(async () => {
      await client.delete(`${base}/geofences/${fence.id}`);
    },"Geofence deleted.",async()=>{
      if (String(selected?.id) === String(fence.id)) setSelectedId("");
      await reload();
    });
  }

  return <div className="geofence-workspace">
    <section className="geofence-management-panel ds-panel" aria-label="Geofence management">
      <div className="geofence-management-heading">
        <div><h2 className="text-lg font-semibold">Geofence Management</h2><p className="text-sm text-muted">{title}</p></div>
        {canWrite && <Button variant="primary" onClick={() => setDraft(blankFence())}>
          <Plus size={16} aria-hidden="true" />Create Geofence
        </Button>}
      </div>
      <div className="geofence-filter-bar">
        <label className="ds-field flex-1">Search geofences
          <input className={fieldClass} type="search" maxLength={100} value={query} onChange={event => {
            setQuery(event.target.value); setOffset(0);
          }} placeholder="Name" />
        </label>
        <label className="ds-field">Status
          <select className={fieldClass} value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}>
            <option value="">All statuses</option><option value="true">Enabled</option><option value="false">Disabled</option>
          </select>
        </label>
        <span className="geofence-result-count">{formatCount(filtered.length, "matching record")} · {formatCount(fences.length, "loaded record")}</span>
      </div>
      {fences.length >= 500 && <p role="status" className="geofence-limit-notice">
        The API returned its 500-geofence limit. Additional geofences may exist and are not represented here.
      </p>}
      <div className="geofence-management-grid">
        <section className="geofence-list-panel" aria-label="Geofence list">
          {!pageItems.length ? <StateNotice>{query || status ? "No geofences match these filters." : "No geofences have been created yet."}</StateNotice> :
            <ul className="geofence-list">
              {pageItems.map(fence => {
                const isSelected = String(fence.id) === String(selected?.id);
                return <li key={fence.id} className={`geofence-list-item ${isSelected ? "is-selected" : ""}`}>
                  <button type="button" className="geofence-list-select" aria-pressed={isSelected}
                    onClick={() => setSelectedId(String(fence.id))}>
                    <span className="geofence-list-icon"><CircleDot size={17} aria-hidden="true" /></span>
                    <span className="geofence-list-copy">
                      <strong>{fence.name}</strong>
                      <span className="geofence-list-meta">
                        <StatusBadge tone={fence.enabled ? "positive" : "neutral"}>{fence.enabled ? "Enabled" : "Disabled"}</StatusBadge>
                        <span>{fence.geometry.type === "circle" ? `Circle · ${fence.geometry.radius.toLocaleString()} m`
                          : `Polygon · ${formatCount(fence.geometry.vertices.length, "vertex", "vertices")}`}</span>
                      </span>
                      <span className="geofence-list-assignment">{assignmentNames(fence, data.vehicles)}</span>
                    </span>
                    <ChevronDown className="geofence-list-indicator" size={16} aria-hidden="true" />
                  </button>
                  {data.nativeGeofences && <p className={`geofence-sync-status ${fence.sync_status === "failed" ? "is-failed" : ""}`}>
                    {fence.sync_status === "synced" ? "Provider sync complete"
                      : fence.sync_status === "failed" ? "Sync failed · retry scheduled" : "Provider sync pending"}
                  </p>}
                  {canWrite && <div className="geofence-row-actions">
                    <Button type="button" onClick={() => void toggleFence(fence)}>{fence.enabled ? "Disable" : "Enable"}</Button>
                    <Button type="button" onClick={() => editFence(fence)}><Pencil size={14} aria-hidden="true" />Edit</Button>
                    <Button type="button" variant="danger" aria-label={`Delete ${fence.name}`} onClick={() => void deleteFence(fence)}>
                      <Trash2 size={14} aria-hidden="true" />Delete
                    </Button>
                  </div>}
                </li>;
              })}
            </ul>}
          {filtered.length > PAGE_SIZE && <Pagination label="Geofence Results"
            pageData={{ offset: pageOffset, limit: PAGE_SIZE, total: filtered.length }} onOffsetChange={setOffset} />}
        </section>
        <section className="geofence-map-panel" aria-label="Geofence visualization">
          <div className="geofence-map-heading">
            <div><h3 className="font-semibold">Geofence Map</h3><p className="text-sm text-muted">
              {formatCount(mapFences.length, "visible geofence")} · {selected ? `Selected: ${selected.name}` : "No selection"}
            </p></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDisabled}
              onChange={event => setShowDisabled(event.target.checked)} />Show disabled</label>
          </div>
          <div className="geofence-map-wrap">
            <EnterpriseMap label="Geofence visualization map" center={DEFAULT_CENTER} zoom={11}
              initialBounds={fitPoints} fitPoints={fitPoints} fitKey={selected?.id ?? `${query}:${status}`}
              heightClass="h-[28rem]">
              {mapFences.map(fence => <FenceMapLayer key={fence.id} fence={fence}
                selected={String(fence.id) === String(selected?.id)} />)}
            </EnterpriseMap>
            {!mapFences.length && <div className="geofence-map-empty" role="status">
              {fences.length ? "No enabled geofences match the current filters." : "Create a geofence to see its boundary here."}
            </div>}
          </div>
          <div className="geofence-map-legend" aria-label="Geofence map legend">
            <span><i className="is-enabled" />Enabled</span><span><i className="is-disabled" />Disabled</span>
            <span><i className="is-selected" />Selected</span>
          </div>
        </section>
      </div>
    </section>
    {draft && <GeofenceEditor key={draft.id ?? "new"} initial={draft}
      data={data} onCancel={() => setDraft(null)} onSave={saveFence} />}
    {confirmation}
  </div>;
}
