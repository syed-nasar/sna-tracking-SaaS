import { useId } from "react";
import { Button, Modal } from "./WorkspaceUi";

// VEH-ON-BEHALF-01: a Reseller creates or edits an assigned customer's vehicle under the reseller's identity.
// Field limits match the customer's own vehicle form; trackers are installed from the vehicle page.
const field = "control w-full min-w-0";

export default function OperatorVehicleDialog({ vehicle, customerName, busy, error, onSubmit, onClose }) {
  const labelId = useId();
  return <Modal labelId={labelId} busy={busy} onClose={onClose}>
    <form className="grid gap-4 p-5" aria-label={vehicle ? "Edit customer vehicle" : "Add customer vehicle"} onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const details = { name: values.name.trim(), registrationNumber: values.registrationNumber.trim() || null,
        make: values.make.trim() || null, model: values.model.trim() || null };
      onSubmit(vehicle ? { ...details, status: values.status } : details);
    }}>
      <div>
        <h2 id={labelId} className="text-lg font-semibold">{vehicle ? "Edit Vehicle" : "Add Vehicle"}</h2>
        <p className="text-sm text-muted break-words">{vehicle
          ? "Changes are recorded under your name and visible to SNA."
          : `The vehicle is added to ${customerName} under your name. Install a tracker from the vehicle page.`}</p>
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
      {error && <p role="alert" className="text-negative">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>{vehicle ? "Save Changes" : "Add Vehicle"}</Button>
      </div>
    </form>
  </Modal>;
}
