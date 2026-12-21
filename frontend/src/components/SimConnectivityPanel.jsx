import { applicationDay } from "../services/application-time";
import { formatCount } from "./design-system-format";
import { StatusBadge } from "./WorkspaceUi";
import SimCustomerDetails from "./SimCustomerDetails";

// PO Decision 3 SIM connectivity details, shared by the Devices page and the vehicle workspace (UVW-14).
// `sim` is undefined while loading and null when no SIM is recorded for the device.
export default function SimConnectivityPanel({ sim, error, canEdit, save }) {
  if (error || sim === null || sim?.carrierStatus === "unavailable") {
    return <p><StatusBadge domain="connectivity" status="unavailable">SIM Connectivity Unavailable</StatusBadge></p>;
  }
  if (sim === undefined) return <p role="status" className="text-muted">Loading connectivity…</p>;
  return <dl className="grid gap-2">
    <div><dt className="text-muted">Operator</dt><dd>{sim.operatorName || "Unrecorded"}</dd></div>
    {sim.maskedSimReference && <div><dt className="text-muted">SIM Reference</dt><dd>{sim.maskedSimReference}</dd></div>}
    {sim.planName && <div><dt className="text-muted">Connectivity Plan</dt><dd className="break-words">{sim.planName}</dd></div>}
    {sim.expiresAt && <div><dt className="text-muted">Planned Expiry</dt>
      <dd>{applicationDay(new Date(sim.expiresAt)) ?? sim.expiresAt.slice(0, 10)} PKT · {sim.daysRemaining <= 0 ? "Expired" : `${formatCount(sim.daysRemaining, "day")} remaining`}</dd></div>}
    <div><dt className="text-muted">Carrier Status and Usage</dt><dd>Not integrated</dd></div>
    {sim.simId && <SimCustomerDetails sim={sim} canEdit={canEdit} save={save} />}
  </dl>;
}
