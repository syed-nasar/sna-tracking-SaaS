// Batch F: validates a production environment before deployment, without printing any value.
// Usage: node src/scripts/check-production-config.js --env-file /etc/sna-fleet/backend.env
//        (without --env-file it checks the current process environment).
// Exit 0: no errors (warnings may remain). Exit 1: at least one error. Exit 2: the file cannot be read.
const fs = require("fs");
const { parseTrustProxy } = require("../config/trust-proxy");

const present = value => typeof value === "string" && value.trim() !== "";
const integer = (value, min, max) => /^\d+$/.test(String(value)) && Number(value) >= min && Number(value) <= max;
const PLACEHOLDER = /change|replace|placeholder|example|secret|password|todo|xxx/i;

function url(value, protocols) {
  try { const parsed = new URL(value); return protocols.includes(parsed.protocol) ? parsed : null; } catch { return null; }
}

function validate(env) {
  const errors = [];
  const warnings = [];
  const error = (name, text) => errors.push(`${name}: ${text}`);
  const warn = (name, text) => warnings.push(`${name}: ${text}`);

  if (env.NODE_ENV !== "production") error("NODE_ENV", "must be production.");
  if (present(env.PORT) && !integer(env.PORT, 1, 65535)) error("PORT", "must be a port number.");

  const jwt = env.JWT_SECRET ?? "";
  if (jwt.length < 32) error("JWT_SECRET", "must be at least 32 characters of random data.");
  else if (PLACEHOLDER.test(jwt) || new Set(jwt).size < 10) error("JWT_SECRET", "looks like a placeholder; generate a random value.");
  if (present(env.JWT_EXPIRES_IN) && !/^\d+[smhd]?$/.test(env.JWT_EXPIRES_IN)) error("JWT_EXPIRES_IN", "must be a duration such as 1h.");

  for (const name of ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"]) if (!present(env[name])) error(name, "is required.");
  if (present(env.DB_PASSWORD) && PLACEHOLDER.test(env.DB_PASSWORD) && env.DB_PASSWORD.length < 20) error("DB_PASSWORD", "looks like a placeholder.");
  if (present(env.DB_PORT) && !integer(env.DB_PORT, 1, 65535)) error("DB_PORT", "must be a port number.");

  if (!url(env.TRACCAR_BASE_URL, ["http:", "https:"])) error("TRACCAR_BASE_URL", "must be an http(s) URL.");
  for (const name of ["TRACCAR_EMAIL", "TRACCAR_PASSWORD"]) if (!present(env[name])) error(name, "is required.");

  const frontend = url(env.PUBLIC_FRONTEND_URL, ["https:"]);
  if (!frontend) error("PUBLIC_FRONTEND_URL", "must be the public https URL of the web application.");
  else if (frontend.search || frontend.hash) error("PUBLIC_FRONTEND_URL", "must not carry a query or fragment.");

  try {
    if (!parseTrustProxy(env.TRUST_PROXY)) warn("TRUST_PROXY", "unset: behind a reverse proxy every client shares one IP-based rate limit (AWS-PUB-03).");
  } catch (problem) { error("TRUST_PROXY", problem.message.replace(/^TRUST_PROXY /, "")); }

  if (env.ALLOW_DEV_INVITATION_TOKEN === "true") error("ALLOW_DEV_INVITATION_TOKEN", "must not be enabled in production.");
  if (env.ALLOW_MANUAL_INVITATION_TOKEN === "true") warn("ALLOW_MANUAL_INVITATION_TOKEN", "invitation tokens are shown to operators; use only without email delivery.");

  // WC-07: EMAIL_DELIVERY_MODE is disabled, simulated or smtp. Simulated mode never sends and must not reach production.
  const mode = (env.EMAIL_DELIVERY_MODE ?? "").trim().toLowerCase();
  if (mode && !["disabled", "simulated", "smtp"].includes(mode)) error("EMAIL_DELIVERY_MODE", "must be disabled, simulated or smtp.");
  if (mode === "simulated") warn("EMAIL_DELIVERY_MODE", "simulated: messages are built but never delivered; use only for demonstrations.");
  if (present(env.EMAIL_RATE_LIMIT_PER_MINUTE) && !integer(env.EMAIL_RATE_LIMIT_PER_MINUTE, 1, 600)) error("EMAIL_RATE_LIMIT_PER_MINUTE", "must be a whole number from 1 to 600.");
  const smtp = mode === "smtp" || (mode !== "disabled" && mode !== "simulated" && ["ALERT_SMTP_HOST", "ALERT_SMTP_USER", "ALERT_SMTP_PASSWORD", "ALERT_SMTP_FROM"].some(name => present(env[name])));
  if (smtp) {
    if (!present(env.ALERT_SMTP_HOST)) error("ALERT_SMTP_HOST", "is required when email is configured.");
    if (!present(env.ALERT_SMTP_FROM)) error("ALERT_SMTP_FROM", "is required when email is configured.");
    if (present(env.ALERT_SMTP_PORT) && !integer(env.ALERT_SMTP_PORT, 1, 65535)) error("ALERT_SMTP_PORT", "must be a port number.");
    if (present(env.ALERT_SMTP_USER) !== present(env.ALERT_SMTP_PASSWORD)) error("ALERT_SMTP_USER", "and ALERT_SMTP_PASSWORD must be set together.");
    if (!/^[0-9a-f]{64}$/i.test(env.INVITATION_EMAIL_KEY ?? "")) error("INVITATION_EMAIL_KEY", "must be 64 hexadecimal characters when email is configured.");
  } else if (mode !== "simulated") {
    warn("ALERT_SMTP_HOST", "email is not configured: alerts and invitations are not emailed (SMTP-DEMO-01 pending).");
  }
  if (present(env.INVITATION_EMAIL_KEY) && !/^[0-9a-f]{64}$/i.test(env.INVITATION_EMAIL_KEY)) error("INVITATION_EMAIL_KEY", "must be 64 hexadecimal characters.");

  if (!present(env.ALERT_FORWARD_TOKEN)) warn("ALERT_FORWARD_TOKEN", "unset: Traccar event forwarding is refused and the alert worker is off.");
  else if (env.ALERT_FORWARD_TOKEN.length < 32) error("ALERT_FORWARD_TOKEN", "must be at least 32 characters; shorter tokens disable forwarding.");

  const commands = env.VEHICLE_COMMANDS_MODE ?? "disabled";
  if (!["disabled", "simulated"].includes(commands)) error("VEHICLE_COMMANDS_MODE", "must be disabled or simulated; real command transmission does not exist.");
  else if (commands === "simulated") warn("VEHICLE_COMMANDS_MODE", "simulated: customers see simulated command outcomes. Use only for demonstrations.");
  if (env.GPS_DIAGNOSTICS_PROVIDER === "mock") warn("GPS_DIAGNOSTICS_PROVIDER", "mock: diagnostic captures are synthetic. Use only for demonstrations.");
  if (env.REPORTS_FLEET_DAY === "enabled") warn("REPORTS_FLEET_DAY", "enabled before the Traccar provider-load measurement.");
  if (present(env.BILLING_AUTO_DRAFT_ACTOR_ID) && !integer(env.BILLING_AUTO_DRAFT_ACTOR_ID, 1, Number.MAX_SAFE_INTEGER)) error("BILLING_AUTO_DRAFT_ACTOR_ID", "must be a platform administrator ID.");
  else if (present(env.BILLING_AUTO_DRAFT_ACTOR_ID)) warn("BILLING_AUTO_DRAFT_ACTOR_ID", "automatic draft invoices are enabled; confirm commercial authorization.");

  return { errors, warnings };
}

function readEnvFile(file) {
  const dotenv = require("dotenv");
  return dotenv.parse(fs.readFileSync(file));
}

if (require.main === module) {
  const index = process.argv.indexOf("--env-file");
  let env = process.env;
  if (index > -1) {
    try { env = readEnvFile(process.argv[index + 1]); } catch {
      console.error("The environment file cannot be read.");
      process.exit(2);
    }
  }
  const { errors, warnings } = validate(env);
  for (const line of errors) console.log(`ERROR   ${line}`);
  for (const line of warnings) console.log(`WARNING ${line}`);
  console.log(errors.length ? `Production configuration: ${errors.length} error(s).` : "Production configuration: no errors.");
  process.exitCode = errors.length ? 1 : 0;
}

module.exports = { validate };
