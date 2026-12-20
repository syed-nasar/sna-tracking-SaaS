import { useState } from "react";
import { Button } from "./WorkspaceUi";

// PO Decision 3: descriptive SIM details that Business administrators and Resellers may edit.
// They never change the SIM's operator, identifiers, lifecycle, plan or billing.
export default function SimCustomerDetails({ sim, canEdit, save }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      await save({ customerLabel: String(data.get("customerLabel") ?? "").trim(), customerNotes: String(data.get("customerNotes") ?? "").trim() });
      setEditing(false);
    } catch (failure) { setError(failure.response?.data?.message || "The SIM details could not be saved."); } finally { setBusy(false); }
  }
  if (editing) return <form className="grid gap-2" onSubmit={submit} aria-label="Edit SIM details">
    <label>SIM name<input className="field-control" name="customerLabel" maxLength={150} defaultValue={sim.customerLabel ?? ""} /></label>
    <label>Notes<textarea className="field-control" name="customerNotes" maxLength={1000} rows={3} defaultValue={sim.customerNotes ?? ""} /></label>
    <p className="text-muted">These details are for your reference. They do not change the SIM service, plan or billing.</p>
    {error && <p role="alert" className="text-negative">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" disabled={busy}>Save SIM Details</Button>
      <Button type="button" disabled={busy} onClick={() => { setEditing(false); setError(""); }}>Cancel</Button></div>
  </form>;
  return <div className="grid gap-2">
    <div><dt className="text-muted">SIM Name</dt><dd className="break-words">{sim.customerLabel || "Not named"}</dd></div>
    {sim.customerNotes && <div><dt className="text-muted">Notes</dt><dd className="whitespace-pre-line break-words">{sim.customerNotes}</dd></div>}
    {canEdit && <div><Button type="button" onClick={() => setEditing(true)}>Edit SIM Details</Button></div>}
  </div>;
}
