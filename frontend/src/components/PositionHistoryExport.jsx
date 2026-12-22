import { useState } from "react";
import { Button } from "./WorkspaceUi";

// Step 43.6 MIG-07: one vehicle's validated position history inside its installation windows, as CSV or GPX 1.1.
// params: the report's URLSearchParams (period, timezone and exactly one vehicle); trip categories are left out.
export default function PositionHistoryExport({ client, path, params, onError }) {
  const [busy, setBusy] = useState("");
  async function download(format) {
    if (busy) return;
    setBusy(format);
    try {
      const query = new URLSearchParams(params);
      query.delete("category");
      const { data } = await client.get(`${path}/${format}`, { params: query, responseType: "blob", timeout: 60000 });
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: `sna-position-history.${format}` }).click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      let message = "Position history export failed. Try a shorter date range.";
      if (error.response?.data instanceof Blob) { try { message = JSON.parse(await error.response.data.text()).message || message; } catch { /* Use fallback. */ } }
      onError(message);
    } finally { setBusy(""); }
  }
  return ["csv", "gpx"].map(format => <Button key={format} disabled={Boolean(busy)} aria-busy={busy === format || undefined}
    onClick={() => void download(format)}>{busy === format ? "Exporting…" : `Position History ${format.toUpperCase()}`}</Button>);
}
