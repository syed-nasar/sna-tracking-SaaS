import { useId, useRef, useState } from "react";
import { FileUp, X } from "lucide-react";
import "./form-controls.css";

// WC-15 rectification: one design-system file selector. The native <input type="file"> remains the real control
// (keyboard focus, form submission, FormData and existing onChange handlers are unchanged); it is visually hidden
// behind a drop zone that shows what is accepted, which file is selected, and a validation message.

const units = ["bytes", "KB", "MB"];
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit ? value.toFixed(value < 10 ? 1 : 0) : value} ${units[unit]}`;
}
function accepted(file, accept) {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  return accept.split(",").map(rule => rule.trim().toLowerCase()).filter(Boolean).some(rule =>
    rule.startsWith(".") ? name.endsWith(rule) : rule.endsWith("/*") ? file.type.startsWith(rule.slice(0, -1)) : file.type === rule);
}

export default function FileInput({ label, hint, accept, maxBytes, onChange, className = "", name, required, disabled, inputRef, id }) {
  const generated = useId();
  const inputId = id ?? `file-${generated}`;
  const own = useRef(null);
  const input = inputRef ?? own;
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  function inspect(event) {
    const chosen = event.target.files?.[0] ?? null;
    let message = "";
    if (chosen && !accepted(chosen, accept)) message = `This file type is not accepted. Choose ${hint || accept}.`;
    else if (chosen && maxBytes && chosen.size > maxBytes) message = `The file is larger than ${formatBytes(maxBytes)}.`;
    event.target.setCustomValidity(message);
    setError(message);
    setFile(chosen);
    onChange?.(event);
  }
  function clear() {
    const element = input.current;
    element.value = "";
    element.setCustomValidity("");
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.focus();
  }
  function drop(event) {
    event.preventDefault();
    setDragging(false);
    if (disabled || !event.dataTransfer.files.length) return;
    const transfer = new DataTransfer();
    transfer.items.add(event.dataTransfer.files[0]);
    input.current.files = transfer.files;
    input.current.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const describedBy = `${inputId}-hint${error ? ` ${inputId}-error` : ""}`;
  return <div className={`ds-file ${className}`} data-dragging={dragging || undefined} data-invalid={error ? true : undefined}
    data-disabled={disabled || undefined}>
    {label && <label className="ds-file-label" htmlFor={inputId}>{label}{required && <span className="ds-required" aria-hidden="true"> *</span>}</label>}
    <div className="ds-file-zone" onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)} onDrop={drop}>
      <input ref={input} id={inputId} className="ds-file-native" type="file" name={name} accept={accept} required={required}
        disabled={disabled} aria-describedby={describedBy} aria-invalid={error ? true : undefined} onChange={inspect} />
      <FileUp size={22} aria-hidden="true" className="ds-file-icon" />
      <div className="ds-file-text">
        {file ? <>
          <strong className="ds-file-name">{file.name}</strong>
          <span className="ds-file-meta">{formatBytes(file.size)}</span>
        </> : <>
          <strong>Drag a file here or choose one</strong>
          <span className="ds-file-meta" id={`${inputId}-hint`}>{hint || accept || "Any file"}{maxBytes ? ` · up to ${formatBytes(maxBytes)}` : ""}</span>
        </>}
        {file && <span className="sr-only" id={`${inputId}-hint`}>{hint || accept}</span>}
      </div>
      <span className="ds-file-actions">
        <span className="ds-button" data-variant="secondary" aria-hidden="true">{file ? "Replace" : "Choose File"}</span>
        {file && !disabled && <button type="button" className="ds-file-clear" aria-label={`Remove ${file.name}`} onClick={clear}><X size={16} aria-hidden="true" /></button>}
      </span>
    </div>
    {error && <p className="ds-file-error" id={`${inputId}-error`} role="alert">{error}</p>}
  </div>;
}
