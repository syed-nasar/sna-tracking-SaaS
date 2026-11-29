import { useEffect, useId, useRef, useState } from "react";
import { FormField } from "./EnterpriseUi";

// Search returns options or { options, pagination } for an existing offset-paginated endpoint.
export default function AsyncCombobox({ label, value, onChange, search, hint, error, disabled, required = false, delay = 250 }) {
  const input = useRef(null);
  const id = useId();
  const listId = id + "-options";
  const [open,setOpen] = useState(false);
  const [draft,setDraft] = useState(null);
  const [active,setActive] = useState(-1);
  const [result,setResult] = useState(null);
  const [revision,setRevision] = useState(0);
  const [offset,setOffset] = useState(0);
  const query = (draft ?? "").trim();
  const visible = open && !disabled;

  useEffect(() => {
    input.current?.setCustomValidity(required && !value ? "Select a result from the list." : "");
  }, [required, value]);

  useEffect(()=>{
    if (!visible) return;
    const controller = new AbortController();
    const timer = setTimeout(async()=>{
      try {
        const page = await search(query, controller.signal, offset);
        if (!controller.signal.aborted) setResult({ query, offset, ...(Array.isArray(page) ? { options:page } : page) });
      } catch {
        if (!controller.signal.aborted) setResult({ query, offset, error: true });
      }
    },delay);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[visible,query,delay,search,revision,offset]);

  const current = result?.query === query && result.offset === offset ? result : null;
  const options = visible ? current?.options ?? [] : [];
  const highlighted = options[active];
  useEffect(()=>{
    if (visible && highlighted) document.getElementById(listId+"-"+active)?.scrollIntoView({block:"nearest"});
  },[active,highlighted,listId,visible]);

  function close() {
    setResult(null);
    setOpen(false);
    setDraft(null);
    setActive(-1);
    setOffset(0);
  }

  function choose(option) {
    onChange(option);
    close();
  }

  function retry() {
    setResult(null);
    setRevision(value=>value+1);
    input.current?.focus();
  }

  function movePage(next) {
    setOffset(next);
    setActive(-1);
    input.current?.focus();
  }

  function handleKey(event) {
    if (event.key === "Escape" && visible) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if (event.key === "Enter" && visible) {
      event.preventDefault();
      if (highlighted) choose(highlighted);
      else if (current?.error) retry();
    }
    if (["ArrowDown","ArrowUp"].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
      if (options.length) setActive(index => {
        if (event.key === "ArrowDown") return (index+1)%options.length;
        return index<=0 ? options.length-1 : index-1;
      });
    }
  }

  return <div className="relative min-w-0" onBlur={event=>{
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <FormField label={label} hint={hint} error={error}>{props=>
      <input {...props} ref={input} aria-required={required || undefined} className="field-control" role="combobox" aria-autocomplete="list"
        aria-expanded={visible} aria-controls={visible ? listId : undefined}
        aria-activedescendant={highlighted ? listId+"-"+active : undefined} autoComplete="off"
        value={draft ?? value?.label ?? ""} maxLength={150} disabled={disabled}
        onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)}
        onChange={event=>{if(event.target.value.trim()!==query){setResult(null);setOffset(0);}setDraft(event.target.value);setActive(-1);setOpen(true);}}
        onKeyDown={handleKey}/>
    }</FormField>
    {visible && <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-lg border border-line bg-elevated text-ink shadow-overlay">
      <ul id={listId} role="listbox" aria-label={label} aria-busy={!current} className="max-h-52 overflow-y-auto">
        {options.map((option,index)=><li key={option.id} id={listId+"-"+index} role="option"
          aria-selected={index===active}
          className={`cursor-pointer break-words px-3 py-2 text-sm ${index===active ? "bg-selected" : "hover:bg-hover"}`}
          onMouseDown={event=>event.preventDefault()} onClick={()=>choose(option)}>{option.label}</li>)}
      </ul>
      {!options.length && <p role="status" className="px-3 py-2 text-sm text-muted">
        {!current ? "Searching…" : current.error ? "Search is unavailable. Try again." : "No matching records."}
      </p>}
      {current?.error && <button type="button" className="ds-button m-2" onClick={retry}
        onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();input.current?.focus();close();}}}>
        Retry Search
      </button>}
      {(offset > 0 || current?.pagination?.hasMore) && <div className="flex flex-wrap gap-2 border-t border-line p-2">
        <button type="button" className="ds-button" disabled={!offset || !current?.pagination}
          onClick={()=>movePage(Math.max(0,offset-current.pagination.limit))}>Previous Results</button>
        <button type="button" className="ds-button" disabled={!current?.pagination?.hasMore}
          onClick={()=>movePage(offset+current.pagination.limit)}>Next Results</button>
      </div>}
    </div>}
  </div>;
}
