const pool = require("../config/db");
const { renderEmail } = require("./email-templates");

// WC-07 / WC-08: the reseller's brand (name, colour, support contacts, logo) is applied to customer email.
async function emailBrand(resellerId, db = pool) {
  if (!resellerId) return { brand: {}, logo: null };
  const { rows: [reseller] } = await db.query(
    "SELECT display_name,primary_color,support_email,support_phone FROM resellers WHERE id=$1", [resellerId]);
  const { rows: [asset] } = await db.query("SELECT png FROM reseller_brand_assets WHERE reseller_id=$1 AND kind='logo'", [resellerId]);
  return {
    brand: { name: reseller?.display_name, primaryColor: reseller?.primary_color, supportEmail: reseller?.support_email,
      supportPhone: reseller?.support_phone, logo: Boolean(asset) },
    logo: asset ? { filename: "brand.png", content: asset.png, contentType: "image/png", cid: "sna-brand-logo" } : null,
  };
}

async function brandedMessage(resellerId, message, db = pool) {
  const { template, ...rest } = message;
  const { brand, logo } = await emailBrand(resellerId, db);
  const { html, text } = renderEmail(template, brand);
  return { ...rest, text, html, attachments: logo ? [logo] : [] };
}

// `message.template` holds the structured content (see email-templates.js); text and HTML are both rendered
// from it so the two never disagree.
async function sendBranded(mail, resellerId, message) {
  await mail.sendMail(await brandedMessage(resellerId, message));
}

module.exports = { sendBranded, brandedMessage, emailBrand };
