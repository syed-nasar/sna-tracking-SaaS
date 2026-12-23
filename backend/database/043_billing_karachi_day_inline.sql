-- Step 43.6 D-24 correction (DEF-436-02): the Karachi billing day without a helper function.
-- Migration 042 added billing_business_date() and called it from the payment guard trigger and the
-- billing_invoice_balances view. PostgreSQL checks EXECUTE on a function called from a view or from inside a
-- trigger function against the querying user. Where new functions are not executable by PUBLIC and the
-- application role holds no routine grants (the AWS demo privilege model), invoice listing, billing reports
-- and payment recording would fail with "permission denied for function billing_business_date".
-- This migration writes the same Karachi-day expression inline, `(now() AT TIME ZONE 'Asia/Karachi')::date`,
-- which uses built-in functions only, then removes billing_business_date(). Behaviour is identical to 042.
-- Stored dates, invoices, lines, payments and reversals are not touched. The view keeps its columns and grants.
-- Applies after 042, and also directly on a 013..041 schema (the result is the same).
-- Rollback: LOCAL_DATABASE_UPGRADE.md, migration 043.
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.billing_invoices') IS NULL OR to_regclass('public.billing_payments') IS NULL
       OR to_regprocedure('public.billing_guard_payment_insert()') IS NULL THEN
        RAISE EXCEPTION 'Migration 043 requires the migration 013 billing schema';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION billing_guard_payment_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    invoice billing_invoices%ROWTYPE;
    remaining NUMERIC;
BEGIN
    SELECT * INTO invoice FROM billing_invoices WHERE id=NEW.invoice_id FOR UPDATE;
    SELECT balance INTO remaining FROM billing_invoice_balances WHERE id=NEW.invoice_id;
    IF invoice.issued_on IS NULL OR invoice.voided_at IS NOT NULL OR
       NEW.paid_on < invoice.issued_on OR NEW.paid_on > (now() AT TIME ZONE 'Asia/Karachi')::date OR NEW.amount > remaining THEN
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
         WHEN i.due_on < (now() AT TIME ZONE 'Asia/Karachi')::date THEN 'overdue'
         WHEN payments.collected > 0 THEN 'partially_paid'
         ELSE 'issued' END AS status
FROM billing_invoices i
CROSS JOIN LATERAL (SELECT COALESCE(sum(l.amount),0) AS total FROM billing_invoice_lines l WHERE l.invoice_id=i.id) amounts
CROSS JOIN LATERAL (
    SELECT COALESCE(sum(p.amount),0) AS collected FROM billing_payments p
    WHERE p.invoice_id=i.id AND NOT EXISTS (SELECT 1 FROM billing_payment_reversals r WHERE r.payment_id=p.id)
) payments;

-- Nothing references the helper any more (the view above no longer depends on it).
DROP FUNCTION IF EXISTS billing_business_date(timestamptz);

COMMIT;
