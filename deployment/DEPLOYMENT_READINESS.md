# SNA Fleet: Deployment Readiness (Batch F)

This document covers deployment preparation only. Nothing in it has been run against AWS, DNS, Cloudflare, Brevo or a physical tracker. Those steps need separate authorization, and their verification is listed as pending in section 15. The reviewed host templates (systemd units, Nginx, Traccar, bootstrap SQL) are in `deployment/aws-demo-review/`. The six original AWS artifacts are not modified or published.

## 1. Components

| Component | Runs as | Listens on | Notes |
|---|---|---|---|
| Backend API (Node 22, Express 5) | `sna-fleet.service` | 127.0.0.1:3000 only (`server.js` binds loopback) | Starts the alert worker, email senders, geofence sync, provisioning worker and, if configured, the billing draft scheduler |
| Web application (React/Vite build) | Static files served by Nginx | through Nginx | Built with `VITE_API_BASE_URL=/api` so the API is same-origin |
| PostgreSQL 16 | system service | 127.0.0.1:5432 | Migrations in `backend/database`, applied in file order |
| Traccar 6 | `sna-demo-traccar.service` | private API port; tracker ports only as authorized | Tracker protocol and port need confirmed hardware |
| Nginx | system service | 127.0.0.1:8090 behind the tunnel (demo template), or 443/80 if it terminates TLS itself | Static files, `/api` proxy |

## 2. Environments

| Environment | Database | Purpose | Rules |
|---|---|---|---|
| Development | office PostgreSQL 127.0.0.1:5433 `sna_fleet` | daily work | `NODE_ENV=development`; developer `.env` never committed |
| Test | disposable clusters (ports 55493–55498) | automated suites | created and deleted per run; synthetic data only |
| Demo/production | host PostgreSQL | DEMO-READY-01 and later | `NODE_ENV=production`; environment file outside the repository (root, 0600); validated before start |

Never point a development or test process at the demo/production database. Never copy real customer data into development or test.

## 3. Configuration

`backend/.env.example` lists every variable with placeholders. Validate a production file before every start or change:

```
node backend/src/scripts/check-production-config.js --env-file /etc/sna-fleet/backend.env
```

It prints variable names and problems, never values. Exit code 1 means it found an error, and the service must not start. Errors include a placeholder or short `JWT_SECRET`, missing database or Traccar credentials, a non-https `PUBLIC_FRONTEND_URL`, an unsafe `TRUST_PROXY`, development invitation tokens, an unknown command mode, or partial email settings. Warnings flag the demonstration modes (simulated commands, mock diagnostics), missing email, missing event forwarding and an unset proxy boundary.

The frontend has one build-time variable, `VITE_API_BASE_URL`, which is `/api` for same-origin deployment.

## 4. Secret management

- Real values live only in the host environment file (root:root, mode 0600) and the operator's password manager. Never put them in Git, tickets, chat or shell history.
- Generate `JWT_SECRET` (at least 32 random characters), `ALERT_FORWARD_TOKEN` (at least 32) and `INVITATION_EMAIL_KEY` (64 hex characters) on the host.
- Use a dedicated PostgreSQL role for the application, without superuser rights.
- Use a dedicated Traccar service account, separate from personal logins.
- Rotating `JWT_SECRET` signs out every session. Rotating `INVITATION_EMAIL_KEY` invalidates queued invitation email.
- Backups contain customer data: store them encrypted and access-controlled, never in Git.

## 5. Production build verification

From a clean checkout of the approved commit:

```
cd backend && npm ci --omit=dev
cd ../frontend && npm ci && VITE_API_BASE_URL=/api npm run build
```

Before release, run backend and frontend unit tests, ESLint and the Vite build. Then run the disposable-database integration suites (`step42-auth.integration.test.js`, `platform-operations.integration.test.js`) and the Chrome scenarios on a development machine, against the same commit. Record the commit hash and the SHA-256 of the source archive and the built `dist` archive.

## 6. Migrations

1. Inspect the new migrations. Each file manages its own transaction (`BEGIN`/`COMMIT`). Apply files with `psql -v ON_ERROR_STOP=1 -f <file>`. Never use `psql -1`: the nested `BEGIN` aborts the run.
2. Take a backup (section 7) and verify it restores into a scratch database.
3. Rehearse the migrations on the restored copy. Compare table counts before and after, and confirm that no billing records are created.
4. Stop the API (`systemctl stop sna-fleet`), apply in file order, then run `node backend/src/scripts/check-database-schema.js` (the application preflight).
5. Start the API and run the smoke check (section 10).

`LOCAL_DATABASE_UPGRADE.md` records this procedure as applied to the office database for 021–038.

## 7. Backup and recovery

