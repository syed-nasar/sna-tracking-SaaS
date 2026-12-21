# White Labelling and Email Readiness (WC-07, WC-08)

Prepared 21 December 2026 for WEB-CLOSURE-01. This document describes what is implemented locally and the steps that need an owner decision or external access. No DNS change, certificate, provider account or real email delivery was made.

## 1. Branding: what exists

| Capability | Where | State |
|---|---|---|
| Brand name, primary and accent colour, support email, phone, website, welcome text | Reseller Settings & Branding; Platform reseller details | Implemented, audited (`branding.edited`) |
| Light logo, dark logo, favicon (PNG, validated, at most 512 or 128 px) | Same | Implemented, audited (`branding.asset_saved`, `branding.asset_removed`) |
| Preview of colours and name before saving | Same | Implemented |
| Reset optional branding | Same | Implemented (keeps the legal name as brand name) |
| Colour contrast check (white button text 4.5:1; colour on light and dark themes 3:1) | Brand preview | Implemented in WC-08 (advisory, not blocking) |
| Brand resolution by slug (`/r/<slug>/…`), by verified custom domain, and by tenant | `publicBrand` | Implemented |
| Branded email (name, colour, support contacts, logo by Content-ID) | Email templates | Implemented in WC-07 |

## 2. Custom domains

The product already supports one custom hostname per reseller:

1. The reseller (or Platform) enters a public hostname. Reserved and internal names are refused.
2. The server issues a challenge. The reseller adds a DNS TXT record at `_sna-fleet-verification.<hostname>` with that value.
3. Verification (rate limited) checks the TXT record; the domain becomes `verified` and is audited.
4. Platform can revoke a domain; only Platform can restore a revoked one.
5. A verified hostname resolves the reseller brand on the sign-in pages.

Still needed for a real white-label domain (external, owner decisions):

| Step | Owner | Notes |
|---|---|---|
| DNS CNAME or A record from the reseller hostname to the production web server | Reseller, after AWS deployment | Not possible before AWS deployment (AWS-04) |
| TLS certificate for each custom hostname | SNA operations | Let's Encrypt (free) through the web server; needs the DNS record first |
| Web server virtual host or wildcard routing | SNA operations | Part of AWS deployment |
| `PUBLIC_FRONTEND_URL` for invitation links | SNA operations | Invitation links currently use the brand slug path |

## 3. Mobile readiness

- Every web workspace is responsive and verified at 390 px (phone) and 820 px (tablet) widths.
- Brand favicon and colours apply on mobile browsers.
- A native mobile application is out of scope (§22 boundary). A later app can use the same API and brand endpoints (`/api/brands/host/:hostname`, `/api/brands/:slug`).

## 4. Email: SMTP-DEMO-01 checklist

Email is disabled unless configured. Modes (`EMAIL_DELIVERY_MODE`):

| Mode | Behaviour |
|---|---|
| `disabled` (default without SMTP) | Nothing is queued; invitations use manual activation links |
| `simulated` | Messages are fully built but never leave the server; kept in memory with activation tokens redacted; visible on Platform → Email Delivery |
| `smtp` | Delivered through `ALERT_SMTP_*` |

Before turning on real delivery (owner approval required; no paid service has been chosen):

1. Choose a provider and sender domain (owner decision; Brevo was proposed and is not set up).
2. Add SPF, DKIM and DMARC records for the sender domain (DNS change, owner).
3. Set `EMAIL_DELIVERY_MODE=smtp`, `ALERT_SMTP_HOST`, `ALERT_SMTP_PORT`, `ALERT_SMTP_USER`, `ALERT_SMTP_PASSWORD`, `ALERT_SMTP_FROM`, `INVITATION_EMAIL_KEY` (64 hex) and `PUBLIC_FRONTEND_URL` (https) in the server environment only. Never commit them.
4. Run `node backend/src/scripts/check-production-config.js`; it reports invalid modes, ports, sender addresses and rate limits.
5. Check Platform → Email Delivery: mode `Smtp`, ready, no configuration issues.
6. Send a test invitation to an internal mailbox only; check HTML and plain text, Pakistan times, brand and links.
7. Watch the outbox counts (pending, sent, failed, uncertain) for the first day.

Safeguards already in place: one outbox row and a fixed Message-ID per notification (no duplicates), up to 5 attempts with back-off for temporary failures, `uncertain` instead of automatic resend after a crash, a per-process rate limit (`EMAIL_RATE_LIMIT_PER_MINUTE`, default 30), escaped content and https-only links.
