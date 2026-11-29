import { useCallback, useEffect, useRef, useState } from "react";
import { tenantApi } from "../services/api";
import { attachPositions, REFRESH_INTERVAL } from "./live-tracking-data";

export default function useLiveTracking(automatic) {
  const [snapshot,setSnapshot] = useState({ vehicles:[], lastSuccess:null, loaded:false, error:"", positionError:"" });
  const [busy,setBusy] = useState(true);
  const pending = useRef(null);
  const refresh = useCallback(async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const {signal} = controller;
    setBusy(true);
    try {
      const {data:vehicles} = await tenantApi.get("/vehicles",{signal});
      if (!Array.isArray(vehicles)) throw Error("Unexpected vehicles response.");
      try {
        const {data:positions} = await tenantApi.get("/vehicles/positions",{signal});
        if (!Array.isArray(positions)) throw Error("Unexpected positions response.");
        if (!signal.aborted) setSnapshot({vehicles:attachPositions(vehicles,positions),loaded:true,
          lastSuccess:new Date().toISOString(),error:"",positionError:""});
      } catch {
        if (!signal.aborted) setSnapshot(prior => ({...prior,loaded:true,error:"",
          vehicles:attachPositions(vehicles,null,prior.error ? [] : prior.vehicles),
          positionError:"GPS positions are temporarily unavailable. Any displayed positions are last known."}));
      }
    } catch (error) {
      if (!signal.aborted) setSnapshot(prior => ({...prior,
        error:error.response?.data?.message || "Unable to refresh live tracking. Try Refresh again."}));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  },[]);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void refresh(); });
    return () => { mounted=false;pending.current?.abort();pending.current=null; };
  },[refresh]);
  useEffect(() => {
    if (!automatic) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_INTERVAL);
    return () => clearInterval(timer);
  },[automatic,refresh]);
  return {...snapshot,busy,refresh};
}
