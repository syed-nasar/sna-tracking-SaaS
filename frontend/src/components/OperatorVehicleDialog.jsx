import { useId, useState } from "react";
import { Button, Modal, StateNotice } from "./WorkspaceUi";
import { VEHICLE_ICONS } from "./vehicle-icon-catalog";

// VEH-ON-BEHALF-01: a Reseller creates or edits an assigned customer's vehicle under the reseller's identity.
// Field limits match the customer's own vehicle form.
// UVW-13: when adding, the same dialog sets up the tracker in one submission: none yet, a verified tracker
// (allocated to the customer or from the reseller's own verified stock) or a new tracker that is installed
// after provider verification. The map category and the SIM's descriptive details are optional.
const field = "control w-full min-w-0";
const titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);

function OnboardingFields({ options }) {
  const [mode, setMode] = useState("none");
  const [tracker, setTracker] = useState("");
  if (!options) return <StateNotice loading>Loading tracker options</StateNotice>;
  if (options.error) return <StateNotice error>{options.error}</StateNotice>;
  const trackers = options.trackers ?? [];
  const selected = trackers.find(row => row.traccarDeviceId === tracker);
  const modes = [["none", "No tracker yet", "Install one later from the vehicle page."],
    ["existing", "Install a verified tracker", "Allocated to this customer or from your verified stock."],
    ["register", "Register a new tracker", "It is verified with the tracking service and then installed on this vehicle."]];
  return <div className="grid gap-3" data-onboarding="gps">
    <fieldset className="grid gap-2">
      <legend className="text-sm font-semibold">GPS Tracker</legend>
      {modes.map(([value, title, hint]) => <label key={value} className="flex items-start gap-2 text-sm">
        <input type="radio" name="gpsMode" value={value} className="mt-1" checked={mode === value}
          disabled={value === "existing" && !trackers.length} onChange={() => setMode(value)} />
        <span><span className="font-medium">{title}</span><span className="block text-xs text-muted">{hint}</span></span>
      </label>)}
    </fieldset>
    {mode === "existing" && <label className="grid gap-1 text-sm">Verified tracker
      <select name="traccarDeviceId" className={field} required value={tracker} onChange={event => setTracker(event.target.value)}>
        <option value="" disabled>Choose a tracker</option>
        {trackers.map(row => <option key={row.traccarDeviceId} value={row.traccarDeviceId}>
          {row.name} — {row.identifier}{row.source === "reseller_stock" ? " (your stock)" : ""}{row.hasSim ? " · SIM fitted" : ""}</option>)}
      </select></label>}
    {mode === "register" && <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Tracker IMEI or identifier
        <input name="uniqueId" className={field} required maxLength={100} pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{0,99}" /></label>
      <label className="grid gap-1 text-sm">Tracker name
        <input name="gpsName" className={field} required maxLength={150} /></label>
      <label className="grid gap-1 text-sm">Manufacturer
        <input name="manufacturer" className={field} maxLength={100} /></label>
      <label className="grid gap-1 text-sm">Tracker model
        <input name="gpsModel" className={field} maxLength={100} /></label>
    </div>}
    {mode === "existing" && selected?.hasSim && <div className="grid gap-3 sm:grid-cols-2" data-onboarding="sim">
      <label className="grid gap-1 text-sm">SIM label (optional)
        <input name="simLabel" className={field} maxLength={150} /></label>
      <label className="grid gap-1 text-sm">SIM notes (optional)
        <input name="simNotes" className={field} maxLength={1000} /></label>
    </div>}
    {options.iconCatalog?.length > 0 && <label className="grid gap-1 text-sm">Vehicle category (optional)
      <select name="iconCategory" className={field} defaultValue="">
        <option value="">Suggest from make and model</option>
        {options.iconCatalog.map(icon => <option key={icon} value={icon}>{VEHICLE_ICONS[icon]?.label ?? titleCase(icon)}</option>)}
      </select></label>}
    <p className="text-xs text-muted">Installing a tracker does not start billing. Start tracking service from the customer's subscriptions.</p>
  </div>;
}

// Builds the onboarding request from the dialog's form values.
function onboardingRequest(values) {
  const vehicle = { name: values.name.trim(), registrationNumber: values.registrationNumber.trim() || null,
    make: values.make.trim() || null, model: values.model.trim() || null };
  const mode = values.gpsMode ?? "none";
  const gps = mode === "existing" ? { mode, traccarDeviceId: values.traccarDeviceId }
    : mode === "register" ? { mode, uniqueId: values.uniqueId.trim(), name: values.gpsName.trim(),
      manufacturer: values.manufacturer?.trim() || null, model: values.gpsModel?.trim() || null } : { mode: "none" };
  const label = values.simLabel?.trim(), notes = values.simNotes?.trim();
  return { vehicle, gps, ...(values.iconCategory ? { mapIcon: { category: values.iconCategory } } : {}),
    ...(mode === "existing" && (label || notes) ? { sim: { ...(label ? { customerLabel: label } : {}), ...(notes ? { customerNotes: notes } : {}) } } : {}) };
}

export default function OperatorVehicleDialog({ vehicle, customerName, busy, error, onSubmit, onClose, onboarding }) {
  const labelId = useId();
  return <Modal labelId={labelId} busy={busy} onClose={onClose}>
    <form className="grid gap-4 p-5" aria-label={vehicle ? "Edit customer vehicle" : "Add customer vehicle"} onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      if (!vehicle && onboarding !== undefined) return onSubmit(onboardingRequest(values));
      const details = { name: values.name.trim(), registrationNumber: values.registrationNumber.trim() || null,
        make: values.make.trim() || null, model: values.model.trim() || null };
      onSubmit(vehicle ? { ...details, status: values.status } : details);
    }}>
      <div>
        <h2 id={labelId} className="text-lg font-semibold">{vehicle ? "Edit Vehicle" : "Add Vehicle"}</h2>
        <p className="text-sm text-muted break-words">{vehicle
          ? "Changes are recorded under your name and visible to SNA."
          : `The vehicle is added to ${customerName} under your name.`}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Vehicle name
          <input name="name" className={field} required maxLength={150} defaultValue={vehicle?.name ?? ""} autoFocus /></label>
        <label className="grid gap-1 text-sm">Registration number
          <input name="registrationNumber" className={field} maxLength={50} defaultValue={vehicle?.registrationNumber ?? ""} /></label>
        <label className="grid gap-1 text-sm">Make
          <input name="make" className={field} maxLength={100} defaultValue={vehicle?.make ?? ""} /></label>
        <label className="grid gap-1 text-sm">Model
          <input name="model" className={field} maxLength={100} defaultValue={vehicle?.model ?? ""} /></label>
        {vehicle && <label className="grid gap-1 text-sm">Status
          <select name="status" className={field} defaultValue={vehicle.status ?? "active"}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
          </select></label>}
      </div>
      {!vehicle && onboarding !== undefined && <OnboardingFields options={onboarding} />}
      {error && <p role="alert" className="text-negative">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>{vehicle ? "Save Changes" : "Add Vehicle"}</Button>
      </div>
    </form>
  </Modal>;
}
