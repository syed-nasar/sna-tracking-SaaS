import { applicationDay } from "../services/application-time";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import SimCustomerDetails from "../components/SimCustomerDetails";
import { resellerGroups } from "../components/workspace-navigation";
import { PageHeader, SearchField, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { useAuth } from "../context/auth-context";
import { resellerApi } from "../services/api";

// PO Decision 3: Resellers read and edit descriptive SIM details for their assigned customers and own stock,
// under their own identity. Identifiers stay masked; service, plan and billing are never changed here.
export default function ResellerSims() {
  const { session } = useAuth();
  // Step 43.6: workspace search opens /reseller/sims?q=<tracker identifier>; a later link replaces the term.
  const [params] = useSearchParams();
  const requested = params.get("q") ?? "";
  const [search, setSearch] = useState(requested);
  const [linked, setLinked] = useState(requested);
  if (linked !== requested) { setLinked(requested); setSearch(requested); }
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      resellerApi.get(`/reseller/sims?limit=100&q=${encodeURIComponent(search)}`, { signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setState(Array.isArray(data?.data) ? data : { error: "SIM cards are unavailable." }); })
        .catch(error => { if (!controller.signal.aborted) setState({ error: error.response?.data?.message || "SIM cards are unavailable." }); });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [search]);
  const replace = updated => setState(current => ({ ...current, data: current.data.map(row => row.simId === updated.simId ? updated : row) }));
  return <AppShell reseller title="Reseller Workspace" workspaceLabel="Reseller"
    workspace={session?.profile?.display_name || "Reseller Workspace"} groups={resellerGroups}>
    <main className="mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6">
      <PageHeader title="SIM Cards" description="SIM cards in trackers of your customers and your stock. Edits are recorded under your name and never change the SIM service or billing." />
      <section className="grid gap-3 rounded-panel border border-line bg-panel p-4">
        <SearchField showLabel label="Search SIM Cards" value={search} maxLength={150} placeholder="SIM, customer, device or operator" onChange={setSearch} />
        {!state && <StateNotice loading>Loading SIM cards</StateNotice>}
        {state?.error && <StateNotice error>{state.error}</StateNotice>}
        {state?.data && (state.data.length === 0 ? <p>No SIM cards match.</p> :
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="SIM cards">{state.data.map(sim => <li key={sim.simId}
            className="grid min-w-0 gap-2 rounded-lg border border-line p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span className="break-words font-semibold">{sim.customerLabel || sim.simLabel}</span>
              <StatusBadge tone={sim.lifecycle === "active" ? "positive" : "neutral"}>{sim.lifecycle}</StatusBadge></div>
            <dl className="grid gap-2">
              <div><dt className="text-muted">Customer</dt><dd className="break-words">{sim.customerName && sim.tenantId
                ? <Link className="text-accent hover:underline" to={`/reseller/customers/${encodeURIComponent(sim.tenantId)}`}>{sim.customerName}</Link>
                : sim.customerName || "Your stock"}</dd></div>
              <div><dt className="text-muted">GPS device</dt><dd className="break-words">{sim.deviceName}</dd></div>
              <div><dt className="text-muted">Operator</dt><dd>{sim.operatorName || "Unrecorded"}</dd></div>
              {sim.maskedSimReference && <div><dt className="text-muted">SIM reference</dt><dd>{sim.maskedSimReference}</dd></div>}
              {sim.expiresAt && <div><dt className="text-muted">Planned expiry</dt><dd>{applicationDay(new Date(sim.expiresAt)) ?? sim.expiresAt.slice(0, 10)} PKT</dd></div>}
              <SimCustomerDetails sim={sim} canEdit save={async body => replace((await resellerApi.patch(`/reseller/sims/${sim.simId}`, body)).data)} />
            </dl>
          </li>)}</ul>)}
        {state?.pagination?.hasMore && <p className="text-sm text-muted">Showing the first {state.data.length}. Refine the search to narrow the results.</p>}
      </section>
    </main>
  </AppShell>;
}
