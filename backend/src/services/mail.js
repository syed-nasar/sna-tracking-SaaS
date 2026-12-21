const nodemailer = require("nodemailer");

// WC-07: email provider abstraction. EMAIL_DELIVERY_MODE selects the transport:
//   disabled  - nothing is queued or sent (the default when SMTP is not configured);
//   simulated - messages are fully built (HTML, text, attachments) but never leave the process: they are kept in
//               a small in-memory list with activation tokens redacted, for previews and demos;
//   smtp      - the configured SMTP relay (ALERT_SMTP_*). Unset mode with SMTP configured keeps the earlier behaviour.
// No provider account, DNS record or paid service is involved in disabled or simulated mode.
const MODES = new Set(["disabled", "simulated", "smtp"]);
const SIMULATED_FROM = "SNA Fleet <no-reply@sna-fleet.invalid>";
const SIMULATED_LIMIT = 50;
const simulated = [];
let windowStart = 0;
let windowCount = 0;

function rateLimit() {
  const value = Number(process.env.EMAIL_RATE_LIMIT_PER_MINUTE || 30);
  return Number.isInteger(value) && value >= 1 && value <= 600 ? value : 30;
}

function emailMode() {
  const configured = (process.env.EMAIL_DELIVERY_MODE || "").trim().toLowerCase();
  if (!configured) return process.env.ALERT_SMTP_HOST && process.env.ALERT_SMTP_FROM ? "smtp" : "disabled";
  return MODES.has(configured) ? configured : "invalid";
}

function emailIssues() {
  const issues = [];
  const mode = emailMode();
  if (mode === "invalid") issues.push("EMAIL_DELIVERY_MODE must be disabled, simulated or smtp.");
  if (mode === "smtp") {
    if (!process.env.ALERT_SMTP_HOST) issues.push("ALERT_SMTP_HOST is required for SMTP delivery.");
    if (!/^(?:[^<>]*<[^\s,@<>]+@[^\s,@<>]+>|[^\s,@<>]+@[^\s,@<>]+)$/.test(process.env.ALERT_SMTP_FROM || "")) issues.push("ALERT_SMTP_FROM must be a sender address.");
    const port = process.env.ALERT_SMTP_PORT;
    if (port && !(Number.isInteger(Number(port)) && Number(port) > 0 && Number(port) < 65536)) issues.push("ALERT_SMTP_PORT must be a TCP port.");
    if (process.env.ALERT_SMTP_USER && !process.env.ALERT_SMTP_PASSWORD) issues.push("ALERT_SMTP_PASSWORD is required with ALERT_SMTP_USER.");
  }
  if (process.env.EMAIL_RATE_LIMIT_PER_MINUTE && rateLimit() !== Number(process.env.EMAIL_RATE_LIMIT_PER_MINUTE)) {
    issues.push("EMAIL_RATE_LIMIT_PER_MINUTE must be a whole number from 1 to 600.");
  }
  return issues;
}

// True when the outbox workers should run: SMTP correctly configured, or simulation.
function smtpEnabled() {
  const mode = emailMode();
  return (mode === "smtp" && emailIssues().length === 0) || mode === "simulated";
}

function senderAddress() {
  return emailMode() === "simulated" ? process.env.ALERT_SMTP_FROM || SIMULATED_FROM : process.env.ALERT_SMTP_FROM;
}

// Status for administrators: never includes host credentials or passwords.
function emailStatus() {
  const mode = emailMode();
  return { mode, ready: smtpEnabled(), issues: emailIssues(), rateLimitPerMinute: rateLimit(),
    simulatedMessages: mode === "simulated" ? simulated.length : 0, realDelivery: mode === "smtp" && smtpEnabled() };
}

// A full minute-window limiter shared by every outbox in this process. An exceeded limit is a temporary
// (4xx) failure, so the outbox retries it later with back-off instead of dropping the message.
function takeSendSlot(now = Date.now()) {
  if (now - windowStart >= 60_000) { windowStart = now; windowCount = 0; }
  if (windowCount >= rateLimit()) {
    const error = new Error("Email rate limit reached");
    error.responseCode = 421;
    throw error;
  }
  windowCount += 1;
}

const redact = value => typeof value === "string"
  ? value.replace(/([#?&]token=)[^&\s"'<]+/g, "$1[redacted]") : value;

function simulatedTransport() {
  const builder = nodemailer.createTransport({ jsonTransport: true });
  return {
    async sendMail(message) {
      takeSendSlot();
      const info = await builder.sendMail({ ...message, from: message.from || SIMULATED_FROM });
      const built = JSON.parse(info.message);
      simulated.unshift({ at: new Date().toISOString(), messageId: built.messageId, to: built.to?.map(a => a.address) ?? [],
        subject: built.subject, text: redact(built.text), html: redact(built.html),
        attachments: (built.attachments || []).map(a => ({ filename: a.filename, contentType: a.contentType })) });
      simulated.length = Math.min(simulated.length, SIMULATED_LIMIT);
      return { messageId: built.messageId, simulated: true };
    },
  };
}

function transport() {
  if (emailMode() === "simulated") return simulatedTransport();
  const secure = process.env.ALERT_SMTP_SECURE === "true";
  const smtp = nodemailer.createTransport({
    host: process.env.ALERT_SMTP_HOST,
    port: Number(process.env.ALERT_SMTP_PORT || (secure ? 465 : 587)),
    secure,
    requireTLS: !secure,
    auth: process.env.ALERT_SMTP_USER ? {
      user: process.env.ALERT_SMTP_USER, pass: process.env.ALERT_SMTP_PASSWORD,
    } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  });
  return { sendMail: async message => { takeSendSlot(); return smtp.sendMail(message); } };
}

function simulatedMessages() {
  return simulated.map(entry => ({ ...entry }));
}

function deliveryFailure(error, attempts) {
  const retryable = (error.responseCode >= 400 && error.responseCode < 500) ||
    ["CONN", "EHLO", "HELO", "STARTTLS"].includes(error.command);
  return retryable ? (attempts < 5 ? "pending" : "failed")
    : (error.responseCode >= 500 ? "failed" : "uncertain");
}

function resetForTests() {
  simulated.length = 0; windowStart = 0; windowCount = 0;
}

module.exports = { smtpEnabled, transport, deliveryFailure, emailMode, emailIssues, emailStatus, senderAddress,
  simulatedMessages, takeSendSlot, redact, resetForTests };
