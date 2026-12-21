import { useId, useState } from "react";
import { X } from "lucide-react";
import { Button, IconButton, StateNotice } from "./WorkspaceUi";
import { formatCount, paginationDetails } from "./design-system-format";

export function Panel({ children, className = "", ...props }) {
  return <section {...props} className={`ds-panel ${className}`}>{children}</section>;
}

export function SectionHeading({ children, id }) {
  return <h2 id={id} className="text-(length:--ui-text-section) font-semibold">{children}</h2>;
}

export function FormField({ label, hint, error, children }) {
  const id = useId();
  const describedBy = [hint && id + "-hint", error && id + "-error"].filter(Boolean).join(" ");
  return <div className="grid min-w-0 gap-1 text-sm">
    <label htmlFor={id} className="text-(length:--ui-text-label) font-medium">{label}</label>
    {children({ id, "aria-describedby": describedBy || undefined, "aria-invalid": error ? true : undefined })}
    {hint && <p id={id + "-hint"} className="text-muted">{hint}</p>}
    {error && <p id={id + "-error"} className="text-negative">{error}</p>}
  </div>;
}

export function FilterBar({ as: Element = "div", children, className = "", ...props }) {
  return <Element {...props} className={`ds-filter-bar flex flex-wrap items-end gap-3 ${className}`}>{children}</Element>;
}

export function DataTable({ columns, rows, empty = "No records found.", rowKey = row => row.id,
  label = "Results", density = "regular", rowHeader, className = "" }) {
  if (!rows.length) return <StateNotice>{empty}</StateNotice>;
  return <div className={`ds-table-frame max-w-full overflow-x-auto ${className}`} role="region" tabIndex={0} aria-label={label}>
    <table className="ds-table w-full text-left text-sm" data-density={density} aria-label={label}>
      <thead className="bg-hover"><tr>{columns.map(([title])=><th key={title} scope="col">{title}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={rowKey(row)} className="border-b border-line">
        {columns.map(([title,render])=>title===rowHeader
          ? <th key={title} scope="row" className="font-medium">{render(row)}</th>
          : <td key={title} data-label={title}>{render(row)}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function DetailSection({ title, values }) {
  return <Panel className="space-y-3">
    <SectionHeading>{title}</SectionHeading>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">{values.map(([label,value])=>
      <div key={label} className="min-w-0"><dt className="text-muted">{label}</dt>
        <dd className="break-words">{value ?? "Unavailable"}</dd></div>)}</dl>
  </Panel>;
}

export function Pagination({ pageData, onOffsetChange, onPageSizeChange, sizes = [10,25,50,100],
  cursor, busy, label = "Pagination" }) {
  if (cursor) return <nav aria-label={label} className="ds-pagination">
    <Button disabled={busy || !cursor.canPrevious} onClick={cursor.onPrevious}>Previous</Button>
    <Button disabled={busy || !cursor.canNext} onClick={cursor.onNext}>Next</Button>
  </nav>;

  const { offset = 0, limit, total } = pageData;
  const { counted, page, pages, start, end, canPrevious, canNext } = paginationDetails(pageData);
  const outside = counted && total > 0 && page > pages;
  return <nav aria-label={label} className="ds-pagination">
    <p aria-live="polite" className="me-auto text-sm text-muted">
      {counted && !total ? "0 Records" : <>
        {outside ? "This page is no longer available" : counted ? `Page ${page} of ${pages}` : `Page ${page}`}
        {start != null && countRange(start, end)}
        {counted && ` · ${formatCount(total,"Matching Record")}`}
      </>}
    </p>
    {onPageSizeChange && <label className="flex items-center gap-2 text-sm">Page Size
      <select className="field-control w-auto" value={limit} disabled={busy}
        onChange={e=>onPageSizeChange(Number(e.target.value),0)}>
        {[...new Set([...sizes,limit])].sort((a,b)=>a-b).map(size=><option key={size}>{size}</option>)}
      </select>
    </label>}
    {counted && <Button disabled={busy || !canPrevious} onClick={()=>onOffsetChange(0)}>First</Button>}
    <Button disabled={busy || !canPrevious} onClick={()=>onOffsetChange(Math.max(0,offset-limit))}>Previous</Button>
    <Button disabled={busy || !canNext} onClick={()=>onOffsetChange(offset+limit)}>Next</Button>
    {counted && <Button disabled={busy || !(canNext || outside)} onClick={()=>onOffsetChange((pages-1)*limit)}>Last</Button>}
  </nav>;
}

function countRange(start, end) {
  return ` · Records ${start}–${end}`;
}

export function Tabs({ label, items, value, onChange }) {
  const id = useId();
  const index = items.findIndex(item=>item.id===value);
  const active = index < 0 ? 0 : index;
  function navigate(event) {
    if (!items.length) return;
    const last = items.length - 1;
    const next = { ArrowRight: (active+1)%items.length, ArrowLeft: (active+last)%items.length, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(items[next].id);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }
  return <>
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-2" onKeyDown={navigate}>
      {items.map((item,i)=><Button key={item.id} role="tab" id={`${id}-tab-${i}`}
        aria-selected={i===active} aria-controls={`${id}-panel-${i}`} tabIndex={i===active?0:-1}
        variant={i===active?"primary":"secondary"} onClick={()=>onChange(item.id)}>{item.label}</Button>)}
    </div>
    {items.map((item,i)=><div key={item.id} role="tabpanel" id={`${id}-panel-${i}`}
      aria-labelledby={`${id}-tab-${i}`} hidden={i!==active} tabIndex={0}>
      {i===active ? item.content : null}
    </div>)}
  </>;
}

export function Tooltip({ text, children }) {
  const id = useId();
  const [dismissed,setDismissed] = useState(false);
  return <span className="group relative inline-flex" onMouseLeave={()=>setDismissed(false)}
    onBlur={()=>setDismissed(false)} onKeyDown={e=>{if(e.key==="Escape")setDismissed(true);}}>
    {children({ "aria-describedby": id })}
    <span id={id} role="tooltip" className={`absolute bottom-full start-0 z-20 w-max max-w-48
      rounded-md border border-line bg-elevated px-2 py-1 text-xs text-ink shadow-overlay
      ${dismissed ? "invisible" : "invisible group-hover:visible group-focus-within:visible"}`}>{text}</span>
  </span>;
}

const feedbackStyles = {
  success: "bg-positive-soft text-positive border-positive-line",
  warning: "bg-caution-soft text-caution border-caution-line",
  error: "bg-negative-soft text-negative border-negative-line",
  info: "bg-info-soft text-info border-line",
};

export function InlineAlert({ tone = "info", children }) {
  return <div className={`rounded-lg border p-3 text-sm ${feedbackStyles[tone] ?? feedbackStyles.info}`}
    role={tone==="error"?"alert":"status"}>{children}</div>;
}

// The caller supplies mutation results. This component has no API or action side effects.
export function ActionFeedback({ messages, onDismiss, returnFocusRef }) {
  return <div className="fixed inset-x-3 bottom-3 z-50 ms-auto grid max-w-md gap-2 sm:inset-x-auto sm:end-5 sm:w-96"
    aria-label="Action Feedback">
    {messages.map(({ id, tone, text })=><div key={id} className="ds-panel flex items-center gap-2 shadow-overlay">
      <div className="min-w-0 grow"><InlineAlert tone={tone}>{text}</InlineAlert></div>
      <IconButton label="Dismiss Feedback" icon={X} onClick={()=>{
        onDismiss(id);
        returnFocusRef?.current?.focus();
      }}/>
    </div>)}
  </div>;
}
