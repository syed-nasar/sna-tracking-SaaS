// Step 43.6 D-24 (DEF-436-01) and its correction (DEF-436-02): billing payment dates and overdue status follow
// the Asia/Karachi day, and work for an application role that holds no routine grants (the AWS demo model).
// Disposable PostgreSQL only. Applies migrations through 041, shows the defect when the clock is inside
// 00:00-05:00 PKT, applies 042 and shows that its helper function fails for such a role, then applies 043
// and verifies the boundary, payments and overdue status as that role under several session time zones.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ZONES = ["UTC", "Asia/Karachi", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"];
const CASES = [["2026-12-22T18:59:59Z", "2026-12-22"], ["2026-12-22T19:00:00Z", "2026-12-23"], ["2026-12-22T23:59:59Z", "2026-12-23"],
  ["2026-12-23T18:59:59.999Z", "2026-12-23"], ["2026-12-31T19:00:00Z", "2027-01-01"], ["2028-02-28T19:00:00Z", "2028-02-29"]];
// An application role like AWS's sna_demo_app: table privileges only, SELECT only on the view, no EXECUTE on
// any function in public (AWS revokes it from PUBLIC by default and its verification forbids routine grants).
const APP_ROLE = "step436_billing_app";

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
  const correction = "043_billing_karachi_day_inline.sql";
  assert.ok(files.includes(fix) && files.includes(correction));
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
  const definitions = async () => ({
    guard: (await one("SELECT pg_get_functiondef('public.billing_guard_payment_insert()'::regprocedure) AS def")).def,
    view: (await one("SELECT pg_get_viewdef('public.billing_invoice_balances'::regclass) AS def")).def,
  });
  // Deterministic digest of the billing records that existed before the migrations (ids up to the recorded
  // bounds; later subtests add records on purpose). A migration must not change any of them.
  let bounds = null;
  const stored = async () => (await one(`SELECT
      (SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t.id), '')) FROM billing_invoices t WHERE t.id <= $1) AS invoices,
      (SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t.id), '')) FROM billing_invoice_lines t WHERE t.invoice_id <= $1) AS lines,
      (SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t.id), '')) FROM billing_payments t WHERE t.id <= $2) AS payments,
      (SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t.payment_id), '')) FROM billing_payment_reversals t WHERE t.payment_id <= $2) AS reversals,
      (SELECT count(*)::int FROM billing_invoices WHERE id <= $1) AS invoice_count,
      (SELECT count(*)::int FROM billing_payments WHERE id <= $2) AS payment_count`, [bounds.invoice, bounds.payment]));
  // A session that acts as the application role; RESET restores the superuser for fixtures.
  const asApp = async work => {
    const client = await pool.connect();
    try { await client.query(`SET ROLE ${APP_ROLE}`); return await work(client); }
    finally { await client.query("RESET ROLE").catch(() => {}); await client.query("RESET TimeZone").catch(() => {}); client.release(); }
  };

  const before = await days(pool);
  const boundary = before.karachi !== before.utc;
  t.diagnostic(`Karachi day ${before.karachi}, UTC day ${before.utc}: ${boundary ? "inside" : "outside"} the 00:00-05:00 PKT window`);
  const columnsBefore = await columns();

  await t.test("before 042: the UTC rules disagree with the Karachi day inside the window", { skip: !boundary && "clock outside 00:00-05:00 PKT" }, async () => {
    const id = await invoice(before.yesterday, before.yesterday);
    await assert.rejects(pay(pool, id, before.karachi), error => error.code === "23514");
    assert.equal(await status(pool, id), "issued", "an invoice due on the Karachi yesterday is not yet overdue under UTC");
  });

  // Existing billing records written before the migrations: issued, partly paid, reversed and settled.
  const seeded = await invoice(before.yesterday, before.karachi);
  await pay(pool, seeded, before.yesterday, 25);
  const reversed = (await pool.query(`INSERT INTO billing_payments(invoice_id,tenant_id,currency,amount,paid_on,method,request_key,recorded_by)
    VALUES ($1,$2,'PKR',5,$3,'cash','seed-reversed',$4) RETURNING id`, [seeded, tenant.id, before.yesterday, admin.id])).rows[0].id;
  await pool.query("INSERT INTO billing_payment_reversals(payment_id,reason,recorded_by) VALUES ($1,'Fixture reversal',$2)", [reversed, admin.id]);
  const settled = await invoice(before.yesterday, before.yesterday);
  await pay(pool, settled, before.yesterday, 100);
  bounds = await one("SELECT (SELECT max(id) FROM billing_invoices) AS invoice, (SELECT max(id) FROM billing_payments) AS payment");
  const storedBefore = await stored();
  assert.deepEqual([storedBefore.invoice_count, storedBefore.payment_count], boundary ? [3, 3] : [2, 3]);

  await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='${APP_ROLE}') THEN CREATE ROLE ${APP_ROLE} NOLOGIN; END IF; END $$`);
  const grantApp = async () => {
    await pool.query(`GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`);
    await pool.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE}`);
    await pool.query(`REVOKE INSERT, UPDATE, DELETE ON billing_invoice_balances FROM ${APP_ROLE}`);
    await pool.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE}`);
    await pool.query("REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC");
  };

  const sql = fs.readFileSync(path.join(directory, fix), "utf8");
  await pool.query(sql);
  await pool.query(sql); // idempotent: a repeated application changes nothing

  await t.test("042 replaces only the definitions and keeps the view's columns", async () => {
    assert.deepEqual(await columns(), columnsBefore);
    const { guard, view } = await definitions();
    for (const def of [guard, view]) { assert.match(def, /billing_business_date\(now\(\)\)/); assert.doesNotMatch(def, /'UTC'/); }
    assert.equal((await one("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='billing_payment_balance' AND tgenabled='O'")).n, 1);
    assert.deepEqual(await stored(), storedBefore, "042 changes no stored billing record");
  });

  await t.test("billing_business_date: the 19:00 UTC boundary in every session time zone", async () => {
    const client = await pool.connect();
    try {
      for (const zone of ZONES) {
        await client.query("SELECT set_config('TimeZone', $1, false)", [zone]);
        for (const [at, day] of CASES) {
          const { rows: [row] } = await client.query("SELECT billing_business_date($1::timestamptz)::text AS day", [at]);
          assert.equal(row.day, day, `${zone} ${at}`);
        }
      }
    } finally { await client.query("RESET TimeZone"); client.release(); }
  });

  await grantApp();
  await t.test("DEF-436-02: after 042 alone, an application role without EXECUTE cannot list invoices or record payments", async () => {
    const now = await days(pool);
    const id = await invoice(now.yesterday, now.karachi);
    await asApp(async client => {
      assert.equal((await client.query("SELECT has_function_privilege(current_user, 'public.billing_business_date(timestamptz)', 'EXECUTE') AS ok")).rows[0].ok, false);
      await assert.rejects(status(client, id), error => error.code === "42501" && /billing_business_date/.test(error.message), "invoice status");
      await assert.rejects(pay(client, id, now.karachi), error => error.code === "42501" && /billing_business_date/.test(error.message), "payment trigger");
      // Columns that do not involve the date still work, which is why a count(*) probe misses the defect.
      assert.equal((await client.query("SELECT count(*)::int AS n FROM billing_invoice_balances WHERE id=$1", [id])).rows[0].n, 1);
    });
  });

  const fixed = fs.readFileSync(path.join(directory, correction), "utf8");
  await pool.query(fixed);
  await pool.query(fixed); // idempotent
  await grantApp(); // the view's grants survive CREATE OR REPLACE; re-granting proves no new privilege is needed beyond the same model

  await t.test("043 writes the Karachi day inline, removes the helper and keeps columns, trigger, grants and stored records", async () => {
    assert.equal((await one("SELECT to_regprocedure('public.billing_business_date(timestamptz)') AS fn")).fn, null);
    assert.deepEqual(await columns(), columnsBefore);
    const { guard, view } = await definitions();
    for (const def of [guard, view]) {
      assert.match(def, /now\(\) AT TIME ZONE 'Asia\/Karachi'/);
      assert.doesNotMatch(def, /billing_business_date|'UTC'/);
    }
    assert.equal((await one("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='billing_payment_balance' AND tgenabled='O'")).n, 1);
    const privileges = await one(`SELECT has_table_privilege('${APP_ROLE}','billing_invoice_balances','SELECT') AS can_read,
      has_table_privilege('${APP_ROLE}','billing_invoice_balances','INSERT') AS can_write`);
    assert.deepEqual(privileges, { can_read: true, can_write: false });
    // The view and the payment guard call only built-in functions.
    const userFunctions = await one(`SELECT count(*)::int AS n FROM pg_depend d JOIN pg_rewrite r ON r.oid=d.objid
      JOIN pg_proc p ON p.oid=d.refobjid JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE r.ev_class='public.billing_invoice_balances'::regclass AND d.refclassid='pg_proc'::regclass AND n.nspname='public'`);
    assert.equal(userFunctions.n, 0);
    assert.deepEqual(await stored(), storedBefore, "043 changes no stored billing record");
  });

  await t.test("043 expression: the 19:00 UTC boundary in every session time zone", async () => {
    const client = await pool.connect();
    try {
      for (const zone of ZONES) {
        await client.query("SELECT set_config('TimeZone', $1, false)", [zone]);
        for (const [at, day] of CASES) {
          const { rows: [row] } = await client.query("SELECT (($1::timestamptz) AT TIME ZONE 'Asia/Karachi')::date::text AS day", [at]);
          assert.equal(row.day, day, `${zone} ${at}`);
        }
      }
    } finally { await client.query("RESET TimeZone"); client.release(); }
  });

  await t.test("after 043, as the application role: same-day payments and overdue status follow the Karachi day in every session time zone", async () => {
    await asApp(async client => {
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
    });
  });

  await t.test("after 043, as the application role: payments before the issue date are still rejected", async () => {
    const now = await days(pool);
    const id = await invoice(now.karachi, now.karachi);
    await asApp(async client => assert.rejects(pay(client, id, now.yesterday), error => error.code === "23514"));
  });

  await t.test("the records written before the migrations read back unchanged with their Karachi status", async () => {
    const now = await days(pool);
    const expectSeeded = now.karachi === before.karachi ? "partially_paid" : "overdue";
    await asApp(async client => {
      assert.equal(await status(client, seeded), expectSeeded);
      assert.equal(await status(client, settled), "paid");
      const { rows: [row] } = await client.query("SELECT collected::numeric(12,2)::text AS collected, balance::numeric(12,2)::text AS balance FROM billing_invoice_balances WHERE id=$1", [seeded]);
      assert.deepEqual(row, { collected: "25.00", balance: "75.00" }, "the reversed payment stays excluded");
    });
  });
});
