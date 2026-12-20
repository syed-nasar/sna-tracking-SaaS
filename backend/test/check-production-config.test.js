const test = require("node:test");
const assert = require("node:assert/strict");
const { validate } = require("../src/scripts/check-production-config");

// Synthetic values for tests only.
const good = () => ({
  NODE_ENV: "production", PORT: "3000", JWT_SECRET: "q8Vt2LmZ4rN7xK1pW9sD3fG6hJ0bC5yA",
  DB_HOST: "127.0.0.1", DB_PORT: "5432", DB_NAME: "sna_fleet", DB_USER: "sna_app", DB_PASSWORD: "u7Rk2Qp9Lw4Zx1Mv6Tn3",
  TRACCAR_BASE_URL: "http://127.0.0.1:8082", TRACCAR_EMAIL: "service@sna.invalid", TRACCAR_PASSWORD: "t5Gh8Jk2Lm",
  PUBLIC_FRONTEND_URL: "https://fleet.sna.invalid", TRUST_PROXY: "loopback",
  ALERT_FORWARD_TOKEN: "f3Kd8Lp2Qw9Zx4Mv7Tn1Rb6Yc5Hs0Ja2",
});

test("a complete production configuration has no errors", () => {
  const { errors, warnings } = validate(good());
  assert.deepEqual(errors, []);
  assert.ok(warnings.some(line => line.startsWith("ALERT_SMTP_HOST")), "missing email is reported as a warning");
});

test("refuses development settings and placeholders", () => {
  const cases = [
    [{ NODE_ENV: "development" }, "NODE_ENV"],
    [{ JWT_SECRET: "short" }, "JWT_SECRET"],
    [{ JWT_SECRET: "change-this-secret-value-before-deploying" }, "JWT_SECRET"],
    [{ JWT_SECRET: "a".repeat(40) }, "JWT_SECRET"],
    [{ DB_PASSWORD: "" }, "DB_PASSWORD"],
    [{ DB_PASSWORD: "changeme" }, "DB_PASSWORD"],
    [{ PUBLIC_FRONTEND_URL: "http://fleet.sna.invalid" }, "PUBLIC_FRONTEND_URL"],
    [{ TRACCAR_BASE_URL: "not a url" }, "TRACCAR_BASE_URL"],
    [{ TRUST_PROXY: "true" }, "TRUST_PROXY"],
    [{ ALLOW_DEV_INVITATION_TOKEN: "true" }, "ALLOW_DEV_INVITATION_TOKEN"],
    [{ VEHICLE_COMMANDS_MODE: "traccar" }, "VEHICLE_COMMANDS_MODE"],
    [{ ALERT_FORWARD_TOKEN: "too-short" }, "ALERT_FORWARD_TOKEN"],
    [{ ALERT_SMTP_HOST: "smtp-relay.invalid", ALERT_SMTP_FROM: "alerts@sna.invalid" }, "INVITATION_EMAIL_KEY"],
    [{ ALERT_SMTP_HOST: "smtp-relay.invalid", ALERT_SMTP_FROM: "a@sna.invalid", ALERT_SMTP_USER: "u", INVITATION_EMAIL_KEY: "ab".repeat(32) }, "ALERT_SMTP_USER"],
    [{ BILLING_AUTO_DRAFT_ACTOR_ID: "admin" }, "BILLING_AUTO_DRAFT_ACTOR_ID"],
  ];
  for (const [change, name] of cases) {
    const { errors } = validate({ ...good(), ...change });
    assert.ok(errors.some(line => line.startsWith(name + ":")), `${name} for ${JSON.stringify(Object.keys(change))}: ${errors}`);
  }
});

test("demonstration modes are warnings, not errors", () => {
  const { errors, warnings } = validate({ ...good(), VEHICLE_COMMANDS_MODE: "simulated", GPS_DIAGNOSTICS_PROVIDER: "mock", REPORTS_FLEET_DAY: "enabled" });
  assert.deepEqual(errors, []);
  for (const name of ["VEHICLE_COMMANDS_MODE", "GPS_DIAGNOSTICS_PROVIDER", "REPORTS_FLEET_DAY"]) assert.ok(warnings.some(line => line.startsWith(name)), name);
});

test("messages never contain configured values", () => {
  const env = { ...good(), JWT_SECRET: "change-this-secret-value-before-deploying", DB_PASSWORD: "changeme" };
  const { errors, warnings } = validate(env);
  for (const line of [...errors, ...warnings]) for (const value of [env.JWT_SECRET, env.DB_PASSWORD, env.TRACCAR_PASSWORD]) assert.ok(!line.includes(value), line);
});