- Backup: `pg_dump -Fc -f sna_fleet_<UTC timestamp>.backup <database>`. Record the size, SHA-256 and `pg_restore -l` entry count.
- Verify every backup by restoring it into a scratch database and comparing table counts.
- Retention (proposal for PO decision): daily for 7 days, weekly for 4 weeks, and before every migration.
- Recovery: stop the API, `pg_restore --clean --if-exists -d <database> <backup>` (or restore into a new database and switch `DB_NAME`), run the preflight, start the API, then run the smoke check.
- Traccar keeps its own database (positions and events). Back it up with the same schedule; restoring one without the other leaves position history and application records misaligned.

## 8. Deployment and rollback

Deploy:
1. Build the release from the approved commit into a new immutable directory (`/opt/sna-fleet/releases/<commit>`).
2. Validate configuration (section 3), back up, then migrate (section 6) if the release has migrations.
3. Switch the `current` symlink, `systemctl restart sna-fleet`, `nginx -t && systemctl reload nginx`.
4. Run the smoke check; then the role checklist (section 14).

Rollback:
- Without migrations: switch `current` back to the previous release and restart.
- With migrations: they are additive, so the previous release usually runs on the newer schema. Confirm against the migration notes before relying on it. If data must be rolled back, restore the pre-migration backup. That loses changes made since the backup, so the PO decides.
- Never drop tables automatically, and never delete history or audit records to make a rollback succeed.

## 9. Service start and shutdown

- `systemctl start|stop|restart sna-fleet`. On SIGTERM the API stops accepting requests and stops the provisioning worker before exiting.
- Start order: PostgreSQL, then Traccar, then the API, then Nginx. Stop order is the reverse.
- The API starts without Traccar or email. Those features report as unavailable until the dependency returns.

## 10. Health and readiness

| Endpoint | Meaning | Use |
|---|---|---|
| `GET /api/health` | Liveness: the process serves requests. Never touches dependencies | process supervisor, uptime monitor |
| `GET /api/health/ready` | Readiness: PostgreSQL answers within 2 s. Returns 200, or 503 with no internal detail | load balancer and deployment gate |
| Platform → System Health | Authenticated probes (database, Traccar, workers) with check times; historical failures shown separately | operators |

Smoke check after every deployment. It sends unauthenticated GET requests only:

```
node deployment/scripts/smoke-check.cjs https://<application host>
```

It checks liveness, readiness, security headers, the 401 responses on protected routes, the JSON 404, the SPA fallback and the HTTPS redirect. It passed against the office backend on 21 December 2026 (`--api-only`, 8 of 8).

## 11. Logging and monitoring

- The API logs to stdout and stderr, which journald captures (`journalctl -u sna-fleet`). Unhandled errors log only an error code or name. Responses are generic and carry no stack trace.
- Never log request bodies, tokens or passwords. Audit records (`platform_audit_logs`, `reseller_audit`, import and command events) are append-only in the database.
- Monitor: `/api/health/ready` every minute, disk space (database and backups), certificate expiry, failed systemd units, and Traccar's last-position age on System Health.
- Proposed alert thresholds (for PO decision): readiness failing for 3 minutes; disk over 80%; certificate within 14 days of expiry.

## 12. Troubleshooting

| Symptom | Check |
|---|---|
| Readiness 503 | `systemctl status postgresql`; `DB_*` values; `pg_hba.conf` allows the application role from 127.0.0.1 |
| Sign-in works, but every request returns 401 | `JWT_SECRET` changed (sessions were invalidated), or the host clock is skewed |
| Map shows no positions | Traccar service, `TRACCAR_*` credentials, the device unique identifier and System Health's provider probe; physical trackers need the authorized port |
| Alerts are not created | `ALERT_FORWARD_TOKEN` (32+ characters) and the matching Traccar event-forwarding header |
| No email | `ALERT_SMTP_*` and `INVITATION_EMAIL_KEY`; System Health shows the email configuration status |
| Every user hits rate limits together | `TRUST_PROXY` unset behind Nginx (section 13) |
| Report addresses fail with HTTP 429 | AWS-DEP-15: reverse geocoding is done by Traccar's configured geocoder, not this application. Configure or disable it in Traccar |

## 13. Reverse proxy, trusted proxy and TLS

