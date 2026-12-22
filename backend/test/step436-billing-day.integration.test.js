// Step 43.6 D-24 (DEF-436-01): billing payment dates and overdue status follow the Asia/Karachi day.
// Disposable PostgreSQL only. Applies migrations through 041, shows the defect when the clock is inside
// 00:00-05:00 PKT, then applies 042 and verifies the boundary under several session time zones.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ZONES = ["UTC", "Asia/Karachi", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"];

test("D-24 billing business day over disposable PostgreSQL", { skip: process.env.STEP436_BILLING_DB !== "1" }, async t => {
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.notEqual(process.env.DB_PORT, "5432");
  assert.notEqual(process.env.DB_PORT, "5433");
  assert.match(process.env.DB_NAME ?? "", /^step436_billing_[a-z0-9_]+$/);
  const pool = require("../src/config/db");
  t.after(() => pool.end());
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  assert.equal((await one("SELECT to_regclass('public.tenants') AS present")).present, null);
  const directory = path.join(__dirname, "../database");
  const files = fs.readdirSync(directory).filter(name => /^\d{3}.*\.sql$/.test(name) && !name.startsWith("002")).sort();
  const fix = "042_billing_karachi_day.sql";
  assert.ok(files.includes(fix));
  for (const name of files.filter(name => name < fix)) await pool.query(fs.readFileSync(path.join(directory, name), "utf8"));

  const admin = await one("INSERT INTO platform_admins(full_name,email,password_hash) VALUES ('Admin','admin@example.test','unused') RETURNING id");
  const tenant = await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Billing Fixture','billing-fixture','business') RETURNING id");
  let sequence = 0;
  // An issued manual invoice of 100 PKR: draft, one line, then issue (lines freeze after issue).
  const invoice = async (issuedOn, dueOn) => {
    sequence += 1;
    const row = await one(`INSERT INTO billing_invoices(tenant_id,request_key,currency,created_by) VALUES ($1,$2,'PKR',$3) RETURNING id`,
      [tenant.id, "fixture-" + sequence, admin.id]);
    await pool.query("INSERT INTO billing_invoice_lines(invoice_id,kind,description,quantity,unit_price) VALUES ($1,'adjustment','Fixture',1,100)", [row.id]);
    await pool.query("UPDATE billing_invoices SET invoice_number=$2, issued_on=$3, due_on=$4 WHERE id=$1", [row.id, "INV-" + sequence, issuedOn, dueOn]);
    return row.id;
  };
  const pay = (client, invoiceId, paidOn, amount = 10) => client.query(`INSERT INTO billing_payments(invoice_id,tenant_id,currency,amount,paid_on,method,request_key,recorded_by)
    VALUES ($1,$2,'PKR',$3,$4,'cash',$5,$6)`, [invoiceId, tenant.id, amount, paidOn, "pay-" + (sequence += 1), admin.id]);
  const status = async (client, invoiceId) => (await client.query("SELECT status FROM billing_invoice_balances WHERE id=$1", [invoiceId])).rows[0].status;
  const days = async client => (await client.query(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS karachi,
      ((now() AT TIME ZONE 'Asia/Karachi')::date - 1)::text AS yesterday, ((now() AT TIME ZONE 'Asia/Karachi')::date + 1)::text AS tomorrow,
      (now() AT TIME ZONE 'UTC')::date::text AS utc`)).rows[0];
  const columns = async () => (await pool.query(`SELECT attname, format_type(atttypid, atttypmod) AS type FROM pg_attribute
      WHERE attrelid='public.billing_invoice_balances'::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum`)).rows;

  const before = await days(pool);
  const boundary = before.karachi !== before.utc;
  t.diagnostic(`Karachi day ${before.karachi}, UTC day ${before.utc}: ${boundary ? "inside" : "outside"} the 00:00-05:00 PKT window`);
  const columnsBefore = await columns();

  await t.test("before 042: the UTC rules disagree with the Karachi day inside the window", { skip: !boundary && "clock outside 00:00-05:00 PKT" }, async () => {
    const id = await invoice(before.yesterday, before.yesterday);
    await assert.rejects(pay(pool, id, before.karachi), error => error.code === "23514");
    assert.equal(await status(pool, id), "issued", "an invoice due on the Karachi yesterday is not yet overdue under UTC");
  });

  const sql = fs.readFileSync(path.join(directory, fix), "utf8");
  await pool.query(sql);
  await pool.query(sql); // idempotent: a repeated application changes nothing

  await t.test("042 replaces only the definitions and keeps the view's columns", async () => {
    assert.deepEqual(await columns(), columnsBefore);
    const guard = (await one("SELECT pg_get_functiondef('public.billing_guard_payment_insert()'::regprocedure) AS def")).def;
    const view = (await one("SELECT pg_get_viewdef('public.billing_invoice_balances'::regclass) AS def")).def;
    for (const def of [guard, view]) { assert.match(def, /billing_business_date\(now\(\)\)/); assert.doesNotMatch(def, /'UTC'/); }
    assert.equal((await one("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='billing_payment_balance' AND tgenabled='O'")).n, 1);
  });

  await t.test("billing_business_date: the 19:00 UTC boundary in every session time zone", async () => {
    const client = await pool.connect();
    try {
      for (const zone of ZONES) {
        await client.query("SELECT set_config('TimeZone', $1, false)", [zone]);
        const cases = [["2026-12-22T18:59:59Z", "2026-12-22"], ["2026-12-22T19:00:00Z", "2026-12-23"], ["2026-12-22T23:59:59Z", "2026-12-23"],
          ["2026-12-23T18:59:59.999Z", "2026-12-23"], ["2026-12-31T19:00:00Z", "2027-01-01"], ["2028-02-28T19:00:00Z", "2028-02-29"]];
        for (const [at, day] of cases) {
          const { rows: [row] } = await client.query("SELECT billing_business_date($1::timestamptz)::text AS day", [at]);
          assert.equal(row.day, day, `${zone} ${at}`);
        }
      }
    } finally { await client.query("RESET TimeZone"); client.release(); }
  });

  await t.test("after 042: same-day payments and overdue status follow the Karachi day in every session time zone", async () => {
    const client = await pool.connect();
    try {
      for (const zone of ZONES) {
        await client.query("SELECT set_config('TimeZone', $1, false)", [zone]);
        const now = await days(client);
        const today = await invoice(now.yesterday, now.karachi);
        await pay(client, today, now.karachi); // the Karachi day is accepted, also between 00:00 and 05:00 PKT
        await assert.rejects(pay(client, today, now.tomorrow), error => error.code === "23514", `${zone}: a future Karachi day is rejected`);
        assert.equal(await status(client, today), "partially_paid", `${zone}: due today is not overdue`);
        const late = await invoice(now.yesterday, now.yesterday);
        assert.equal(await status(client, late), "overdue", `${zone}: due on the Karachi yesterday is overdue`);
        await pay(client, late, now.karachi, 100);
        assert.equal(await status(client, late), "paid", `${zone}: a settled invoice is paid, not overdue`);
        await assert.rejects(pay(client, late, now.karachi, 1), error => error.code === "23514", `${zone}: no overpayment`);
      }
    } finally { await client.query("RESET TimeZone"); client.release(); }
  });

  await t.test("payments before the issue date are still rejected", async () => {
    const now = await days(pool);
    const id = await invoice(now.karachi, now.karachi);
    await assert.rejects(pay(pool, id, now.yesterday), error => error.code === "23514");
  });
});
