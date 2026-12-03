import { StateNotice } from "../../components/WorkspaceUi";
import { DataTable, FormField, Pagination } from "../../components/EnterpriseUi";
import { field, label } from "./platform-operations-data";

export function ReadState({ result, children }) {
  if (result.loading) return <StateNotice loading>Loading…</StateNotice>;
  if (result.error) return <StateNotice error onRetry={result.refresh}>{result.error}</StateNotice>;
  return children(result.data);
}

export function Paging({ pagination, change, resize, returned }) {
  return <Pagination pageData={{...pagination,returned}} onOffsetChange={change} onPageSizeChange={resize}/>;
}

export function Filter({ name,title,value,onChange,values,blank="All" }) {
  return <FormField label={title}>{props=><select {...props} className={field} name={name} value={onChange ? value??"" : undefined}
    defaultValue={onChange ? undefined : value??""} onChange={onChange}>
    <option value="">{blank}</option>{values.map(v=><option key={Array.isArray(v)?v[0]:v} value={Array.isArray(v)?v[0]:v}>
      {Array.isArray(v)?v[1]:label(v)}</option>)}
  </select>}</FormField>;
}

export function Table({ columns, rows, empty, rowKey = row => row.id, className, density }) {
  return <DataTable columns={columns} rows={rows} empty={empty} rowKey={rowKey} className={className} density={density}/>;
}
