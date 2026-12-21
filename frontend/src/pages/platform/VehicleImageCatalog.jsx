import { useCallback, useEffect, useState } from "react";
import { platformApi } from "../../services/api";
import { Button, StateNotice, StatusBadge } from "../../components/WorkspaceUi";
import { VEHICLE_ICONS, vehicleIconSvg } from "../../components/vehicle-icon-catalog";
import { vehicleIllustrationSvg } from "../../components/vehicle-illustrations";

// IMG-CATALOG-01 / PO Decision 8: provenance and licensing records for vehicle imagery. Vehicles without an
// authorized upload show their category illustration. Records only: nothing is fetched or scraped, and the
// approved budget is PKR 0, so paid assets cannot be recorded.
const KINDS = [["category_illustration", "Category illustration"], ["original_illustration", "Original illustration"], ["licensed_photo", "Licensed photo"]];
const SOURCES = [["original_sna", "Original SNA work"], ["licensed", "Licensed"]];
const kindLabel = value => KINDS.find(([key]) => key === value)?.[1] ?? value;
const blank = { kind: "original_illustration", category: "car", make: "", model: "", title: "", sourceType: "original_sna", author: "", licence: "", licenceUrl: "", sourceReference: "", acquiredOn: "" };
const valid = data => data && Array.isArray(data.data) && data.data.every(row => row && typeof row.id === "string" && typeof row.title === "string");

export default function VehicleImageCatalog() {
  const [state, setState] = useState({ loading: true });
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const load = useCallback(async () => {
    try {
      const { data } = await platformApi.get("/platform/image-catalog");
      setState(valid(data) ? { rows: data.data } : { error: "The image catalog is unavailable." });
    } catch (error) { setState({ error: error.response?.data?.message || "The image catalog is unavailable." }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(event) {
    event.preventDefault();
    setBusy(true); setMessage(null);
    const body = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ""));
    if (body.kind === "category_illustration") { delete body.make; delete body.model; }
    try { await platformApi.post("/platform/image-catalog", { ...body, costPkr: 0 }); setForm(null); setMessage({ text: "Catalog record added." }); await load(); }
    catch (error) { setMessage({ error: true, text: error.response?.data?.message || "The record could not be added." }); }
    finally { setBusy(false); }
  }
  async function toggle(row) {
    setBusy(true); setMessage(null);
    try { await platformApi.patch(`/platform/image-catalog/${row.id}`, { active: !row.active }); setMessage({ text: `${row.title} ${row.active ? "deactivated" : "reactivated"}.` }); await load(); }
    catch (error) { setMessage({ error: true, text: error.response?.data?.message || "The record could not be changed." }); }
    finally { setBusy(false); }
  }
  const field = (name, label, props = {}) => <label className="grid gap-1 text-sm">{label}
    <input className="control" name={name} value={form[name]} onChange={event => setForm({ ...form, [name]: event.target.value })} {...props} /></label>;
  const select = (name, label, options) => <label className="grid gap-1 text-sm">{label}
    <select className="control" name={name} value={form[name]} onChange={event => setForm({ ...form, [name]: event.target.value })}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;

  return <section className="ds-panel grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 p-4" aria-label="Vehicle image catalog">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">Vehicle Image Catalog</h2>
      <StatusBadge tone="info">Budget PKR 0</StatusBadge>
      <span className="grow" />
      {!form && <Button type="button" onClick={() => setForm(blank)}>Add Record</Button>}
    </div>
    <p className="text-sm text-muted">Source, author and licence for every vehicle image. Vehicles without an uploaded photo show their category illustration. Each change is audited.</p>
    {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-negative" : "text-muted"}`}>{message.text}</p>}
    {form && <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Add catalog record" onSubmit={save}>
      {select("kind", "Kind", KINDS)}
      {select("category", "Vehicle category", Object.entries(VEHICLE_ICONS).map(([key, icon]) => [key, icon.label]))}
      {select("sourceType", "Source", SOURCES)}
      {field("title", "Title", { required: true, maxLength: 150 })}
      {form.kind !== "category_illustration" && field("make", "Make", { maxLength: 100 })}
      {form.kind !== "category_illustration" && field("model", "Model", { maxLength: 100 })}
      {field("author", "Author", { required: true, maxLength: 150 })}
      {field("licence", "Licence", { required: true, maxLength: 150 })}
      {field("licenceUrl", "Licence link", { type: "url", pattern: "https://.*", maxLength: 480 })}
      {field("sourceReference", "Source reference", { maxLength: 500, required: form.sourceType === "licensed" })}
      {field("acquiredOn", "Acquired on", { type: "date", required: true })}
      <p className="self-end text-sm text-muted">Cost: PKR 0</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" variant="primary" disabled={busy}>Save Record</Button>
        <Button type="button" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
      </div>
    </form>}
    {state.loading && <StateNotice loading>Loading the image catalog</StateNotice>}
    {state.error && <StateNotice error onRetry={() => void load()}>{state.error}</StateNotice>}
    {state.rows?.length === 0 && <StateNotice>No catalog records yet. Add a licensed photo or a category illustration.</StateNotice>}
    {state.rows?.length > 0 && <div className="relative overflow-x-auto"><table className="w-full min-w-[44rem] text-left text-sm">
      <caption className="sr-only">Vehicle image catalog records</caption>
      <thead><tr className="text-muted"><th className="p-2">Image</th><th className="p-2">Kind</th><th className="p-2">Source and licence</th><th className="p-2">Acquired</th><th className="p-2">Status</th><th className="p-2"><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{state.rows.map(row => <tr key={row.id} className="border-t border-line" data-catalog-entry={row.id}>
        <td className="p-2"><span className="flex items-center gap-2">
          {row.kind === "category_illustration" && <span className="flex items-center gap-1" data-catalog-art={row.category}>
            <span aria-hidden="true" className="block w-16" dangerouslySetInnerHTML={{ __html: vehicleIllustrationSvg(row.category) }} />
            <span aria-hidden="true" className="inline-grid size-7 place-items-center rounded-full bg-accent-soft text-accent" dangerouslySetInnerHTML={{ __html: vehicleIconSvg(row.category, 18) }} /></span>}
          <span className="grid"><b className="font-semibold">{row.title}</b><span className="text-muted">{[VEHICLE_ICONS[row.category]?.label, row.make, row.model].filter(Boolean).join(" · ")}</span></span></span></td>
        <td className="p-2">{kindLabel(row.kind)}</td>
        <td className="p-2"><span className="grid"><span>{row.author}</span><span className="text-muted">{row.licenceUrl ? <a className="text-accent" href={row.licenceUrl} target="_blank" rel="noreferrer noopener">{row.licence}</a> : row.licence}</span></span></td>
        <td className="p-2">{row.acquiredOn}</td>
        <td className="p-2"><StatusBadge tone={row.active ? "positive" : "neutral"}>{row.active ? "Active" : "Inactive"}</StatusBadge></td>
        <td className="p-2"><Button type="button" disabled={busy} onClick={() => void toggle(row)} aria-label={`${row.active ? "Deactivate" : "Reactivate"} ${row.title}`}>{row.active ? "Deactivate" : "Reactivate"}</Button></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
