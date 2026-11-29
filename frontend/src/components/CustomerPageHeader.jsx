import { PageHeader } from "./WorkspaceUi";

export default function CustomerPageHeader({ dashboard = false, ...props }) {
  return <div className="customer-page-header" data-dashboard={dashboard || undefined}>
    <PageHeader compact={!dashboard} {...props} />
  </div>;
}
