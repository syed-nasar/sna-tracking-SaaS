// PO Decision 5: secure, revocable live location sharing (FLT-10, FLT-24, FLT-31, FLT-33, FLT-34).
// Links are bounded (at most seven days), independently revocable, optionally PIN protected and
// expose only a minimal live projection. Tokens and PINs are stored as digests only.
const { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const pool = require("../config/db");
const traccarService = require("./traccar.service");
const { scopedLatestPositions } = require("./vehicle-telemetry");

const scryptAsync = promisify(scrypt);
const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
const MAX_ACTIVE_PER_VEHICLE = 10;
const MAX_ACTIVE_PER_TENANT = 200;
const PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60000;
const ACCESS_MS = 30 * 60000;
// Same freshness window as Live Tracking.
const LIVE_MS = 120000;

class SharingError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new SharingError(status, message, extra); };
const digest = token => createHash("sha256").update(token).digest();
const validToken = token => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

async function hashPin(pin) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pin, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}
async function pinMatches(pin, stored) {
  const [, salt, expected] = stored.split("$");
  const key = await scryptAsync(pin, Buffer.from(salt, "hex"), 64);
  return timingSafeEqual(key, Buffer.from(expected, "hex"));
}
function accessKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) fail(503, "Location sharing is not configured.");
  return createHmac("sha256", secret).update("sna-location-share-access-v1").digest();
}
function signAccess(share, expires) {
  const body = `${share.id}.${share.revision}.${expires}`;
  return `${Buffer.from(body).toString("base64url")}.${createHmac("sha256", accessKey()).update(body).digest("base64url")}`;
}
function accessValid(share, access, now) {
  if (typeof access !== "string" || access.length > 300 || !/^[\w-]+\.[\w-]+$/.test(access)) return false;
  const [encoded, signature] = access.split(".");
  const body = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = createHmac("sha256", accessKey()).update(body).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const [id, revision, expires] = body.split(".");
  return id === String(share.id) && revision === String(share.revision) && Number(expires) > now;
}

// Tenant-side permission. Viewers never share. Managers share only under tenant policy.
async function canShare(db, auth) {
  if (auth.role === "tenant_admin") return true;
  if (auth.role !== "manager") return false;
  const { rows: [tenant] } = await db.query("SELECT location_sharing_managers FROM tenants WHERE id=$1", [auth.tenantId]);
  return tenant?.location_sharing_managers === true;
}
async function requireShare(db, auth) {
  if (!await canShare(db, auth)) fail(403, "You do not have permission to share vehicle locations.");
}

const present = (row, now = Date.now()) => ({
  id: String(row.id), vehicleId: String(row.vehicle_id), label: row.label, pinProtected: row.pin_hash != null,
  showSpeed: row.show_speed, showHeading: row.show_heading, createdAt: row.created_at, createdBy: row.created_by_name ?? null,
  expiresAt: row.expires_at, revokedAt: row.revoked_at, revokedBy: row.revoked_by_name ?? null,
  status: row.revoked_at ? "revoked" : new Date(row.expires_at).getTime() <= now ? "expired" : "active",
  viewCount: row.view_count, lastViewedAt: row.last_viewed_at, revision: row.revision,
});

function parseCreate(body) {
  const keys = ["label", "durationMinutes", "pin", "showSpeed", "showHeading"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !keys.includes(key))) fail(400, "Invalid sharing details.");
  const label = typeof body.label === "string" ? body.label.trim() : "";
  if (label.length < 1 || label.length > 80) fail(400, "Enter a recipient-visible name of up to 80 characters.");
  if (!Number.isSafeInteger(body.durationMinutes) || body.durationMinutes < MIN_MINUTES || body.durationMinutes > MAX_MINUTES) {
    fail(400, "Choose a duration between 5 minutes and 7 days.");
  }
  if (body.pin != null && (typeof body.pin !== "string" || !/^\d{4,8}$/.test(body.pin))) fail(400, "A PIN must be 4 to 8 digits.");
  for (const key of ["showSpeed", "showHeading"]) if (body[key] != null && typeof body[key] !== "boolean") fail(400, "Invalid sharing details.");
  return { label, minutes: body.durationMinutes, pin: body.pin ?? null, showSpeed: body.showSpeed === true, showHeading: body.showHeading === true };
}

const SHARE_COLUMNS = `s.*,c.full_name AS created_by_name,r.full_name AS revoked_by_name`;
const SHARE_JOINS = `FROM location_shares s JOIN users c ON c.id=s.created_by
  LEFT JOIN users r ON r.id=s.revoked_by`;

