// WC-07: the content of every workflow email, shared by the delivery workers and the Platform previews.
// Times are in Pakistan time (WC-D01). Values are escaped by the template, never here.
const { formatApplicationTime } = require("./application-time");

const words = value => String(value || "").replaceAll("_", " ");
const sentence = value => { const text = words(value); return text.charAt(0).toUpperCase() + text.slice(1); };

function alertEmail(recipient) {
  const brand = recipient.display_name || "SNA Fleet";
  return {
    subject: `${brand} alert`,
    template: {
      preheader: `${sentence(recipient.type)} at ${formatApplicationTime(recipient.occurred_at)}`,
      heading: `${sentence(recipient.type)} alert`,
      paragraphs: ["An alert was recorded for one of your vehicles.", `Sign in to ${brand} to see authorized details.`],
      facts: [["Alert", sentence(recipient.type)], ["Time", formatApplicationTime(recipient.occurred_at)]],
      note: "You receive this email because email alerts are turned on for your account.",
    },
  };
}

function companyInvitationEmail(recipient, link) {
  const brand = recipient.brand_name || "SNA Fleet Management";
  return {
    subject: `Activate your ${brand} account`,
    template: {
      preheader: `Activate your ${brand} account`,
      heading: `Activate your ${brand} account`,
      paragraphs: [`Hello ${recipient.full_name},`,
        `You have been invited to ${recipient.role === "tenant_admin" ? "administer" : "access"} ${recipient.name} in ${brand}. Open the link and choose a password to activate your account.`],
      facts: [["Invitation expires", formatApplicationTime(recipient.expires_at)]],
      action: { label: "Activate Account", url: link },
      note: "This one-time invitation can be used once. If you did not expect it, you can ignore this email.",
    },
  };
}

function resellerInvitationEmail(recipient, link) {
  return {
    subject: `Activate your ${recipient.display_name} reseller account`,
    template: {
      preheader: `Activate your ${recipient.display_name} reseller workspace`,
      heading: `Activate your ${recipient.display_name} reseller workspace`,
      paragraphs: [`Hello ${recipient.full_name},`, `Activate your ${recipient.display_name} reseller workspace and choose a password.`],
      facts: [["Link expires", formatApplicationTime(recipient.expires_at)]],
      action: { label: "Activate Workspace", url: link },
      note: "This one-time link can be used once. If you did not expect it, you can ignore this email.",
    },
  };
}

// Synthetic examples for previews. No real customer, token or address is used.
const PREVIEW_AT = new Date("2026-12-21T19:30:00Z");
// Each preview takes the selected reseller brand name (null for SNA) and passes it through the same field the delivery
// worker fills from the database, so a branded preview shows the subject and wording a branded customer receives.
const PREVIEWS = {
  alert: (brandName = null) => alertEmail({ type: "overspeed", occurred_at: PREVIEW_AT, display_name: brandName }),
  company_invitation: (brandName = null) => companyInvitationEmail({ full_name: "Ayesha Khan", role: "tenant_admin", name: "Example Logistics",
    brand_name: brandName, expires_at: new Date("2026-12-28T19:30:00Z") },
    `https://fleet.example.invalid/${brandName ? "r/example/" : ""}accept-invitation#token=preview`),
  reseller_invitation: (brandName = null) => resellerInvitationEmail({ full_name: "Bilal Ahmed", display_name: brandName || "Example Reseller",
    expires_at: new Date("2026-12-28T19:30:00Z") }, "https://fleet.example.invalid/r/example/activate-admin#token=preview"),
};

module.exports = { alertEmail, companyInvitationEmail, resellerInvitationEmail, PREVIEWS };
