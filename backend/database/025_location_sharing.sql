-- PO Decision 5 (19 December 2026): secure, revocable live location sharing (FLT-10, FLT-24, FLT-31, FLT-33, FLT-34).
-- Additive. No existing rows are rewritten and no backfill is needed.
BEGIN;

-- Business Tenant Managers may share only when their tenant administrator enables it.
ALTER TABLE tenants ADD COLUMN location_sharing_managers BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE location_shares (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vehicle_id BIGINT NOT NULL,
  -- Only a SHA-256 digest of the 256-bit link token is stored; the token is shown once.
  token_hash BYTEA NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  label VARCHAR(80) NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  -- scrypt$<salt hex>$<derived key hex>; NULL when no PIN is required.
  pin_hash TEXT CHECK (pin_hash IS NULL OR pin_hash ~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$'),
  show_speed BOOLEAN NOT NULL DEFAULT false,
  show_heading BOOLEAN NOT NULL DEFAULT false,
  created_by BIGINT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  -- Permanent links are not supported: at most seven days.
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by BIGINT REFERENCES users(id),
  failed_pin_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_pin_attempts >= 0),
  locked_until TIMESTAMPTZ,
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  last_viewed_at TIMESTAMPTZ,
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (id, tenant_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT location_shares_bounded_expiry CHECK (expires_at > created_at AND expires_at <= created_at + interval '7 days'),
  CONSTRAINT location_shares_revocation CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE INDEX location_shares_vehicle_idx ON location_shares(tenant_id, vehicle_id, created_at DESC);
CREATE INDEX location_shares_active_idx ON location_shares(tenant_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE location_share_audit (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  -- NULL only for tenant policy changes, which concern no single link.
  share_id BIGINT,
  action VARCHAR(20) NOT NULL CHECK (action IN ('created','revoked','pin_locked','policy_changed')),
  actor_id BIGINT REFERENCES users(id),
  detail VARCHAR(200),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK ((action = 'policy_changed') = (share_id IS NULL)),
  FOREIGN KEY (share_id, tenant_id) REFERENCES location_shares(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX location_share_audit_share_idx ON location_share_audit(share_id, recorded_at);

COMMIT;
