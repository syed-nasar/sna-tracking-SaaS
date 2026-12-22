import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

// One accessible Ctrl+K search dialog shared by every workspace. The caller supplies the API client, endpoint and
// the result categories the signed-in role may see; the server enforces the same scope.
export default function GlobalSearch({ groups, client, endpoint, resources, dialogLabel, inputLabel, placeholder }) {
  const id = useId();
  const dialog = useRef(null);
  const trigger = useRef(null);
  const field = useRef(null);
  const options = useRef([]);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [version, retry] = useState(0);
  const [response, setResponse] = useState(null);
  const term = query.trim();
  const searchKey = JSON.stringify([term, version]);
  const result = response?.key === searchKey ? response : null;

  function show() {
    if (dialog.current.open) return;
    dialog.current.showModal();
    setOpen(true);
    field.current.focus();
  }

  function close() {
    dialog.current?.close();
  }

  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        trigger.current?.click();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { data } = await client.post(endpoint, { query: term }, { signal: controller.signal });
        if (!controller.signal.aborted) setResponse({ key: searchKey, rows: data.data });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ key: searchKey, error: error.response?.status === 429
          ? "Too many searches. Try again shortly." : "Search is temporarily unavailable." });
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, term, searchKey, client, endpoint]);

  const navigation = groups.flatMap(group => group.items)
    .filter(item => item.label.toLowerCase().includes(term.toLowerCase()))
    .slice(0, 5).map(item => ({ title: item.label, path: item.to, icon: item.icon }));
  const sections = Object.entries(resources).map(([kind, resource]) => ({
    label: resource.label,
    // A parent id, when present, must also be a plain id before it is used in a link.
    items: (result?.rows ?? []).filter(row => row.kind === kind && /^[1-9]\d*$/.test(row.id) && (row.parent == null || /^[1-9]\d*$/.test(row.parent)))
      .map(row => ({ ...row, icon: resource.icon, path: resource.path(row.id, row) })),
  })).concat({ label: "Navigation", items: navigation });
  const entries = sections.flatMap(section => section.items);
  const selection = entries[active];

  function change(value) {
    setQuery(value);
    retry(previous => previous + 1);
    setActive(-1);
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && (selection || entries[0])) {
      event.preventDefault();
      const path = (selection ?? entries[0]).path;
      close();
      navigate(path);
    }
    if (entries.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? (active + 1) % entries.length
        : active <= 0 ? entries.length - 1 : active - 1;
      setActive(next);
      options.current[next]?.scrollIntoView({ block: "nearest" });
    }
  }

  return <>
    <button type="button" ref={trigger} aria-label="Global Search" aria-haspopup="dialog"
      className="platform-search-trigger" onClick={show}>
      <Search size={17} aria-hidden="true"/><span>Search anything...</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+"}K</kbd>
    </button>
    <dialog ref={dialog} aria-label={dialogLabel} className="platform-search-dialog"
      onClick={event => { if (event.target === event.currentTarget) close(); }}
      // AUTODEV-03: the close event is dispatched as a later task. If the dialog was reopened in between (Esc, then
      // Ctrl+K at once), that stale event must not mark the open dialog closed, or searching silently stops.
      onClose={() => { if (dialog.current?.open) return; setOpen(false); setResponse(null); change(""); trigger.current?.focus(); }}>
      <div className="platform-search-content">
        <div className="platform-search-input">
          <Search size={20} aria-hidden="true"/>
          <input ref={field} type="text" role="combobox" aria-label={inputLabel} aria-controls={id}
            aria-expanded={open} aria-autocomplete="list" aria-activedescendant={selection ? `${id}-${active}` : undefined}
            placeholder={placeholder} value={query} maxLength={120}
            onChange={event => change(event.target.value)} onKeyDown={onKeyDown}/>
          {query && <button type="button" aria-label="Clear search" className="ds-button"
            onClick={() => { change(""); field.current.focus(); }}><X size={16}/></button>}
          <button type="button" className="ds-button" aria-label="Close search" onClick={close}>Esc</button>
        </div>
        <div className="platform-search-results">
          {term.length < 2 && <p role="status">Enter at least two characters to search records, or choose a page.</p>}
          {term.length >= 2 && !result && <p role="status">Searching records…</p>}
          {result?.error && <div role="alert" className="platform-search-error">{result.error} <button type="button"
            className="ds-button" onClick={() => { retry(version + 1); field.current.focus(); }}>Retry</button></div>}
          {result?.rows?.length === 0 && <p role="status">No matching records.</p>}
          <div id={id} role="listbox" aria-label="Search results" aria-busy={term.length >= 2 && !result}>
            {sections.filter(section => section.items.length).map(section => <div role="group" aria-label={section.label} key={section.label}>
              <h2 aria-hidden="true">{section.label}</h2>
              {section.items.map(entry => {
                const index = entries.indexOf(entry);
                const Icon = entry.icon;
                return <Link key={entry.kind ? `${entry.kind}-${entry.id}` : entry.path} ref={element => { options.current[index] = element; }}
                  id={`${id}-${index}`} to={entry.path} role="option" aria-selected={index === active} tabIndex={-1}
                  onClick={close}><Icon size={17} aria-hidden="true"/><span><strong>{entry.title}</strong>
                    {entry.detail && <small>{entry.detail}</small>}</span><ArrowUpRight size={14} aria-hidden="true"/></Link>;
              })}
            </div>)}
          </div>
        </div>
        <footer><span>↑ ↓ Navigate</span><span>Enter Open</span><span>Esc Close</span></footer>
      </div>
    </dialog>
  </>;
}
