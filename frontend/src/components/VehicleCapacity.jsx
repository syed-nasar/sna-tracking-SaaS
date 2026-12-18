import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { describeCapacity } from "./vehicle-capacity";

export default function VehicleCapacity() {
  const [value,setValue] = useState(null);
  useEffect(() => {
    const controller=new AbortController();
    tenantApi.get("/vehicles/tracking-capacity",{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted && Number.isInteger(data?.utilized)) setValue(data);})
      .catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if (!value) return null;
  return <dl aria-label="Vehicle capacity" className="grid gap-3 rounded-panel border border-line bg-panel p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
    <div><dt className="text-muted">Authorized vehicles</dt><dd>{value.authorized ?? "No configured limit"}</dd></div>
    <div><dt className="text-muted">Used vehicle slots</dt><dd>{value.utilized}</dd></div>
    <div><dt className="text-muted">Available vehicle slots</dt><dd>{value.available ?? "No configured limit"}</dd></div>
    <div><dt className="text-muted">Vehicle capacity utilization</dt><dd>{describeCapacity(value)}</dd></div>
  </dl>;
}
