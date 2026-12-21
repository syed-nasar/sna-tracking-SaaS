// WC-07: responsive, branded email templates with a plain-text alternative. Every dynamic value is escaped;
// links must be absolute https (or http on localhost in development) and are rendered as text too.
// Times are formatted by the caller in Pakistan time (formatApplicationTime).
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => entities[ch]);
const DEFAULT_BRAND = { name: "SNA Fleet Management", primaryColor: "#1d4ed8", supportEmail: null, supportPhone: null, logo: false };

function safeColor(value, fallback) {
  return /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : fallback;
}

// Relative luminance contrast, so a light brand colour still gets readable button text.
function contrastText(hex) {
  const channel = index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return (1.05) / (luminance + 0.05) >= 4.5 ? "#ffffff" : "#111827";
}

function safeLink(value) {
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" || (url.protocol === "http:" && local) ? url.href : null;
  } catch { return null; }
}

// content: { preheader, heading, paragraphs: [string], facts: [[label, value]], action: { label, url }, note }
function renderEmail(content, brandInput = {}) {
  const brand = { ...DEFAULT_BRAND, ...Object.fromEntries(Object.entries(brandInput).filter(([, v]) => v != null && v !== "")) };
  const color = safeColor(brand.primaryColor, DEFAULT_BRAND.primaryColor);
  const buttonText = contrastText(color);
  const link = content.action ? safeLink(content.action.url) : null;
  const paragraphs = (content.paragraphs || []).filter(Boolean);
  const facts = (content.facts || []).filter(([, value]) => value != null && value !== "");
  const support = [brand.supportEmail, brand.supportPhone].filter(Boolean);

  const text = [
    content.heading, "",
    ...paragraphs.flatMap(p => [p, ""]),
    ...facts.map(([label, value]) => `${label}: ${value}`), ...(facts.length ? [""] : []),
    ...(link ? [`${content.action.label}: ${link}`, ""] : []),
    ...(content.note ? [content.note, ""] : []),
    "—", brand.name, ...(support.length ? [`Support: ${support.join(" · ")}`] : []),
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${escape(content.heading)}</title>
<style>@media (max-width:600px){.card{width:100%!important;border-radius:0!important}.pad{padding:20px!important}}
@media (prefers-color-scheme:dark){.body{background:#0f172a!important}.card{background:#111827!important;color:#e5e7eb!important}.muted{color:#9ca3af!important}}</style></head>
<body class="body" style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<span style="display:none;max-height:0;overflow:hidden">${escape(content.preheader || content.heading)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 8px">
<table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:${color};height:6px;line-height:6px;font-size:0">&nbsp;</td></tr>
<tr><td class="pad" style="padding:28px 32px 8px">${brand.logo ? `<img src="cid:sna-brand-logo" alt="${escape(brand.name)}" width="120" style="display:block;max-width:120px;height:auto;margin-bottom:16px">` : `<p style="margin:0 0 16px;font-weight:bold;font-size:16px">${escape(brand.name)}</p>`}
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escape(content.heading)}</h1>
${paragraphs.map(p => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55">${escape(p)}</p>`).join("\n")}
${facts.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;font-size:14px">${facts.map(([label, value]) => `<tr><td class="muted" style="padding:4px 16px 4px 0;color:#6b7280;vertical-align:top">${escape(label)}</td><td style="padding:4px 0;font-weight:bold">${escape(value)}</td></tr>`).join("")}</table>` : ""}
${link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="border-radius:8px;background:${color}"><a href="${escape(link)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:bold;color:${buttonText};text-decoration:none">${escape(content.action.label)}</a></td></tr></table>
<p class="muted" style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all">If the button does not work, copy this link into your browser:<br>${escape(link)}</p>` : ""}
${content.note ? `<p class="muted" style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#6b7280">${escape(content.note)}</p>` : ""}
</td></tr>
<tr><td class="pad muted" style="padding:16px 32px 28px;font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb">${escape(brand.name)}${support.length ? `<br>Support: ${support.map(escape).join(" · ")}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  return { html, text };
}

module.exports = { renderEmail, escape, safeLink, contrastText };