- Nginx serves the web build with an SPA fallback (`try_files $uri $uri/ /index.html`, with `/assets/` never falling back) and proxies `/api/` to `127.0.0.1:3000`.
- **Current reviewed demo template (AWS-PUB-03 temporary Option A).** `deployment/aws-demo-review/app/nginx.conf` listens on loopback 8090 behind the tunnel and clears `X-Forwarded-For`, `X-Forwarded-Host` and `X-Forwarded-Proto`. Per-client limiting happens in Nginx; the backend's IP-keyed limits are shared. Leave `TRUST_PROXY` unset with this template.
- **Permanent option (AWS-PUB-03 Option B, after the boundary review).** Restrict the origin to the tunnel or Cloudflare. Restore the client address in Nginx (`real_ip_header CF-Connecting-IP` with the published Cloudflare ranges). Forward it with `proxy_set_header X-Forwarded-For $remote_addr` (overwritten, never appended from the client). Then set `TRUST_PROXY=loopback`, so the sign-in and public location-sharing limits see each client. The validator refuses `true`, hop counts and catch-all subnets, because they let clients forge their address.
- TLS: in the tunnel design (AWS-PUB-05), TLS terminates at the Cloudflare edge: set "Always Use HTTPS", TLS 1.2 minimum, and HSTS once the domain is confirmed. If Nginx terminates TLS itself instead, redirect 80 to 443 (301), allow TLS 1.2+ only and renew certificates automatically. Name the application domain (for example `fleet.<company domain>`) and its DNS records in the authorized deployment step.
- Allowed origins: the API binds to loopback and is used same-origin through Nginx. The development CORS allowance (127.0.0.1:3001) does not apply to same-origin production traffic.

## 14. Verification checklist (per deployment)

- [ ] Commit hash, archive hashes and migration list recorded.
- [ ] Configuration validator: no errors; warnings reviewed and accepted.
- [ ] Backup taken, restore-verified, hash recorded.
- [ ] Migrations rehearsed, applied, preflight passing.
- [ ] Smoke check: all checks pass.
- [ ] Platform Administrator: sign in, dashboard, customers, GPS inventory, System Health.
- [ ] Reseller Administrator (branded sign-in): customers, onboarding, data import page.
- [ ] Business administrator, manager and viewer: role menus; viewer has no edit actions.
- [ ] Personal customer: My Vehicles, tracking and sharing.
- [ ] Light and Dark themes, on a phone-width browser and a desktop.
- [ ] Cross-tenant check: a second tenant's vehicle URL returns not found.
- [ ] Simulated commands and mock diagnostics are off, unless this is an authorized demonstration.

## 15. Production readiness gates

| Gate | State |
|---|---|
| Application engineering (Batches C–E) | Complete locally; PO acceptance pending |
| Configuration validator, readiness endpoint, smoke check, environment reference | Ready (this batch) |
| AWS host, installer reuse (AWS-DEP-05/06) | Pending: separate authorization; installer defects open |
| Public ingress, Cloudflare, origin guard, TLS (AWS-PUB-04/05/06) | Pending: separate authorization |
| Trusted proxy boundary (AWS-PUB-03) | Mechanism ready (`TRUST_PROXY`); boundary review pending |
| Email (SMTP-DEMO-01, separate Brevo account, PKR 0) | Pending: account, DNS (SPF/DKIM/DMARC) and credentials not created; corporate email unchanged |
| Physical trackers, ingress port, cadence (AWS-ACCEPT-03, AWS-DEP-16) | Pending: hardware |
| Traccar provider-load measurement (fleet-wide reports) | Pending: provider access |
| Real vehicle commands | Not available by design (VEH-IMMOB-01) |
| Real customer migration | Not authorized |

Production readiness must not be claimed while any pending gate above is mandatory for the intended deployment.

## 16. White-label deployment

- One deployment serves every reseller brand. A branded sign-in uses the reseller slug and serves the reseller's logo, favicon, colours and support contacts from the database. No build per reseller.
- Custom reseller domains are a future item. They would need a certificate per domain and a host-to-reseller mapping, and are not implemented.
- Uploaded brand assets are PNG only, size-limited and stored in the database. Include them in backups.

## 17. Email and notification readiness

- Application settings: `ALERT_SMTP_HOST`, `PORT`, `SECURE`, `USER`, `PASSWORD`, `FROM` and `INVITATION_EMAIL_KEY`.
- Approved approach: a separate Brevo account on the free plan (PKR 0 target), with SPF, DKIM and DMARC on the sending domain. The existing SNA Technologies corporate email configuration stays unchanged.
- Without email, invitations queue as deferred. Operators can reissue them once email is configured. `ALLOW_MANUAL_INVITATION_TOKEN` is a last resort and the validator warns about it.
- Not done: account registration, DNS records, test sends. All need authorization.

## 18. Disaster recovery

| Scenario | Recovery |
|---|---|
| API host lost | New host from the templates; restore the latest verified database and Traccar backups; reapply the environment file from the secret store; deploy the recorded commit; run the smoke check and the role checklist |
| Database corruption | Restore the latest verified backup into a new database; preflight; switch `DB_NAME`; smoke check |
| Bad release | Rollback (section 8) |
| Leaked secret | Rotate it (section 4); review the audit logs for the exposure window; record the incident |

Proposed targets for PO decision (not measured): recovery point 24 hours (daily backups), recovery time 4 hours for a single-host demo. A recovery rehearsal on a scratch host is pending authorization.
