import { useCallback } from "react";
import AsyncCombobox from "../../components/AsyncCombobox";
import { Button } from "../../components/WorkspaceUi";
import { platformApi } from "../../services/api";
import { usePlatformRead } from "./platform-operations-data";

export default function DirectorySelector({ kind, id, onChange, disabled, allowExactId = false }) {
  const reseller = kind === "reseller";
  const label = reseller ? "Reseller" : "Customer";
  const root = reseller ? "/platform/resellers" : "/platform/tenants";
  const lookup = usePlatformRead(id ? root + "/" + encodeURIComponent(id) : null);
  const selected = reseller ? lookup.data?.reseller : lookup.data;
  const search = useCallback(async (query, signal) => {
    if (allowExactId && /^[1-9]\d{0,18}$/.test(query) && BigInt(query) <= 9223372036854775807n) {
      return [{ id:query, label:`${label} ID #${query}` }];
    }
    const { data } = await platformApi.get(root, {
      params: { q: query.slice(0, 100), limit: 10 },
      signal,
      timeout: 12000,
    });
    return (reseller ? data.items : data.data).map(row => ({ id: String(row.id), label: reseller ? row.display_name : row.name }));
  }, [allowExactId, label, reseller, root]);
  return <div className="flex min-w-0 items-end gap-2">
    <AsyncCombobox label={label} value={id ? { id, label: selected?.display_name ?? selected?.name ??
      (lookup.loading ? "Loading selection…" : `${label} ID #${id}`) } : null} onChange={row => onChange(row.id)}
      search={search} disabled={disabled} />
    {id && <Button disabled={disabled} onClick={() => onChange("")}>Clear {label}</Button>}
  </div>;
}
