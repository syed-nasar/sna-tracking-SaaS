import { useEffect,useRef,useState } from "react";
import { platformApi,tenantApi } from "../../services/api";
import { applicationDay } from "../../services/application-time";

export const platformRoot = "/platform/billing";
export const tenantRoot = "/billing";
// WC-D01: billing calendar days follow Asia/Karachi (PKT). Stored dates are shown unchanged.
export const businessDay = () => applicationDay();
// WC-11: statuses and lifecycle values display in Title Case, matching the Platform labels ("Past Due", "Suspended").
export const title = (value) => value == null ? "—" : String(value).replaceAll("_"," ").replace(/\b[a-z]/g, letter => letter.toUpperCase());
export function money(value,currency) {
  if (value == null) return "—";
  const [whole,fraction=""] = String(value).split(".");
  const scale = currency==="PKR" ? 2 :
    new Intl.NumberFormat("en",{ style:"currency",currency }).resolvedOptions().maximumFractionDigits;
  const shown = fraction.replace(/0+$/,"").padEnd(scale,"0");
  return `${currency} ${whole}${shown ? "."+shown : ""}`;
}
export const dataFrom = (event) => Object.fromEntries(new FormData(event.currentTarget));
export const errorMessage = (error) => error.response?.data?.message || "Could not complete the billing request.";

export function useBillingGet(path, params, revision = 0, platform = true, retainOnRefresh = false) {
  const [result,setResult] = useState({ key:null,data:null,error:"" });
  const key = path ? JSON.stringify([path,params,revision,platform]) : null;
  useEffect(() => {
    if (!key) return;
    const [url,query,,admin] = JSON.parse(key);
    const controller = new AbortController();
    (admin ? platformApi : tenantApi).get((admin ? platformRoot : tenantRoot) + url,{ params:query,signal:controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        // WC-15 rectification: billing endpoints always answer with an object; anything else is reported as an
        // error instead of breaking the page. List responses must carry a data array.
        const valid = data && typeof data === "object" && !Array.isArray(data) && (!("data" in data) || Array.isArray(data.data));
        setResult(valid ? { key,data,error:"" } : { key,data:null,error:"Billing information could not be loaded. Use Refresh to try again." });
      })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key,data:null,error:errorMessage(error) }); });
    return () => controller.abort();
  },[key]);
  if (result.key === key) return { ...result, loading: false };
  const previous = result.key && JSON.parse(result.key);
  const sameScope = previous && previous[0] === path && previous[3] === platform &&
    JSON.stringify(previous[1]) === JSON.stringify(params ?? null);
  return { data: retainOnRefresh && sameScope ? result.data : null, error: "", loading: Boolean(key) };
}

const billingFeedback = {
  "post /plans": "Billing plan created.",
  "patch /plans/:id": data => Object.hasOwn(data,"archived") ? (data.archived ? "Billing plan archived." : "Billing plan restored.") : "Billing plan details updated.",
  "post /plans/:id/versions": "Plan version published.",
  "post /licenses": "License created.",
  "patch /licenses/:id": data => data.archived ? "License archived." : "License restored.",
  "post /subscriptions": "Subscription created.",
  "patch /subscriptions/:id/status": "Subscription status updated.",
  "patch /subscriptions/:id/schedule": "Subscription schedule updated.",
  "post /subscriptions/:id/terms": "Subscription terms updated.",
  "post /subscriptions/:id/invoices": "Subscription invoice draft generated.",
  "post /subscriptions/generate-due": "Due subscription invoice processing completed. Review the batch results.",
  "post /tracking-subscriptions": "Tracking subscription activated.",
  "post /tracking-subscriptions/:id/renewal": "Service term renewed.",
  "post /tracking-subscriptions/transitions/preview": "Preview ready. Nothing has changed yet: review it and confirm.",
  "post /tracking-subscriptions/transitions": "Tracking subscriptions activated for the previewed trackers.",
  "post /invoices": "Invoice draft created.",
  "patch /invoices/:id/lines": "Invoice draft lines updated.",
  "post /invoices/:id/finalize": "Invoice issued.",
  "post /invoices/:id/void": "Invoice voided.",
  "post /invoices/:id/payments": "Payment recorded.",
  "post /invoices/:id/payments/:id/reverse": "Payment reversed.",
};

export function useBillingWrite(onChanged) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const inFlight = useRef(false);
  async function submit(method,path,data,onSaved) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await platformApi.request({ method,url:platformRoot+path,data });
      const outcome=billingFeedback[method+" "+path.replace(/\/\d+(?=\/|$)/g,"/:id")];
      setNotice(response.data.replayed ? "This request was already recorded." :
        typeof outcome==="function" ? outcome(data) : outcome ?? "Billing record updated.");
      onSaved?.(response.data);
      onChanged?.();
      return response.data;
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return { busy,error,notice,submit,dismissNotice:()=>setNotice("") };
}

export function useRequestKey() {
  const value = useRef(null);
  return {
    prepare(payload) {
      const signature = JSON.stringify(payload);
      if (value.current?.signature !== signature) value.current = { signature,key:crypto.randomUUID() };
      return { ...payload, requestKey:value.current.key };
    },
    reset() { value.current = null; },
  };
}
