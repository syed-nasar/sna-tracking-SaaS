import { useCallback, useEffect, useState } from "react";
import { platformApi } from "../../services/api";
import { formatCount, formatTimestamp } from "../../components/design-system-format";

export const panel = "platform-surface min-w-0 space-y-4 rounded-panel border border-line bg-panel p-4 sm:p-5";
export const field = "field-control";
export const date = value => formatTimestamp(value, { timeZone: "UTC" });
export const activeFilters = params => formatCount(
  [...params].filter(([key,value])=>value&&!["offset","limit","cursor"].includes(key)).length,
  "active filter"
);
const labels = {
  active:"Active", inactive:"Inactive", suspended:"Suspended", personal:"Personal", business:"Business",
  installed:"Installed", available:"Available", reserved:"Reserved", faulty:"Faulty", retired:"Retired",
  pending:"Pending", processing:"Processing", retry:"Retry Scheduled", legacy:"Unverified Legacy Mapping",
  failed:"Failed", provisioned:"Provisioned", conflict:"Conflict Requires Review", sending:"Sending", uncertain:"Uncertain",
  healthy:"Healthy", unavailable:"Unavailable", disabled:"Disabled", degraded:"Degraded", unknown:"Unknown",
  not_configured:"Not Configured", customer:"Customer", reseller:"Reseller", platform:"Platform", tenant:"Customer",
  online:"Online", offline:"Offline", assigned:"Assigned", unassigned:"Unassigned", sent:"Sent", cancelled:"Cancelled",
  trialing:"Trialing", past_due:"Past Due", expired:"Expired", paused:"Paused",
  gps_device:"GPS Device", reseller_admin:"Reseller Administrator", customer_invitation:"Customer Invitation",
  reseller_invitation:"Reseller Invitation", invitation_worker:"Invitation Worker", provisioning_worker:"Provisioning Worker",
  billing_scheduler:"Billing Scheduler", provider_unavailable:"Provider Unavailable", provider_timeout:"Provider Timeout",
  gps:"GPS", sim:"SIM", customers:"Customers", invitations:"Invitations", resellers:"Resellers",
  provisioning:"Provisioning", subscriptions:"Subscriptions", billing:"Billing",
};
export const label = value => Object.hasOwn(labels, value) ? labels[value] : value?.replaceAll("_"," ") ?? "Unavailable";

export function usePlatformRead(path, params = "", delay = 0) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const key = JSON.stringify([path,params,revision]);
  useEffect(()=>{
    if (!path) return;
    const controller = new AbortController();
    const timer = setTimeout(async()=>{
      try {
        const {data}=await platformApi.get(path,{params:new URLSearchParams(params),signal:controller.signal,timeout:12000});
        if (!controller.signal.aborted) setResult({key,data});
      } catch (error) {
        if (!controller.signal.aborted) setResult({key,error:error.response?.data?.message || "Could not connect to the platform API."});
      }
    },delay);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[path,params,delay,key]);
  const refresh = useCallback(()=>setRevision(value=>value+1),[]);
  return {...(result?.key===key?result:{loading:true}),refresh};
}
