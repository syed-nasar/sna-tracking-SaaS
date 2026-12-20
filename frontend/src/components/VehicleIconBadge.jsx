import { VEHICLE_ICONS, vehicleIconKey, vehicleIconSvg } from "./vehicle-icon-catalog";

// VEH-ICON-01: the vehicle's map icon in lists, so the same symbol identifies it on maps, in playback and in lists.
// Until the icons load (or if they cannot), nothing is shown rather than a misleading generic icon.
// `decorative` hides it from assistive technology where it sits inside a control whose name must stay the vehicle's.
export default function VehicleIconBadge({ iconKey, className = "", decorative = false }) {
  if (!iconKey) return null;
  const key = vehicleIconKey(iconKey);
  const label = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": `Map icon: ${VEHICLE_ICONS[key].label}` };
  return <span {...label} data-vehicle-icon={key} title={VEHICLE_ICONS[key].label}
    className={`inline-grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-accent ${className}`}
    dangerouslySetInnerHTML={{ __html: vehicleIconSvg(key, 16) }} />;
}
