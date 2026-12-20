-- Batch C completion (19 December 2026).
-- PO Decision 4: Platform and Reseller administrators act under their own identity, never as a tenant user.
-- PO Decision 5: trip-end sharing expiry (FLT-32). PO Decision 9: customer consent for provider-initiated
-- commands, a simulated customer notification outbox and authorized manual recovery records.
-- Additive. Existing rows keep their tenant-user attribution; no backfill is needed.
BEGIN;

-- Location sharing: exactly one creator, at most one revoker, of any actor kind.
ALTER TABLE location_shares
  ALTER COLUMN created_by DROP NOT NULL,
  ADD COLUMN created_by_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN created_by_reseller BIGINT REFERENCES reseller_admins(id),
  ADD COLUMN revoked_by_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN revoked_by_reseller BIGINT REFERENCES reseller_admins(id),
  -- FLT-32: the link also ends when the current trip ends; expires_at stays the absolute bound.
  ADD COLUMN ends_with_trip BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN trip_stopped_since TIMESTAMPTZ,
  ADD COLUMN trip_ended_at TIMESTAMPTZ,
  DROP CONSTRAINT location_shares_revocation,
  ADD CONSTRAINT location_shares_creator CHECK (num_nonnulls(created_by, created_by_platform, created_by_reseller) = 1),
  ADD CONSTRAINT location_shares_revocation CHECK (
    num_nonnulls(revoked_by, revoked_by_platform, revoked_by_reseller) <= 1 AND
    (revoked_at IS NULL) = (num_nonnulls(revoked_by, revoked_by_platform, revoked_by_reseller) = 0)),
  ADD CONSTRAINT location_shares_trip_end CHECK (trip_ended_at IS NULL OR ends_with_trip);

ALTER TABLE location_share_audit
  ADD COLUMN actor_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN actor_reseller BIGINT REFERENCES reseller_admins(id),
  DROP CONSTRAINT location_share_audit_action_check,
  ADD CONSTRAINT location_share_audit_action_check CHECK (action IN ('created','revoked','pin_locked','policy_changed','trip_ended')),
  ADD CONSTRAINT location_share_audit_one_actor CHECK (num_nonnulls(actor_id, actor_platform, actor_reseller) <= 1);

-- Decision 9: a customer decides whether its provider (SNA Platform or its reseller) may send commands.
ALTER TABLE tenants ADD COLUMN provider_vehicle_commands BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE vehicle_commands
  ALTER COLUMN requested_by DROP NOT NULL,
  ADD COLUMN requested_by_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN requested_by_reseller BIGINT REFERENCES reseller_admins(id),
  -- Recovery: an authorized person records the physical state verified outside the system, with evidence.
  -- It never rewrites the command lifecycle status.
  ADD COLUMN resolution VARCHAR(24) CHECK (resolution IN ('verified_immobilized','verified_mobile')),
  ADD COLUMN resolution_evidence VARCHAR(500) CHECK (resolution_evidence IS NULL OR char_length(btrim(resolution_evidence)) BETWEEN 10 AND 500),
  ADD COLUMN resolved_at TIMESTAMPTZ,
  ADD COLUMN resolved_by BIGINT REFERENCES users(id),
  ADD COLUMN resolved_by_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN resolved_by_reseller BIGINT REFERENCES reseller_admins(id),
  ADD CONSTRAINT vehicle_commands_requester CHECK (num_nonnulls(requested_by, requested_by_platform, requested_by_reseller) = 1),
  ADD CONSTRAINT vehicle_commands_resolution CHECK (
    (resolution IS NULL) = (resolved_at IS NULL) AND (resolution IS NULL) = (resolution_evidence IS NULL) AND
    num_nonnulls(resolved_by, resolved_by_platform, resolved_by_reseller) = CASE WHEN resolution IS NULL THEN 0 ELSE 1 END);

ALTER TABLE vehicle_command_events
  ALTER COLUMN event TYPE VARCHAR(24),
  ADD COLUMN actor_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN actor_reseller BIGINT REFERENCES reseller_admins(id),
  DROP CONSTRAINT vehicle_command_events_event_check,
  ADD CONSTRAINT vehicle_command_events_event_check CHECK (event IN ('requested','rejected','sent','acknowledged','confirmed',
    'failed','unknown','permission_changed','consent_changed','notification_recorded','manually_resolved')),
  DROP CONSTRAINT vehicle_command_events_check,
  ADD CONSTRAINT vehicle_command_events_check CHECK ((event IN ('permission_changed','consent_changed')) = (command_id IS NULL)),
  ADD CONSTRAINT vehicle_command_events_one_actor CHECK (num_nonnulls(actor_id, actor_platform, actor_reseller) <= 1);

-- Simulated customer notification outbox. Nothing is delivered: delivery is fixed to 'simulated'
-- until a separately authorized notification channel exists.
CREATE TABLE vehicle_command_notifications (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  command_id BIGINT NOT NULL,
  recipient_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event VARCHAR(20) NOT NULL CHECK (event IN ('requested','rejected','acknowledged','confirmed','failed','unknown','manually_resolved')),
  channel VARCHAR(10) NOT NULL CHECK (channel IN ('in_app','email')),
  delivery VARCHAR(10) NOT NULL DEFAULT 'simulated' CHECK (delivery = 'simulated'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (command_id, tenant_id) REFERENCES vehicle_commands(id, tenant_id) ON DELETE CASCADE,
  UNIQUE (command_id, recipient_user_id, event, channel)
);
CREATE INDEX vehicle_command_notifications_recipient_idx ON vehicle_command_notifications(tenant_id, recipient_user_id, created_at DESC);

ALTER TABLE vehicle_map_icons
  ALTER COLUMN updated_by DROP NOT NULL,
  ADD COLUMN updated_by_platform BIGINT REFERENCES platform_admins(id),
  ADD COLUMN updated_by_reseller BIGINT REFERENCES reseller_admins(id),
  ADD CONSTRAINT vehicle_map_icons_editor CHECK (num_nonnulls(updated_by, updated_by_platform, updated_by_reseller) = 1);

COMMIT;
