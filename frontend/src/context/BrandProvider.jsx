import { useEffect,useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "./auth-context";
import api,{tenantApi} from "../services/api";
import { authBrandContext } from "./auth-brand-routing";
import { BrandContext,BrandResolutionContext,brandAsset } from "./brand";

export default function BrandProvider({children}){
  const {session}=useAuth();
  const {pathname}=useLocation();
  const { publicRoute, slug, invalid, host } = authBrandContext(pathname, window.location.hostname);
  const accountSource = publicRoute ? null : session?.type==="tenant" ? "/tenant-brand" :
    session?.type==="reseller" ? `/brands/${session.profile.slug}` : null;
  const sessionId = publicRoute ? undefined : session?.id;
  const source = invalid ? null : host ? `/brands/host/${encodeURIComponent(host)}` : slug ? `/brands/${slug}` : accountSource;
  const [value,setValue]=useState(null);
  const [revision,setRevision]=useState(0);
  const retry=()=>setRevision(n=>n+1);
  useEffect(()=>{
    const refresh=()=>setRevision(n=>n+1);
    window.addEventListener("sna:brand-updated",refresh);
    return ()=>window.removeEventListener("sna:brand-updated",refresh);
  },[]);
  useEffect(()=>{
    if (!source) return;
    const abort = new AbortController();
    const options = {signal:abort.signal};
    const client = source==="/tenant-brand" ? tenantApi : api;
    const lookup=async(client,path)=>{
      const {data}=await client.get(path,options);
      if (data?.brand!==null && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data?.brand?.slug ?? "")) {
        throw new Error("Invalid brand lookup response.");
      }
      return data.brand;
    };
    async function resolve() {
      try {
        let brand=await lookup(client,source);
        if (abort.signal.aborted) return;
        if (host && !brand && slug) brand=await lookup(api,`/brands/${slug}`);
        const rejected = slug && brand?.slug !== slug;
        if (!abort.signal.aborted) setValue({source,slug,sessionId,revision,brand:rejected?null:brand,status:rejected?"invalid":"ready"});
      } catch (error) {
        const status = slug && error.response?.status===404 ? "invalid" : "error";
        if (!abort.signal.aborted) setValue({source,slug,sessionId,revision,brand:null,status});
      }
    }
    void resolve();
    return ()=>abort.abort();
  },[source,slug,host,sessionId,revision]);
  const matches=value?.source===source&&value?.slug===slug&&value?.sessionId===sessionId;
  const brand=matches?value.brand:null;
  const status=invalid?"invalid":!source?"ready":matches&&value.revision===revision?value.status:"pending";
  useEffect(()=>{
    const custom=brandAsset(brand,"favicon");
    document.title=brand?.display_name
      ? `${brand.display_name} | SNA Fleet Management`
      : "SNA Fleet Management";
    if (!custom) return;
    const defaults=document.querySelectorAll("link[data-default-favicon]");
    const icon=document.createElement("link");
    icon.rel="icon";
    icon.href=custom;
    const restore=()=>{
      icon.remove();
      defaults.forEach(link=>link.rel="icon");
    };
    icon.addEventListener("error",restore);
    const image=new Image();
    image.onload=()=>{
      defaults.forEach(link=>link.removeAttribute("rel"));
      document.head.append(icon);
    };
    image.src=custom;
    return ()=>{
      image.onload=null;
      icon.removeEventListener("error",restore);
      restore();
    };
  },[brand]);
  const style=brand?{"--brand-primary":brand.primary_color??"#2459bf","--brand-highlight":brand.accent_color??brand.primary_color??"#2459bf"}:undefined;
  return <BrandResolutionContext.Provider value={{status,retry}}><BrandContext.Provider value={brand}>
    <div className={brand?"reseller-branded":undefined} style={style}>{children}</div>
  </BrandContext.Provider></BrandResolutionContext.Provider>;
}
