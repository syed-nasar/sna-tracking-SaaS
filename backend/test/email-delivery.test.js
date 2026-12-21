const test = require("node:test");
const assert = require("node:assert/strict");

const KEYS = ["EMAIL_DELIVERY_MODE", "ALERT_SMTP_HOST", "ALERT_SMTP_FROM", "ALERT_SMTP_PORT", "ALERT_SMTP_USER", "ALERT_SMTP_PASSWORD", "EMAIL_RATE_LIMIT_PER_MINUTE"];
function withEnv(values, run) {
  const saved = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, values);
  const restore = () => { for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } };
  let result;
  try { result = run(); } catch (error) { restore(); throw error; }
  if (result && typeof result.then === "function") return result.finally(restore);
  restore();
  return result;
}
const mail = require("../src/services/mail");
const { renderEmail, contrastText } = require("../src/services/email-templates");
const content = require("../src/services/email-content");

test("WC-07: delivery modes and configuration validation", () => {
  withEnv({}, () => { assert.equal(mail.emailMode(), "disabled"); assert.equal(mail.smtpEnabled(), false); });
  withEnv({ ALERT_SMTP_HOST: "relay.invalid", ALERT_SMTP_FROM: "SNA Fleet <alerts@sna.invalid>" }, () => {
    assert.equal(mail.emailMode(), "smtp", "configured SMTP keeps the earlier behaviour");
    assert.equal(mail.smtpEnabled(), true);
    assert.equal(mail.emailStatus().realDelivery, true);
  });
  withEnv({ EMAIL_DELIVERY_MODE: "smtp", ALERT_SMTP_HOST: "relay.invalid", ALERT_SMTP_FROM: "nobody", ALERT_SMTP_PORT: "99999", ALERT_SMTP_USER: "u" }, () => {
    assert.equal(mail.smtpEnabled(), false);
    assert.equal(mail.emailIssues().length, 3);
    assert.ok(!JSON.stringify(mail.emailStatus()).includes("relay.invalid"), "status never exposes the relay host");
  });
  withEnv({ EMAIL_DELIVERY_MODE: "simulated" }, () => {
    assert.equal(mail.smtpEnabled(), true);
    assert.equal(mail.emailStatus().realDelivery, false);
    assert.match(mail.senderAddress(), /sna-fleet\.invalid/);
  });
  withEnv({ EMAIL_DELIVERY_MODE: "smtp", ALERT_SMTP_HOST: "relay.invalid", ALERT_SMTP_FROM: "a@b.invalid", EMAIL_DELIVERY_MODE_X: "1" }, () => assert.equal(mail.emailMode(), "smtp"));
  withEnv({ EMAIL_DELIVERY_MODE: "brevo" }, () => { assert.equal(mail.emailMode(), "invalid"); assert.equal(mail.smtpEnabled(), false); });
  withEnv({ EMAIL_RATE_LIMIT_PER_MINUTE: "0" }, () => assert.ok(mail.emailIssues().some(issue => issue.startsWith("EMAIL_RATE_LIMIT"))));
});

test("WC-07: simulated transport builds messages, redacts tokens, never connects, and rate limits", async () => {
  await withEnv({ EMAIL_DELIVERY_MODE: "simulated", EMAIL_RATE_LIMIT_PER_MINUTE: "2" }, async () => {
    mail.resetForTests();
    const transport = mail.transport();
    const message = content.companyInvitationEmail({ full_name: "Test User", role: "viewer", name: "Fixture Co", expires_at: new Date("2026-12-21T19:30:00Z") },
      "https://fleet.example.invalid/accept-invitation#token=SECRET_TOKEN_VALUE");
    const { html, text } = renderEmail(message.template, {});
    const info = await transport.sendMail({ to: "user@example.invalid", subject: message.subject, html, text, messageId: "<m1@sna-fleet.local>" });
    assert.equal(info.simulated, true);
    const [stored] = mail.simulatedMessages();
    assert.ok(!JSON.stringify(stored).includes("SECRET_TOKEN_VALUE"));
    assert.match(stored.text, /token=\[redacted\]/);
    await transport.sendMail({ to: "user@example.invalid", subject: "two", text: "two" });
    await assert.rejects(transport.sendMail({ to: "user@example.invalid", subject: "three", text: "three" }), error => error.responseCode === 421);
    assert.equal(mail.deliveryFailure({ responseCode: 421 }, 1), "pending", "a rate-limited message is retried later");
    mail.resetForTests();
  });
});

test("WC-07: templates escape content, keep text and HTML in step, and use Pakistan time", () => {
  const { html, text } = renderEmail({ heading: "Hello <script>alert(1)</script>", paragraphs: ["A & B \"quoted\""],
    facts: [["Time", "22 Dec 2026, 00:30 PKT (GMT+5)"]], action: { label: "Open", url: "javascript:alert(1)" } },
  { name: "Brand <b>", primaryColor: "#f5f5f5", supportEmail: "help@example.invalid" });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("Hello &lt;script&gt;"));
  assert.ok(html.includes("A &amp; B &quot;quoted&quot;"));
  assert.ok(!html.includes("javascript:"), "unsafe links are dropped");
  assert.ok(html.includes("Brand &lt;b&gt;"));
  assert.match(html, /<meta name="viewport"/);
  assert.match(text, /^Hello <script>alert\(1\)<\/script>\n/, "plain text is not HTML-escaped");
  assert.match(text, /Support: help@example\.invalid/);
  assert.equal(contrastText("#f5f5f5"), "#111827");
  assert.equal(contrastText("#1d4ed8"), "#ffffff");
  const alert = content.alertEmail({ type: "geofence_exit", occurred_at: new Date("2026-12-21T19:30:00Z"), display_name: "Track Nova" });
  assert.equal(alert.subject, "Track Nova alert");
  const rendered = renderEmail(alert.template, {});
  assert.match(rendered.text, /Time: 22 Dec 2026, 00:30 PKT \(GMT\+5\)/);
  assert.match(rendered.text, /Geofence exit alert/);
  for (const build of Object.values(content.PREVIEWS)) {
    const preview = build();
    const out = renderEmail(preview.template, {});
    assert.ok(out.html.includes("PKT (GMT+5)") && out.text.includes("PKT (GMT+5)"));
    assert.ok(!/UTC/.test(out.text));
  }
  // A branded preview carries the reseller name in the subject and wording, exactly as branded delivery does.
  for (const [kind, build] of Object.entries(content.PREVIEWS)) {
    const branded = build("TrackNova Systems");
    assert.match(branded.subject, /TrackNova Systems/, kind + " subject");
    const out = renderEmail(branded.template, { name: "TrackNova Systems" });
    assert.ok(!out.text.includes("SNA Fleet"), kind + " has no SNA wording when branded");
    assert.doesNotMatch(build().subject, /TrackNova/, kind + " default preview is unbranded");
  }
  assert.match(content.PREVIEWS.company_invitation("TrackNova Systems").template.action.url, /\/r\/example\/accept-invitation/);
});
