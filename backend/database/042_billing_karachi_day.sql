-- Step 43.6 D-24 (DEF-436-01): billing "today" is the Asia/Karachi calendar day (WC-D01).
-- Migration 013 compared payment dates and invoice due dates against the UTC date. Between 00:00 and
-- 05:00 PKT that date is still yesterday, so a payment dated the Karachi day was rejected and an invoice
-- due yesterday (Karachi) was not yet overdue. `now() AT TIME ZONE 'Asia/Karachi'` does not depend on
-- the session TimeZone. Stored dates and timestamps are not rewritten.
-- Adds billing_business_date(); replaces one function body and one view expression. No table, column or data changes.
-- Rollback: re-run the two definitions from 013 with 'UTC' (LOCAL_DATABASE_UPGRADE.md, migration 042).
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.billing_invoices') IS NULL OR to_regclass('public.billing_payments') IS NULL
       OR to_regprocedure('public.billing_guard_payment_insert()') IS NULL THEN
        RAISE EXCEPTION 'Migration 042 requires the migration 013 billing schema';
    END IF;
END;
$$;

-- The Karachi calendar day of an instant. Asia/Karachi has a fixed +05:00 offset (no DST).
CREATE OR REPLACE FUNCTION billing_business_date(p_at timestamptz) RETURNS date
    LANGUAGE sql STABLE PARALLEL SAFE AS $$ SELECT (p_at AT TIME ZONE 'Asia/Karachi')::date $$;

CREATE OR REPLACE FUNCTION billing_guard_payment_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    invoice billing_invoices%ROWTYPE;
    remaining NUMERIC;
BEGIN
    SELECT * INTO invoice FROM billing_invoices WHERE id=NEW.invoice_id FOR UPDATE;
    SELECT balance INTO remaining FROM billing_invoice_balances WHERE id=NEW.invoice_id;
    IF invoice.issued_on IS NULL OR invoice.voided_at IS NOT NULL OR
       NEW.paid_on < invoice.issued_on OR NEW.paid_on > billing_business_date(now()) OR NEW.amount > remaining THEN
        RAISE EXCEPTION 'Payment requires an issued invoice with sufficient balance' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE VIEW billing_invoice_balances AS
SELECT i.*, amounts.total, payments.collected, amounts.total-payments.collected AS balance,
    CASE WHEN i.voided_at IS NOT NULL THEN 'void'
         WHEN i.issued_on IS NULL THEN 'draft'
         WHEN payments.collected = amounts.total THEN 'paid'
         WHEN i.due_on < billing_business_date(now()) THEN 'overdue'
         WHEN payments.collected > 0 THEN 'partially_paid'
         ELSE 'issued' END AS status
FROM billing_invoices i
CROSS JOIN LATERAL (SELECT COALESCE(sum(l.amount),0) AS total FROM billing_invoice_lines l WHERE l.invoice_id=i.id) amounts
CROSS JOIN LATERAL (
    SELECT COALESCE(sum(p.amount),0) AS collected FROM billing_payments p
    WHERE p.invoice_id=i.id AND NOT EXISTS (SELECT 1 FROM billing_payment_reversals r WHERE r.payment_id=p.id)
) payments;

COMMIT;
