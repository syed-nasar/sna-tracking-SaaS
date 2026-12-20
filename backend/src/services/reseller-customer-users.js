// PO Decision 4 (VEH-ON-BEHALF-01): Reseller administrators manage the users of their assigned
// customers under their own identity. They never see or set a customer password: new users receive
// a one-time invitation and choose their own password. Every change is recorded in reseller_audit.
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { fail, transaction } = require("./gps-inventory.service");
const { lockReseller } = require("./resellers");
const { queueInvitation, manualInvitation } = require("./company-invitation-email");

const ROLES = ["tenant_admin", "manager", "viewer"];
const FIELDS = `u.id,u.full_name AS "fullName",u.email,u.role,u.is_active AS "isActive",u.created_at AS "createdAt",
  EXISTS(SELECT 1 FROM user_invitations i WHERE i.user_id=u.id AND i.tenant_id=u.tenant_id
    AND i.used_at IS NULL AND i.expires_at>clock_timestamp()) AS "invitationPending"`;

const name = value => typeof value === "string" && !value.includes("\0") && value.trim().length > 0 && value.trim().length <= 150;
const email = value => typeof value === "string" && value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const plain = body => body && typeof body === "object" && !Array.isArray(body);

async function audit(client, auth, action, userId, details) {
  await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
    VALUES($1,$2,$3,$4,$5::jsonb)`, [auth.resellerId, auth.id, action, userId, JSON.stringify(details)]);
}

// The customer must be assigned to this reseller; out-of-scope customers are indistinguishable from missing ones.
async function customer(client, auth, tenantId, lock = false) {
  const { rows: [row] } = await client.query(`SELECT id,status,customer_type,
    (SELECT slug FROM resellers WHERE id=$2) AS reseller_slug FROM tenants WHERE id=$1 AND reseller_id=$2
    ${lock ? "FOR UPDATE" : ""}`, [tenantId, auth.resellerId]);
  if (!row) fail(404, "Customer not found.");
  return row;
}

function writable(tenant) {
  if (tenant.status !== "active") fail(409, "The customer account must be active.");
  if (tenant.customer_type !== "business") fail(409, "User administration is available for Business customers only.");
}

async function list(auth, tenantId) {
  await customer(pool, auth, tenantId);
  const { rows } = await pool.query(`SELECT ${FIELDS} FROM users u WHERE u.tenant_id=$1 ORDER BY u.id`, [tenantId]);
  return { items: rows };
}

async function invite(auth, tenantId, body) {
  if (!plain(body) || Object.keys(body).some(key => !["fullName", "email", "role"].includes(key)) ||
      !name(body.fullName) || !email(body.email) || !ROLES.includes(body.role)) fail(400, "Enter a valid name, email and role.");
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  // Prevents sign-in until the invited person accepts and chooses a password.
  const disabled = await bcrypt.hash(crypto.randomBytes(48).toString("hex"), 12);
  return transaction(async client => {
    await lockReseller(client, auth);
    const tenant = await customer(client, auth, tenantId, true);
    writable(tenant);
    const { rows: [user] } = await client.query(`INSERT INTO users(tenant_id,full_name,email,password_hash,role,is_active)
      VALUES($1,$2,$3,$4,$5,false) RETURNING id`, [tenantId, body.fullName.trim(), body.email.trim().toLowerCase(), disabled, body.role]);
    const { rows: [invitation] } = await client.query(`INSERT INTO user_invitations(tenant_id,user_id,token_hash,expires_at,created_by_reseller_admin_id)
      VALUES($1,$2,$3,NOW()+INTERVAL '24 hours',$4) RETURNING id,expires_at`, [tenantId, user.id, tokenHash, auth.id]);
    const deliveryStatus = await queueInvitation(client, invitation.id, token, true);
    await audit(client, auth, "customer_user.invited", user.id, { tenantId: String(tenantId), role: body.role, invitationId: String(invitation.id) });
    const { rows: [created] } = await client.query(`SELECT ${FIELDS} FROM users u WHERE u.id=$1`, [user.id]);
    return { user: created, invitation: { id: invitation.id, expiresAt: invitation.expires_at, deliveryStatus,
      ...manualInvitation(token, tenant.reseller_slug) } };
  });
}

async function update(auth, tenantId, userId, body) {
  const keys = plain(body) ? Object.keys(body) : [];
  if (!keys.length || keys.some(key => !["fullName", "role", "isActive"].includes(key)) ||
      (body.fullName !== undefined && !name(body.fullName)) || (body.role !== undefined && !ROLES.includes(body.role)) ||
      (body.isActive !== undefined && typeof body.isActive !== "boolean")) fail(400, "Invalid user changes.");
  return transaction(async client => {
    await lockReseller(client, auth);
    writable(await customer(client, auth, tenantId, true));
    const { rows: [current] } = await client.query(`SELECT id,full_name,role,is_active,
      EXISTS(SELECT 1 FROM user_invitations i WHERE i.user_id=u.id AND i.tenant_id=u.tenant_id
        AND i.used_at IS NULL AND i.expires_at>clock_timestamp()) AS pending
      FROM users u WHERE tenant_id=$1 AND id=$2 FOR UPDATE`, [tenantId, userId]);
    if (!current) fail(404, "User not found.");
    const next = { full_name: body.fullName?.trim() ?? current.full_name, role: body.role ?? current.role,
      is_active: body.isActive ?? current.is_active };
    if (next.is_active && !current.is_active && current.pending) {
      fail(409, "This user has not accepted the invitation yet. Activation happens when the invitation is accepted.");
    }
    if (current.role === "tenant_admin" && current.is_active && (next.role !== "tenant_admin" || !next.is_active)) {
      const { rows: [{ count }] } = await client.query(`SELECT count(*)::int AS count FROM users
        WHERE tenant_id=$1 AND role='tenant_admin' AND is_active`, [tenantId]);
      if (count <= 1) fail(409, "The customer must keep at least one active administrator.");
    }
    await client.query("UPDATE users SET full_name=$3,role=$4,is_active=$5,updated_at=NOW() WHERE tenant_id=$1 AND id=$2",
      [tenantId, userId, next.full_name, next.role, next.is_active]);
    if (!next.is_active) {
      // A deactivated person cannot activate the account through an invitation that is still open.
      const { rows: open } = await client.query(`UPDATE user_invitations SET used_at=NOW()
        WHERE tenant_id=$1 AND user_id=$2 AND used_at IS NULL RETURNING id`, [tenantId, userId]);
      if (open.length) await client.query(`UPDATE company_invitation_email SET status='cancelled',payload=NULL,
        updated_at=clock_timestamp() WHERE invitation_id=ANY($1::bigint[]) AND status='pending'`, [open.map(row => row.id)]);
    }
    const before = { fullName: current.full_name, role: current.role, isActive: current.is_active };
    const after = { fullName: next.full_name, role: next.role, isActive: next.is_active };
    await audit(client, auth, "customer_user.updated", userId, { tenantId: String(tenantId), before, after });
    const { rows: [updated] } = await client.query(`SELECT ${FIELDS} FROM users u WHERE u.id=$1`, [userId]);
    return updated;
  });
}

module.exports = { list, invite, update, ROLES };
