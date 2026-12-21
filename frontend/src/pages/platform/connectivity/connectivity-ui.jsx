import { useCallback, useState } from "react";
import { Pagination as SharedPagination } from "../../../components/EnterpriseUi";
import AsyncCombobox from "../../../components/AsyncCombobox";
import { Button, StateNotice } from "../../../components/WorkspaceUi";
import { platformApi } from "../../../services/api";
import { root } from "./connectivity-data";
import DateInput from "../../../components/DateInput";

export const fieldClass = "field-control";
export const panelClass = "platform-surface min-w-0 space-y-4 rounded-panel border border-line bg-panel p-4 shadow-panel sm:p-5";
export const buttonClass = "control";
export const primaryClass = "control control-primary";


export function ReadState({ data, error, empty = false, emptyText = "No records found.", onRetry }) {
  if (error) return <StateNotice error onRetry={onRetry}>{error}</StateNotice>;
  if (!data) return <StateNotice loading>Loading records</StateNotice>;
  if (empty) return <StateNotice>{emptyText}</StateNotice>;
  return null;
}

export function Pagination({ result, offset, onChange, onPageSizeChange }) {
  if (!result) return null;
  // WC-15 rectification: an empty first page has nothing to page through, and a response without a page size
  // cannot be paged ("Page NaN"); the list's own empty state already explains the result.
  const pagination = result.pagination ?? {};
  const empty = !offset && !pagination.hasMore && !(result.data?.length);
  if (empty || !Number.isFinite(Number(pagination.limit))) return null;
  return <SharedPagination pageData={{ ...result.pagination, offset, returned:result.data?.length }}
    onOffsetChange={onChange} onPageSizeChange={onPageSizeChange}/>;
}

export function Input({ name, label, value, type = "text", ...props }) {
  return (
    <label className="block min-w-0 space-y-1 text-sm">{label}
      {type === "date"
        ? <DateInput className={fieldClass} name={name} defaultValue={value ?? ""} {...props} />
        : <input className={fieldClass} name={name} type={type} defaultValue={value ?? ""} {...props} />}
    </label>
  );
}

export function Select({ name, label, choices, value = "", blank, ...props }) {
  return (
    <label className="block min-w-0 space-y-1 text-sm">{label}
      <select className={fieldClass} name={name} defaultValue={value} {...props}>
        {blank && <option value="">{blank}</option>}
        {choices.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
      </select>
    </label>
  );
}

export function Notes({ name = "notes", label = "Internal notes", value, maxLength = 2000 }) {
  return (
    <label className="block space-y-1 text-sm">{label}
      <textarea className={fieldClass} name={name} defaultValue={value ?? ""} rows={3} maxLength={maxLength} />
    </label>
  );
}

export function Lookup({ path, params, name, label, value, currentLabel, onChange, disabled, required, blank, apiRoot = root, formatOption }) {
  const [choice, setSelected] = useState(undefined);
  const selected = choice === undefined ? (value ? { id: value, label: currentLabel || `#${value}` } : null) : choice;
  const serialized = JSON.stringify(params ?? {});
  const search = useCallback(async (query, signal, offset) => {
    const { data } = await platformApi.get(apiRoot + path, {
      params: { ...JSON.parse(serialized), q: query, limit: 15, offset }, signal, timeout: 12000,
    });
    const options = data.data.map(row => ({
      ...row,
      label: [formatOption ? formatOption(row) : row.name, row.tenantName, row.simLabel && `SIM ${row.simLabel}`]
        .filter(Boolean).join(" · "),
    }));
    return { options, pagination:data.pagination };
  }, [apiRoot, path, serialized, formatOption]);
  function choose(option) {
    setSelected(option);
    onChange?.(option);
  }
  return <div className="min-w-0 space-y-2">
    <AsyncCombobox label={label} value={selected} onChange={choose} search={search} hint={blank}
      disabled={disabled} required={required}/>
    {name && <input type="hidden" name={name} value={selected?.id ?? ""} disabled={disabled}/>}
    {selected && <Button disabled={disabled} onClick={() => choose(null)}>Clear Selection</Button>}
  </div>;
}

