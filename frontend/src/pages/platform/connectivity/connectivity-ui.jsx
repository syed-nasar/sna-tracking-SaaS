import { useCallback, useState } from "react";
import { Pagination as SharedPagination } from "../../../components/EnterpriseUi";
import AsyncCombobox from "../../../components/AsyncCombobox";
import { Button } from "../../../components/WorkspaceUi";
import { platformApi } from "../../../services/api";
import { root } from "./connectivity-data";

export const fieldClass = "field-control";
export const panelClass = "platform-surface min-w-0 space-y-4 rounded-panel border border-line bg-panel p-4 shadow-panel sm:p-5";
export const buttonClass = "control";
export const primaryClass = "inline-flex min-h-10 items-center justify-center rounded-lg bg-action px-4 py-2 text-sm font-semibold hover:bg-action-hover disabled:opacity-50";


export function ReadState({ data, error, empty = false, emptyText = "No records found." }) {
  if (error) return <p role="alert" className="break-words text-sm text-negative">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-muted">Loading…</p>;
  if (empty) return <p className="text-sm text-muted">{emptyText}</p>;
  return null;
}

export function Pagination({ result, offset, onChange, onPageSizeChange }) {
  if (!result) return null;
  return <SharedPagination pageData={{ ...result.pagination, offset, returned:result.data?.length }}
    onOffsetChange={onChange} onPageSizeChange={onPageSizeChange}/>;
}

export function Input({ name, label, value, type = "text", ...props }) {
  return (
    <label className="block min-w-0 space-y-1 text-sm">{label}
      <input className={fieldClass} name={name} type={type} defaultValue={value ?? ""} {...props} />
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

