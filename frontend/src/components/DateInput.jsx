import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { APPLICATION_TIME_LABEL, applicationDay } from "../services/application-time";
import "./form-controls.css";

// WC-15 rectification: one design-system date field for the whole application.
// The native <input type="date"> stays in place, so typing, form submission, min/max validation, FormData and
// controlled React state keep working exactly as before. Its browser picker is replaced by a calendar popover with
// month and year navigation, today/selected/unavailable states, optional range shading and full keyboard support.
// Calendar days are plain YYYY-MM-DD calendar dates in the application calendar (PKT); no time zone conversion occurs.

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = [["Mo","Monday"],["Tu","Tuesday"],["We","Wednesday"],["Th","Thursday"],["Fr","Friday"],["Sa","Saturday"],["Su","Sunday"]];
const pad = value => String(value).padStart(2, "0");
const iso = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");
const parts = value => value.split("-").map(Number);
function shift(value, days) {
  const [y, m, d] = parts(value);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return iso(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}
function addMonths(value, months) {
  const [y, m, d] = parts(value);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, last));
}
function spoken(value) {
  const [y, m, d] = parts(value);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
// Sets the value the way a user would, so React onChange handlers and uncontrolled forms both see it.
function commit(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export default function DateInput({ className = "", rangeRole, rangePartner, wrapperClassName = "", ...props }) {
  const input = useRef(null);
  const trigger = useRef(null);
  const popover = useRef(null);
  const grid = useRef(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(null); // { focus: YYYY-MM-DD, value, min, max, partner, required }
  const [placement, setPlacement] = useState("start");

  const read = useCallback(() => {
    const element = input.current;
    const today = applicationDay();
    const value = valid(element.value) ? element.value : "";
    const scope = element.closest("form,[data-date-range]") ?? document;
    const partnerElement = rangePartner
      ? scope.querySelector(`input[type="date"][name="${rangePartner}"],input[type="date"][data-range-name="${rangePartner}"]`) : null;
    const partner = valid(partnerElement?.value) ? partnerElement.value : "";
    const min = valid(element.min) ? element.min : "";
    const max = valid(element.max) ? element.max : "";
    let focus = value || (rangeRole === "end" && partner) || today;
    if (min && focus < min) focus = min;
    if (max && focus > max) focus = max;
    return { focus, value, min, max, partner, today, required: element.required };
  }, [rangePartner, rangeRole]);

  const show = () => {
    if (props.disabled || props.readOnly) return;
    setView(read());
    setOpen(true);
  };
  const close = useCallback((restore = true) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }, []);
  const choose = value => {
    commit(input.current, value);
    close();
  };

  const [side, setSide] = useState("below");
  useLayoutEffect(() => {
    if (!open || !popover.current) return;
    const field = input.current.getBoundingClientRect();
    setPlacement(field.left + 320 > window.innerWidth ? "end" : "start");
    // Open above the field when the calendar does not fit below it but does fit above; otherwise keep it below and
    // scroll just enough to show it. Phones use a fixed bottom sheet, which is always in view.
    if (getComputedStyle(popover.current).position === "fixed") return;
    const height = popover.current.offsetHeight + 8;
    const above = field.top >= height && window.innerHeight - field.bottom < height;
    setSide(above ? "above" : "below");
    if (!above) popover.current.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => {
      if (!popover.current?.contains(event.target) && !trigger.current?.contains(event.target) && event.target !== input.current) close(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, close]);
  useEffect(() => {
    if (open) grid.current?.querySelector('[tabindex="0"]')?.focus();
  }, [open, view?.focus]);

  const allowed = value => (!view.min || value >= view.min) && (!view.max || value <= view.max);
  function move(next) {
    let target = next;
    if (view.min && target < view.min) target = view.min;
    if (view.max && target > view.max) target = view.max;
    setView(current => ({ ...current, focus: target }));
  }
  function onGridKey(event) {
    const keys = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const [y, m, d] = parts(view.focus);
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    if (keys[event.key] !== undefined) move(shift(view.focus, keys[event.key]));
    else if (event.key === "Home") move(shift(view.focus, -weekday));
    else if (event.key === "End") move(shift(view.focus, 6 - weekday));
    else if (event.key === "PageUp") move(addMonths(view.focus, event.shiftKey ? -12 : -1));
    else if (event.key === "PageDown") move(addMonths(view.focus, event.shiftKey ? 12 : 1));
    else return;
    event.preventDefault();
  }

  let calendar = null;
  if (open && view) {
    const [year, monthNumber] = parts(view.focus);
    const month = monthNumber - 1;
    const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    const start = shift(iso(year, month, 1), -first);
    const days = Array.from({ length: 42 }, (_, index) => shift(start, index));
    const [rangeFrom, rangeTo] = rangeRole === "start" ? [view.value, view.partner] : rangeRole === "end" ? [view.partner, view.value] : ["", ""];
    const thisYear = Number(view.today.slice(0, 4));
    const firstYear = view.min ? Number(view.min.slice(0, 4)) : Math.min(year, thisYear - 15);
    const lastYear = view.max ? Number(view.max.slice(0, 4)) : Math.max(year, thisYear + 10);
    const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
    const previousAllowed = !view.min || iso(year, month, 1) > view.min;
    const nextAllowed = !view.max || addMonths(iso(year, month, 1), 1) <= view.max;
    calendar = <div ref={popover} className="ds-calendar" data-placement={placement} data-side={side} role="dialog" aria-modal="false" aria-labelledby={titleId}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <div className="ds-calendar-head">
        <button type="button" className="ds-calendar-nav" aria-label="Previous month" disabled={!previousAllowed}
          onClick={() => move(addMonths(view.focus, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
        <h2 id={titleId} className="sr-only">{`Choose ${props["aria-label"] || "date"}, ${MONTHS[month]} ${year}`}</h2>
        <div className="ds-calendar-period">
          <select aria-label="Month" value={month} onChange={event => move(iso(year, Number(event.target.value), Math.min(parts(view.focus)[2], 28)))}>
            {MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}
          </select>
          <select aria-label="Year" value={year} onChange={event => move(iso(Number(event.target.value), month, Math.min(parts(view.focus)[2], 28)))}>
            {years.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
        <button type="button" className="ds-calendar-nav" aria-label="Next month" disabled={!nextAllowed}
          onClick={() => move(addMonths(view.focus, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <div ref={grid} className="ds-calendar-grid" role="grid" aria-labelledby={titleId} onKeyDown={onGridKey}>
        <div role="row" className="ds-calendar-row">
          {WEEKDAYS.map(([short, full]) => <span key={short} role="columnheader" className="ds-calendar-weekday" title={full} aria-label={full}>{short}</span>)}
        </div>
        {Array.from({ length: 6 }, (_, row) => <div role="row" className="ds-calendar-row" key={row}>
          {days.slice(row * 7, row * 7 + 7).map(day => {
            const enabled = allowed(day);
            const selected = day === view.value;
            const inRange = rangeFrom && rangeTo && day > rangeFrom && day < rangeTo;
            const edge = (rangeFrom && day === rangeFrom) || (rangeTo && day === rangeTo);
            return <button key={day} type="button" role="gridcell" className="ds-calendar-day"
              tabIndex={day === view.focus ? 0 : -1} disabled={!enabled}
              aria-selected={selected} aria-current={day === view.today ? "date" : undefined}
              aria-label={`${spoken(day)}${day === view.today ? ", today" : ""}${enabled ? "" : ", unavailable"}`}
              data-outside={parts(day)[1] !== monthNumber || undefined} data-in-range={inRange || undefined} data-range-edge={edge || undefined}
              onClick={() => choose(day)}>{parts(day)[2]}</button>;
          })}
        </div>)}
      </div>
      <div className="ds-calendar-foot">
        <span className="ds-calendar-zone">Dates in {APPLICATION_TIME_LABEL}</span>
        {!view.required && view.value && <button type="button" className="ds-calendar-action" onClick={() => choose("")}>Clear</button>}
        <button type="button" className="ds-calendar-action" disabled={!allowed(view.today)} onClick={() => choose(view.today)}>Today</button>
      </div>
    </div>;
  }

  return <span className={`ds-date-field ${wrapperClassName}`} data-open={open || undefined}>
    <input ref={input} type="date" {...props} className={`${className} ds-date-input`}
      data-range-name={props["data-range-name"] ?? props.name} />
    <button ref={trigger} type="button" className="ds-date-trigger" aria-haspopup="dialog" aria-expanded={open}
      aria-label={`Open calendar${props["aria-label"] ? ` for ${props["aria-label"]}` : ""}`} title="Open calendar"
      disabled={props.disabled || props.readOnly} onClick={() => (open ? close() : show())}>
      <CalendarDays size={17} aria-hidden="true" />
    </button>
    {open && <span className="ds-calendar-scrim" aria-hidden="true" onClick={() => close()} />}
    {calendar}
  </span>;
}
