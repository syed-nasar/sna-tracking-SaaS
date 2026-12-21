import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { vehicleIconKey } from "./vehicle-icon-catalog";

export { VEHICLE_ICONS, ICON_KEYS, vehicleIconKey, vehicleIconSvg } from "./vehicle-icon-catalog";

// Loads the tenant's effective map icons. On failure every vehicle keeps the generic car icon.
export function useMapIcons(revision, enabled = true) {
  const [icons, setIcons] = useState(() => new Map());
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    tenantApi.get("/vehicles/map-icons", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted && Array.isArray(data?.vehicles)) {
          setIcons(new Map(data.vehicles.map(row => [String(row.vehicleId), vehicleIconKey(row.icon)])));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [revision, enabled]);
  return icons;
}
