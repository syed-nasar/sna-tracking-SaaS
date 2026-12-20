import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { useAuth } from "../context/auth-context";
import { Button, StatusBadge } from "./WorkspaceUi";

// UVW-13: guided vehicle and GPS onboarding. It composes the existing steps without new permissions:
// vehicle record, tracker installation (allocated stock) or registration (Business administrators; provisioning is
// asynchronous, so installation follows once it completes), SIM details (Decision 3 roles), and the map icon.
// Vehicle, tracker, SIM and installation stay separate records with their own history.
function Step({ number, title, state, children, action }) {
  const tone = state === "done" ? "positive" : state === "optional" ? "neutral" : "caution";
  const label = state === "done" ? "Done" : state === "optional" ? "Optional" : state === "waiting" ? "In progress" : "To do";
  return <li className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:items-start" data-step-state={state}>
    <span className="grid size-7 place-items-center rounded-full bg-hover text-sm font-semibold" aria-hidden="true">{number}</span>
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-2 font-semibold">{title}<StatusBadge tone={tone}>{label}</StatusBadge></p>
      <div className="text-sm text-muted">{children}</div>
    </div>
    {action && <div className="sm:justify-self-end">{action}</div>}
  </li>;
}

export default function VehicleSetupGuide({ vehicle, open, onClose }) {
  const { session } = useAuth();
  const profile = session?.profile ?? {};
  const business = profile.customerType === "business";
  const admin = profile.role === "tenant_admin";
  const simVisible = business && ["tenant_admin", "manager"].includes(profile.role);
  const installed = Boolean(vehicle.traccarDeviceId);
  const [pending, setPending] = useState(null);
  const [sim, setSim] = useState(null);

  // A tracker registered for this account but not yet installed (provisioning or ready to install).
  useEffect(() => {
    if (installed) return undefined;
    const controller = new AbortController();
    tenantApi.get("/vehicles/devices", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted || !Array.isArray(data)) return;
        const waiting = data.filter(device => device.customerManaged && device.lifecycleStatus === "reserved" && !device.vehicleId);
        setPending({ provisioning: waiting.filter(device => device.provisioningStatus !== "provisioned").length,
          ready: waiting.filter(device => device.provisioningStatus === "provisioned").length });
      }).catch(() => {});
    return () => controller.abort();
  }, [installed, vehicle.id]);

  useEffect(() => {
    if (!simVisible || !installed) return undefined;
    const controller = new AbortController();
    tenantApi.get(`/connectivity/vehicles/${vehicle.id}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setSim({ key: vehicle.traccarDeviceId, recorded: Boolean(data?.sim?.simId), named: Boolean(data?.sim?.customerLabel) }); })
      .catch(() => { if (!controller.signal.aborted) setSim({ key: vehicle.traccarDeviceId, unavailable: true }); });
    return () => controller.abort();
  }, [simVisible, installed, vehicle.id, vehicle.traccarDeviceId]);

  const simState = sim?.key === vehicle.traccarDeviceId ? sim : null;
  const gpsState = installed ? "done" : pending?.provisioning ? "waiting" : "todo";
  return <section className="grid gap-3 rounded-panel border border-accent-line bg-panel p-4 sm:p-5" aria-label="Vehicle setup guide">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">Set Up This Vehicle</h2>
      <span className="grow" />
      <Button type="button" onClick={onClose}>{installed ? "Finish Setup" : "Close Guide"}</Button>
    </div>
    <ol className="grid gap-2">
      <Step number={1} title="Vehicle details" state="done">The vehicle record exists and counts toward your tracking capacity.</Step>
      <Step number={2} title="GPS tracker" state={gpsState}
        action={!installed && <Button type="button" variant="primary" onClick={() => open("gps")}>{admin && business ? "Install or Register Tracker" : "Install Tracker"}</Button>}>
        {installed ? <>Tracker #{vehicle.traccarDeviceId} is installed.</> : <>
          Install a tracker already allocated to your account.
          {admin && business ? " As a company administrator you can also register a new tracker; it can be installed once provisioning completes." :
            " Your company administrator or service provider can register new trackers."}
          {pending?.provisioning > 0 && <> {pending.provisioning} registered tracker{pending.provisioning === 1 ? " is" : "s are"} still provisioning.</>}
          {pending?.ready > 0 && <> {pending.ready} registered tracker{pending.ready === 1 ? " is" : "s are"} ready to install.</>}
        </>}
      </Step>
      {simVisible && <Step number={3} title="SIM details" state={!installed ? "todo" : simState?.recorded ? (simState.named ? "done" : "optional") : "optional"}
        action={installed && <Button type="button" onClick={() => open("connectivity")}>Review Connectivity</Button>}>
        {!installed ? "Available after a tracker is installed." : !simState ? "Checking the SIM recorded for this tracker…" : simState.unavailable ? "SIM details are unavailable right now." :
          simState.recorded ? (simState.named ? "A SIM is recorded and named." : `A SIM is recorded.${admin ? " You can give it a name and notes for reference." : ""}`) :
            "No SIM is recorded for this tracker. SIM cards are recorded by SNA or your service provider."}
      </Step>}
      <Step number={simVisible ? 4 : 3} title="Map icon" state="optional" action={<Button type="button" onClick={() => open("overview")}>Review Icon</Button>}>
        An icon is suggested from the make and model. You can choose another on the Overview.
      </Step>
    </ol>
    {profile.resellerSlug && <p className="text-sm text-muted">Your service provider can also install trackers and record SIM details for this vehicle on your behalf.</p>}
  </section>;
}
