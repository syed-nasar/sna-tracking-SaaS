import { APPLICATION_TIME_LABEL, APPLICATION_TIME_ZONE } from "../services/application-time.js";

const statuses = {
  lifecycle: {
    active: ["Active", "positive"], inactive: ["Inactive", "neutral"],
    suspended: ["Suspended", "caution"], available: ["Available", "positive"],
    reserved: ["Reserved", "accent"], installed: ["Installed", "positive"],
    faulty: ["Faulty", "negative"], retired: ["Retired", "neutral"],
  },
  provisioning: {
    legacy: ["Unverified Legacy Mapping", "neutral"], pending: ["Pending", "caution"],
    processing: ["Processing", "accent"], retry: ["Retry Scheduled", "caution"],
    provisioned: ["Provisioned", "positive"], failed: ["Failed", "negative"],
    conflict: ["Conflict Requires Review", "negative"],
  },
  invoice: {
    draft: ["Draft", "neutral"], issued: ["Issued", "info"],
    partially_paid: ["Partially Paid", "info"], paid: ["Paid", "positive"],
    overdue: ["Overdue", "caution"], void: ["Voided", "neutral"],
  },
  subscription: {
    active: ["Active", "positive"], trialing: ["Trialing", "accent"],
    past_due: ["Past Due", "caution"], suspended: ["Suspended", "caution"],
    draft: ["Draft", "neutral"],
    cancelled: ["Cancelled", "neutral"], expired: ["Expired", "neutral"],
  },
  alertSeverity: {
    info: ["Info", "neutral"], warning: ["Warning", "caution"], critical: ["Critical", "negative"],
  },
  rule: {
    enabled: ["Active", "positive"], disabled: ["Disabled", "neutral"],
  },
  connectivity: {
    online: ["Online", "positive"], offline: ["Offline", "negative"],
    unknown: ["Unknown", "neutral"], unavailable: ["Unavailable", "neutral"],
  },
};

const kpis = {
  customers: { total: "Total Customers", active: "Active Customers", suspended: "Suspended Customers",
    personal: "Personal Customers", business: "Business Customers", direct: "Direct SNA Customers",
    reseller_owned: "Reseller-Owned Customers" },
  resellers: { total: "Total Resellers", active: "Active Resellers", suspended: "Suspended Resellers" },
  vehicles: { total: "Total Vehicles", active: "Active Vehicles", with_gps: "Vehicles With Installed GPS",
    without_gps: "Vehicles Without GPS", unverified_history: "Vehicles Without Trusted History" },
  gps: { total: "Total GPS Devices", available: "Available GPS Devices", reserved: "Reserved GPS Devices",
    installed: "Installed GPS Devices", faulty: "Faulty GPS Devices", retired: "Retired GPS Devices",
    platform_stock: "Platform Stock", reseller_assigned: "Reseller-Assigned Stock",
    customer_allocated: "Customer-Allocated Stock", ready_available: "Ready and Available GPS Devices" },
};

export function statusPresentation(domain, value) {
  const [label, tone] = Object.hasOwn(statuses, domain) && Object.hasOwn(statuses[domain], value)
    ? statuses[domain][value] : ["Unknown", "neutral"];
  return { label, tone };
}

export function kpiLabel(domain, key) {
  return domain === "provisioning" ? statusPresentation(domain, key).label :
    Object.hasOwn(kpis, domain) && Object.hasOwn(kpis[domain], key) ? kpis[domain][key] : "Other";
}

export function formatCount(count, singular, plural = singular + "s", locale) {
  const category = new Intl.PluralRules(locale).select(count);
  return `${new Intl.NumberFormat(locale).format(count)} ${category === "one" ? singular : plural}`;
}

export function formatElapsedMinutes(value) {
  if (!Number.isSafeInteger(value) || value < 0) return "Unavailable";
  if (value === 0) return "0 min";
  const days = Math.floor(value / 1440);
  const hours = Math.floor((value % 1440) / 60);
  const minutes = value % 60;
  return [
    days ? `${days}d` : "",
    hours ? `${hours}h` : "",
    minutes ? (days || hours ? `${minutes}m` : `${minutes} min`) : "",
  ].filter(Boolean).join(" ");
}

export function formatTimestamp(value, { timeZone = APPLICATION_TIME_ZONE, locale, seconds = false } = {}) {
  // Calendar dates and offset-free strings belong to date-field workflows, not instant formatting.
  if (typeof value === "string" && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return "Unavailable";
  if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") return "Unavailable";
  const instant = new Date(value);
  if (!Number.isFinite(+instant)) return "Unavailable";
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone, year: "numeric", month: "short", day: "numeric", hour: seconds ? "2-digit" : "numeric",
    minute: "2-digit", second: seconds ? "2-digit" : undefined, timeZoneName: "short",
  }).formatToParts(instant);
  // Pakistan time is labelled PKT in the application (WC-15); other zones keep their standard name.
  return parts.map(({ type, value: part }) => type === "timeZoneName" && timeZone === APPLICATION_TIME_ZONE ? APPLICATION_TIME_LABEL : part).join("");
}

export function paginationDetails({ offset = 0, limit, total, hasMore, returned }) {
  const counted = Number.isSafeInteger(total) && total >= 0;
  const pages = counted ? Math.ceil(total / limit) : null;
  const page = Math.floor(offset / limit) + 1;
  const rows = counted ? Math.max(0, Math.min(limit, total - offset)) : returned;
  return {
    counted, page, pages, start: rows > 0 ? offset + 1 : null, end: rows > 0 ? offset + rows : null,
    canPrevious: offset > 0, canNext: counted ? offset + limit < total : Boolean(hasMore),
  };
}

// WC-15 (D-09): service uptime in words ("Up 3 days 4 h"); a missing or invalid value reads "Not reported".
export function formatUptime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "Not reported";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400), hours = Math.floor((total % 86400) / 3600), minutes = Math.floor((total % 3600) / 60);
  if (days) return `Up ${days} ${days === 1 ? "day" : "days"}${hours ? ` ${hours} h` : ""}`;
  if (hours) return `Up ${hours} h${minutes ? ` ${minutes} min` : ""}`;
  if (minutes) return `Up ${minutes} min`;
  return "Up less than a minute";
}