async function list(auth, vehicleId) {
  const { rows: [vehicle] } = await pool.query("SELECT id FROM vehicles WHERE id=$1 AND tenant_id=$2", [vehicleId, auth.tenantId]);
  if (!vehicle) fail(404, "Vehicle not found.");
  const { rows } = await pool.query(`SELECT ${SHARE_COLUMNS} ${SHARE_JOINS}
    WHERE s.tenant_id=$1 AND s.vehicle_id=$2 ORDER BY s.created_at DESC, s.id DESC LIMIT 50`, [auth.tenantId, vehicleId]);
  const now = Date.now();
  return { items: rows.map(row => present(row, now)), canShare: await canShare(pool, auth), limits: { minMinutes: MIN_MINUTES, maxMinutes: MAX_MINUTES } };
}

async function create(auth, vehicleId, body) {
  const input = parseCreate(body);
  const pinHash = input.pin ? await hashPin(input.pin) : null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await requireShare(client, auth);
    const { rows: [vehicle] } = await client.query(
      "SELECT id,archived_at FROM vehicles WHERE id=$1 AND tenant_id=$2 FOR UPDATE", [vehicleId, auth.tenantId]);
    if (!vehicle) fail(404, "Vehicle not found.");
    if (vehicle.archived_at) fail(409, "Archived vehicles cannot be shared.");
    const { rows: [counts] } = await client.query(`SELECT
        count(*) FILTER (WHERE vehicle_id=$2)::integer AS vehicle, count(*)::integer AS tenant
      FROM location_shares WHERE tenant_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()`, [auth.tenantId, vehicleId]);
    if (counts.vehicle >= MAX_ACTIVE_PER_VEHICLE) fail(409, "This vehicle already has the maximum of 10 active links. Revoke one first.");
    if (counts.tenant >= MAX_ACTIVE_PER_TENANT) fail(409, "Your account has reached its limit of active location links.");
    const token = randomBytes(32).toString("base64url");
    const { rows: [row] } = await client.query(`INSERT INTO location_shares(tenant_id,vehicle_id,token_hash,label,pin_hash,
        show_speed,show_heading,created_by,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+make_interval(mins=>$9)) RETURNING id`,
    [auth.tenantId, vehicleId, digest(token), input.label, pinHash, input.showSpeed, input.showHeading, auth.userId, input.minutes]);
    await client.query("INSERT INTO location_share_audit(tenant_id,share_id,action,actor_id) VALUES($1,$2,'created',$3)",
      [auth.tenantId, row.id, auth.userId]);
    const { rows: [created] } = await client.query(`SELECT ${SHARE_COLUMNS} ${SHARE_JOINS} WHERE s.id=$1`, [row.id]);
    await client.query("COMMIT");
    // The token is returned once and is never stored or retrievable again.
    return { share: present(created), token };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function revoke(auth, vehicleId, shareId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await requireShare(client, auth);
    const { rows: [row] } = await client.query(`UPDATE location_shares SET revoked_at=clock_timestamp(),revoked_by=$4,revision=revision+1
      WHERE id=$1 AND tenant_id=$2 AND vehicle_id=$3 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id`,
    [shareId, auth.tenantId, vehicleId, auth.userId]);
    if (!row) {
      const { rowCount } = await client.query("SELECT 1 FROM location_shares WHERE id=$1 AND tenant_id=$2 AND vehicle_id=$3", [shareId, auth.tenantId, vehicleId]);
      fail(rowCount ? 409 : 404, rowCount ? "This link is no longer active." : "Location link not found.");
    }
    await client.query("INSERT INTO location_share_audit(tenant_id,share_id,action,actor_id) VALUES($1,$2,'revoked',$3)", [auth.tenantId, shareId, auth.userId]);
    const { rows: [updated] } = await client.query(`SELECT ${SHARE_COLUMNS} ${SHARE_JOINS} WHERE s.id=$1`, [shareId]);
    await client.query("COMMIT");
    return present(updated);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function policy(auth) {
  const { rows: [tenant] } = await pool.query("SELECT location_sharing_managers FROM tenants WHERE id=$1", [auth.tenantId]);
  return { managersMayShare: tenant?.location_sharing_managers === true, canChange: auth.role === "tenant_admin" && auth.customerType === "business" };
}
async function setPolicy(auth, body) {
  if (auth.role !== "tenant_admin" || auth.customerType !== "business") fail(403, "Only a company administrator can change the sharing policy.");
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.managersMayShare !== "boolean") fail(400, "Invalid sharing policy.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE tenants SET location_sharing_managers=$2 WHERE id=$1", [auth.tenantId, body.managersMayShare]);
    await client.query(`INSERT INTO location_share_audit(tenant_id,share_id,action,actor_id,detail)
      VALUES($1,NULL,'policy_changed',$2,$3)`, [auth.tenantId, auth.userId, `managersMayShare=${body.managersMayShare}`]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
  return policy(auth);
}

// Resolves a public token to an active share on an active tenant and non-archived vehicle.
async function activeShare(token) {
  if (!validToken(token)) fail(404, "This location link is not valid.");
  const { rows: [row] } = await pool.query(`SELECT s.*,v.traccar_device_id,v.gps_installed_at,v.archived_at,t.status AS tenant_status
    FROM location_shares s JOIN vehicles v ON (v.id,v.tenant_id)=(s.vehicle_id,s.tenant_id) JOIN tenants t ON t.id=s.tenant_id
    WHERE s.token_hash=$1`, [digest(token)]);
  if (!row) fail(404, "This location link is not valid.");
  if (row.revoked_at || new Date(row.expires_at).getTime() <= Date.now() || row.archived_at || row.tenant_status !== "active") {
    fail(410, "This location link has expired or was revoked.");
  }
  return row;
}

async function unlock(body) {
  if (!body || typeof body !== "object" || Object.keys(body).some(key => !["token", "pin"].includes(key))) fail(400, "Invalid request.");
  const share = await activeShare(body.token);
  if (!share.pin_hash) fail(400, "This link does not use a PIN.");
  const now = Date.now();
  if (share.locked_until && new Date(share.locked_until).getTime() > now) fail(429, "Too many incorrect PINs. Try again later.");
  if (typeof body.pin !== "string" || !/^\d{4,8}$/.test(body.pin) || !await pinMatches(body.pin, share.pin_hash)) {
    const { rows: [updated] } = await pool.query(`UPDATE location_shares SET
        failed_pin_attempts=CASE WHEN failed_pin_attempts+1>=$2 THEN 0 ELSE failed_pin_attempts+1 END,
        locked_until=CASE WHEN failed_pin_attempts+1>=$2 THEN clock_timestamp()+make_interval(secs=>$3) ELSE locked_until END
      WHERE id=$1 RETURNING locked_until>clock_timestamp() AS locked`, [share.id, PIN_ATTEMPTS, PIN_LOCK_MS / 1000]);
    if (updated.locked) {
      await pool.query("INSERT INTO location_share_audit(tenant_id,share_id,action) VALUES($1,$2,'pin_locked')", [share.tenant_id, share.id]);
      fail(429, "Too many incorrect PINs. Try again later.");
    }
    fail(401, "Incorrect PIN.", { pinRequired: true });
  }
  await pool.query("UPDATE location_shares SET failed_pin_attempts=0 WHERE id=$1", [share.id]);
  const expires = Math.min(now + ACCESS_MS, new Date(share.expires_at).getTime());
  return { access: signAccess(share, expires), accessExpiresAt: new Date(expires).toISOString() };
}

// The only recipient-visible projection. Never add identifiers, SIM, driver, history or controls.
function project(share, position, now) {
  const base = { label: share.label, expiresAt: share.expires_at, serverTime: new Date(now).toISOString() };
  if (!position) return { ...base, positionStatus: "unavailable", position: null };
  const fix = Date.parse(position.fixTime);
  const live = now - fix <= LIVE_MS;
  const round = value => Math.round(value * 1e5) / 1e5;
  return { ...base, positionStatus: live ? "live" : "last_known", position: {
    latitude: round(position.latitude), longitude: round(position.longitude), fixTime: new Date(fix).toISOString(),
    ageSeconds: Math.max(0, Math.floor((now - fix) / 1000)),
    // Speed and direction are shown only when enabled and the fix is live; stale values are withheld.
    ...(share.show_speed && live && Number.isFinite(position.speed) && { speedKmh: Math.round(position.speed * 1.852) }),
    ...(share.show_heading && live && Number.isFinite(position.course) && { course: Math.round(position.course) % 360 }),
  } };
}

async function view(body) {
  if (!body || typeof body !== "object" || Object.keys(body).some(key => !["token", "access"].includes(key))) fail(400, "Invalid request.");
  const share = await activeShare(body.token);
  const now = Date.now();
  if (share.pin_hash && !accessValid(share, body.access, now)) fail(401, "Enter the PIN to view this location.", { pinRequired: true });
  let position = null;
  if (share.traccar_device_id && share.gps_installed_at) {
    try {
      const positions = await traccarService.getPositions();
      position = scopedLatestPositions(positions, [{ id: share.vehicle_id, traccar_device_id: share.traccar_device_id,
        gps_installed_at: share.gps_installed_at }], now).get(String(share.vehicle_id))?.position ?? null;
    } catch { position = null; }
  }
  // Recheck after provider I/O so a revocation during the read is honoured.
  const current = await activeShare(body.token);
  if (current.revision !== share.revision) fail(410, "This location link has expired or was revoked.");
  await pool.query("UPDATE location_shares SET view_count=view_count+1,last_viewed_at=clock_timestamp() WHERE id=$1", [share.id]);
  return project(share, position, now);
}

module.exports = { SharingError, MAX_MINUTES, list, create, revoke, policy, setPolicy, unlock, view, project, canShare };
