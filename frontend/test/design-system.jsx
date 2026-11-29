import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { CarFront } from "lucide-react";
import "../src/index.css";
import ThemeSelector from "../src/components/ThemeSelector";
import AsyncCombobox from "../src/components/AsyncCombobox";
import { Button, ConfirmDialog, MetricCard, PageHeader, StateNotice, StatusBadge } from "../src/components/WorkspaceUi";
import { ActionFeedback, DataTable, FilterBar, Pagination, Panel, SectionHeading, Tabs, Tooltip } from "../src/components/EnterpriseUi";

const customers = [{ id: 1, label: "TrackNova Logistics" }, { id: 2, label: "FleetOrbit Transport" }];
async function searchCustomers(query) {
  if (query === "error") throw new Error("Fixture error");
  return customers.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase()));
}

export function DesignSystemFixture() {
  const [branded, setBranded] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [page, setPage] = useState({ offset: 0, limit: 10 });
  const [bounded, setBounded] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [tab, setTab] = useState("overview");
  const [dialog, setDialog] = useState(false);
  const [messages, setMessages] = useState([]);
  const trigger = useRef(null);
  return <main className={`${branded ? "reseller-branded" : ""} mx-auto max-w-6xl space-y-4 p-4`}
    style={branded ? { "--brand-primary": "#a43be6", "--brand-highlight": "#bd61ed" } : undefined}>
    <PageHeader title={branded ? "TrackNova" : "SNA Fleet Management"} description="Enterprise design system verification.">
      <FilterBar><ThemeSelector /><Button onClick={() => setBranded(!branded)}>Switch Brand</Button></FilterBar>
    </PageHeader>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <MetricCard title="Total Vehicles" value={0} to="?view=vehicles" icon={CarFront}/>
      <MetricCard title="Active Vehicles" value={null}/>
      <MetricCard title="Provisioning Requests" busy/>
    </div>
    <Panel className="space-y-3">
      <SectionHeading>Inventory</SectionHeading>
      <div className="flex flex-wrap gap-2">
        <StatusBadge domain="lifecycle" status="installed"/>
        <StatusBadge domain="provisioning" status="legacy"/>
        <StatusBadge domain="connectivity" status="offline"/>
      </div>
      <AsyncCombobox label="Customer" value={customer} onChange={setCustomer} search={searchCustomers} delay={25}/>
      <DataTable columns={[["Customer", row => row.label]]} rows={customers} label="Customer Results"/>
      <Pagination label="Counted Results" pageData={{ ...page, total: 31 }}
        onOffsetChange={offset => setPage({ ...page, offset })}
        onPageSizeChange={(limit, offset) => setPage({ limit, offset })}/>
      <Pagination label="Bounded Results" pageData={{ offset: bounded, limit: 10, hasMore: bounded === 0, returned: bounded ? 1 : 10 }}
        onOffsetChange={setBounded}/>
      <Pagination label="Cursor Results" cursor={{ canPrevious: cursor > 0, canNext: cursor === 0,
        onNext: () => setCursor(1), onPrevious: () => setCursor(0) }}/>
    </Panel>
    <Panel className="space-y-3">
      <Tabs label="Inventory Views" items={[
        { id: "overview", label: "Overview", content: <StateNotice>No devices found.</StateNotice> },
        { id: "history", label: "History", content: <StateNotice error>Unable to load history.</StateNotice> },
      ]} value={tab} onChange={setTab}/>
      <Tooltip text="Opens a confirmation dialog.">{props =>
        <Button {...props} ref={trigger} variant="primary" onClick={() => setDialog(true)}>Open Confirmation</Button>}
      </Tooltip>
    </Panel>
    {dialog && <ConfirmDialog title="Confirm Action" description="Apply the test action." onClose={() => setDialog(false)}
      onConfirm={() => { setDialog(false); setMessages([{ id: 1, tone: "success", text: "GPS device installed successfully." }]); }}/>}
    <ActionFeedback messages={messages} onDismiss={id => setMessages(items => items.filter(item => item.id !== id))}
      returnFocusRef={trigger}/>
  </main>;
}

createRoot(document.getElementById("root")).render(<BrowserRouter><DesignSystemFixture/></BrowserRouter>);
