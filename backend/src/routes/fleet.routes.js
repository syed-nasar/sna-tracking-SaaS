const express = require("express");
const pool = require("../config/db");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const R = require("../services/resellers");

const driverFields = 'id, full_name AS "fullName", phone, license_number AS "licenseNumber", is_active AS "isActive"';

function validId(value) {
  return typeof value === "string" && /^[1-9][0-9]{0,18}$/.test(value) &&
    BigInt(value) <= 9223372036854775807n;
}

function validText(value, max, required = false) {
  if (value === null) return !required;
  return typeof value === "string" && !value.includes("\0") &&
    value.trim().length <= max && (!required || Boolean(value.trim()));
}

function bodyFields(body, allowed) {
  return body && typeof body === "object" && !Array.isArray(body) &&
    Object.keys(body).length > 0 && Object.keys(body).every((key) => allowed.includes(key));
}

class ScopeError extends Error { constructor(status, message) { super(message); this.status = status; } }

function failure(res, error) {
  // Scope and reseller-session failures carry their own status (database errors never do).
  if (error instanceof ScopeError || (Number.isInteger(error.status) && error.status < 500)) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error.code === "23505") return res.status(409).json({ message: "A record with that name or assignment already exists" });
  if (error.code === "23503") return res.status(404).json({ message: "Related fleet record was not found" });
  console.error("Fleet operation failed:", error.code);
  return res.status(500).json({ message: "Fleet operation failed" });
}

function notFound(res) {
  return res.status(404).json({ message: "Fleet record not found" });
}

function invalid(res) {
  return res.status(400).json({ message: "Invalid fleet details" });
}

// The scope supplies the tenant and, for every write, runs first inside the write's transaction (to
// revalidate the operator) and records the change after it, in the same transaction.
const tenantScope = {
  tenantId: req => req.auth.tenantId,
  begin: async () => {},
  record: async () => {},
};

// VEH-ON-BEHALF-01 (PO Decision 4): a Reseller administrator manages drivers, groups and vehicle fleet
// details for an assigned, active Business customer, under the reseller's own identity, audited in
// reseller_audit. The customer comes from the URL but is always checked against the reseller's session.
const resellerScope = {
  tenantId: req => req.params.tenantId,
  begin: async (client, req) => {
    await R.lockReseller(client, req.resellerAuth);
    const { rows: [tenant] } = await client.query("SELECT status FROM tenants WHERE id=$1 AND reseller_id=$2 AND customer_type='business' FOR SHARE",
      [req.params.tenantId, req.resellerAuth.resellerId]);
    if (!tenant) throw new ScopeError(404, "Customer not found.");
    if (tenant.status !== "active") throw new ScopeError(409, "This operation requires an active customer.");
  },
  record: async (client, req, action, targetId, details) => {
    await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
      VALUES($1,$2,$3,$4,$5::jsonb)`, [req.resellerAuth.resellerId, req.resellerAuth.id, action, targetId,
      JSON.stringify({ tenantId: String(req.params.tenantId), ...details })]);
  },
};

async function transaction(operation) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

function build(scope, guards) {
  const router = express.Router({ mergeParams: true });
  router.use(...guards.read);
  const write = guards.write;
  const tenant = scope.tenantId;
  const writeTransaction = (req, operation) => transaction(async client => {
    await scope.begin(client, req);
    return operation(client);
  });

  router.get("/groups", async (req, res) => {
    try {
      const { rows } = await pool.query(
        // AUTODEV-02: counts let the deletion dialog state its consequences (current vehicles become ungrouped;
        // alert rules scoped to the group are deleted with it, as the existing schema cascades).
        `SELECT g.id, g.name,
           (SELECT count(*) FROM vehicles v WHERE v.tenant_id = g.tenant_id AND v.group_id = g.id AND v.archived_at IS NULL)::integer AS "vehicleCount",
           (SELECT count(*) FROM alert_rules r WHERE r.tenant_id = g.tenant_id AND r.group_id = g.id)::integer AS "alertRuleCount"
         FROM vehicle_groups g WHERE g.tenant_id = $1 ORDER BY lower(g.name), g.id`,
        [tenant(req)]
      );
      return res.json(rows);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.post("/groups", write, async (req, res) => {
    if (!bodyFields(req.body, ["name"]) || !validText(req.body.name, 100, true)) return invalid(res);
    try {
      const group = await writeTransaction(req, async client => {
        const { rows } = await client.query(
          "INSERT INTO vehicle_groups (tenant_id, name) VALUES ($1, $2) RETURNING id, name",
          [tenant(req), req.body.name.trim()]
        );
        await scope.record(client, req, "group.created", rows[0].id, { after: rows[0] });
        return rows[0];
      });
      return res.status(201).json(group);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.patch("/groups/:id", write, async (req, res) => {
    if (!validId(req.params.id) || !bodyFields(req.body, ["name"]) ||
        !validText(req.body.name, 100, true)) return invalid(res);
    try {
      const group = await writeTransaction(req, async client => {
        const { rows } = await client.query(
          "UPDATE vehicle_groups SET name = $3 WHERE tenant_id = $1 AND id = $2 RETURNING id, name",
          [tenant(req), req.params.id, req.body.name.trim()]
        );
        if (rows.length) await scope.record(client, req, "group.renamed", rows[0].id, { after: rows[0] });
        return rows[0];
      });
      return group ? res.json(group) : notFound(res);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.delete("/groups/:id", write, async (req, res) => {
    if (!validId(req.params.id)) return invalid(res);
    try {
      const deleted = await writeTransaction(req, async client => {
        // D-11 (owner decision, 23 December 2026): an enabled alert rule scoped to the group blocks deletion until it is
        // reassigned, disabled or deleted. Rules are never removed as a side effect of an active dependency.
        const { rows: active } = await client.query(
          "SELECT id,name FROM alert_rules WHERE tenant_id = $1 AND group_id = $2 AND enabled ORDER BY id FOR UPDATE", [tenant(req), req.params.id]);
        if (active.length) {
          const error = new Error("Enabled alert rules use this group. Reassign, disable or delete them first.");
          error.status = 409; error.rules = active.map(rule => ({ id: String(rule.id), name: rule.name }));
          throw error;
        }
        // AUTODEV-02: the schema deletes group-scoped alert rules with the group. Only disabled rules remain here; delete them
        // explicitly first so each removal is recorded in the alert configuration audit like any other rule deletion.
        const { rows: rules } = await client.query(
          "DELETE FROM alert_rules WHERE tenant_id = $1 AND group_id = $2 AND EXISTS (SELECT 1 FROM vehicle_groups WHERE tenant_id = $1 AND id = $2) RETURNING id",
          [tenant(req), req.params.id]);
        for (const rule of rules) {
          await client.query("INSERT INTO alert_config_audit(tenant_id,actor_id,action,target_id) VALUES($1,$2,'rules_deleted',$3)",
            [tenant(req), req.auth?.userId ?? null, rule.id]);
        }
        const { rows } = await client.query("DELETE FROM vehicle_groups WHERE tenant_id = $1 AND id = $2 RETURNING id, name",
          [tenant(req), req.params.id]);
        if (rows.length) await scope.record(client, req, "group.deleted", rows[0].id,
          { before: rows[0], alertRulesDeleted: rules.map(rule => String(rule.id)) });
        return rows.length > 0;
      });
      return deleted ? res.status(204).end() : notFound(res);
    } catch (error) {
      if (error.status === 409 && error.rules) return res.status(409).json({ message: error.message, rules: error.rules });
      return failure(res, error);
    }
  });

  router.get("/drivers", async (req, res) => {
    try {
      const { rows } = await pool.query(
        // AUTODEV-02: each driver's current assignment (at most one open assignment per vehicle; a driver may hold several).
        `SELECT ${driverFields},
           COALESCE((SELECT json_agg(json_build_object('vehicleId', v.id::text, 'vehicleName', v.name) ORDER BY lower(v.name), v.id)
             FROM driver_assignments a JOIN vehicles v ON (v.id, v.tenant_id) = (a.vehicle_id, a.tenant_id)
             WHERE a.tenant_id = drivers.tenant_id AND a.driver_id = drivers.id AND a.ended_at IS NULL), '[]'::json) AS "currentVehicles"
         FROM drivers WHERE tenant_id = $1 ORDER BY lower(full_name), id`,
        [tenant(req)]
      );
      return res.json(rows);
    } catch (error) {
      return failure(res, error);
    }
  });

  function validDriver(body) {
    return bodyFields(body, ["fullName", "phone", "licenseNumber"]) &&
      validText(body.fullName, 150, true) && validText(body.phone ?? null, 30) &&
      validText(body.licenseNumber ?? null, 50);
  }

  router.post("/drivers", write, async (req, res) => {
    if (!validDriver(req.body)) return invalid(res);
    const { fullName, phone, licenseNumber } = req.body;
    try {
      const driver = await writeTransaction(req, async client => {
        const { rows } = await client.query(
          `INSERT INTO drivers (tenant_id, full_name, phone, license_number)
           VALUES ($1, $2, $3, $4) RETURNING ${driverFields}`,
          [tenant(req), fullName.trim(), phone?.trim() || null, licenseNumber?.trim() || null]
        );
        await scope.record(client, req, "driver.created", rows[0].id, { after: rows[0] });
        return rows[0];
      });
      return res.status(201).json(driver);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.patch("/drivers/:id", write, async (req, res) => {
    if (!validId(req.params.id) || !validDriver(req.body)) return invalid(res);
    const { fullName, phone, licenseNumber } = req.body;
    try {
      const driver = await writeTransaction(req, async client => {
        const { rows } = await client.query(
          `UPDATE drivers SET full_name = $3,
             phone = CASE WHEN $4 THEN $5 ELSE phone END,
             license_number = CASE WHEN $6 THEN $7 ELSE license_number END
           WHERE tenant_id = $1 AND id = $2 RETURNING ${driverFields}`,
          [tenant(req), req.params.id, fullName.trim(), phone !== undefined, phone?.trim() || null,
            licenseNumber !== undefined, licenseNumber?.trim() || null]
        );
        if (rows.length) await scope.record(client, req, "driver.updated", rows[0].id, { after: rows[0] });
        return rows[0];
      });
      return driver ? res.json(driver) : notFound(res);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.patch("/drivers/:id/deactivate", write, async (req, res) => {
    if (!validId(req.params.id)) return invalid(res);
    const params = [tenant(req), req.params.id];
    try {
      const driver = await writeTransaction(req, async (client) => {
        const { rows } = await client.query(
          `UPDATE drivers SET is_active = FALSE WHERE tenant_id = $1 AND id = $2 RETURNING ${driverFields}`,
          params
        );
        if (!rows.length) return null;
        await client.query(
          `UPDATE driver_assignments SET ended_at = GREATEST(clock_timestamp(), started_at)
           WHERE tenant_id = $1 AND driver_id = $2 AND ended_at IS NULL`, params
        );
        await scope.record(client, req, "driver.deactivated", rows[0].id, { after: rows[0] });
        return rows[0];
      });
      return driver ? res.json(driver) : notFound(res);
    } catch (error) {
      return failure(res, error);
    }
  });

  // AUTODEV-02: reactivation is the inverse of deactivation, under the same write permission and audit trail. It
  // restores the driver's availability only; assignments ended at deactivation stay ended and history is untouched.
  router.patch("/drivers/:id/reactivate", write, async (req, res) => {
    if (!validId(req.params.id)) return invalid(res);
    const params = [tenant(req), req.params.id];
    try {
      const driver = await writeTransaction(req, async (client) => {
        const { rows } = await client.query(
          `SELECT is_active FROM drivers WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, params
        );
        if (!rows.length) return null;
        if (rows[0].is_active) return 409;
        const updated = await client.query(
          `UPDATE drivers SET is_active = TRUE WHERE tenant_id = $1 AND id = $2 RETURNING ${driverFields}`, params
        );
        await scope.record(client, req, "driver.reactivated", updated.rows[0].id, { after: updated.rows[0] });
        return updated.rows[0];
      });
      if (driver === 409) return res.status(409).json({ message: "This driver is already active." });
      return driver ? res.json(driver) : notFound(res);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.get("/drivers/:id/assignments", async (req, res) => {
    if (!validId(req.params.id)) return invalid(res);
    const { before = null, status = "all" } = req.query;
    if ((before !== null && !validId(before)) || !["all", "current", "completed"].includes(status)) return invalid(res);
    try {
      const params = [tenant(req), req.params.id];
      const driver = await pool.query("SELECT id FROM drivers WHERE tenant_id = $1 AND id = $2", params);
      if (!driver.rowCount) return notFound(res);
      const { rows } = await pool.query(
        `SELECT a.id, a.vehicle_id AS "vehicleId", v.name AS "vehicleName",
                a.started_at AS "startedAt", a.ended_at AS "endedAt"
         FROM driver_assignments a JOIN vehicles v ON (v.id, v.tenant_id) = (a.vehicle_id, a.tenant_id)
         WHERE a.tenant_id = $1 AND a.driver_id = $2 AND ($3::bigint IS NULL OR a.id < $3)
           AND ($4 = 'all' OR ($4 = 'current' AND a.ended_at IS NULL) OR ($4 = 'completed' AND a.ended_at IS NOT NULL))
         ORDER BY a.id DESC LIMIT 51`,
        [...params, before, status]
      );
      const assignments = rows.slice(0, 50);
      return res.json({ assignments, nextCursor: rows.length > 50 ? assignments.at(-1).id : null });
    } catch (error) {
      return failure(res, error);
    }
  });

  router.patch("/vehicles/:id/details", write, async (req, res) => {
    const body = req.body;
    if (!validId(req.params.id) || !bodyFields(body, ["groupId", "fleetNumber", "operationalNotes"]) ||
        (body.groupId != null && !validId(body.groupId)) ||
        !validText(body.fleetNumber ?? null, 50) || !validText(body.operationalNotes ?? null, 2000)) {
      return invalid(res);
    }
    try {
      const tenantId = tenant(req);
      const updated = await writeTransaction(req, async (client) => {
        if (body.groupId != null) {
          // Group deletion locks the group before clearing its vehicle references.
          const group = await client.query(
            "SELECT id FROM vehicle_groups WHERE tenant_id = $1 AND id = $2 FOR KEY SHARE",
            [tenantId, body.groupId]
          );
          if (!group.rowCount) return false;
        }
        const result = await client.query(
          `UPDATE vehicles SET group_id = CASE WHEN $3 THEN $4 ELSE group_id END,
             fleet_number = CASE WHEN $5 THEN $6 ELSE fleet_number END,
             operational_notes = CASE WHEN $7 THEN $8 ELSE operational_notes END, updated_at = NOW()
           WHERE tenant_id = $1 AND id = $2 AND archived_at IS NULL`,
          [tenantId, req.params.id, body.groupId !== undefined, body.groupId ?? null,
            body.fleetNumber !== undefined, body.fleetNumber?.trim() || null,
            body.operationalNotes !== undefined, body.operationalNotes?.trim() || null]
        );
        if (result.rowCount) await scope.record(client, req, "vehicle.fleet_details_updated", req.params.id, { changed: Object.keys(body) });
        return result.rowCount > 0;
      });
      return updated ? res.status(204).end() : notFound(res);
    } catch (error) {
      return failure(res, error);
    }
  });

  router.put("/vehicles/:id/driver", write, async (req, res) => {
    const vehicleId = req.params.id;
    if (!validId(vehicleId) || !bodyFields(req.body, ["driverId"]) ||
        (req.body.driverId !== null && !validId(req.body.driverId))) return invalid(res);
    const { driverId } = req.body;
    const tenantId = tenant(req);
    try {
      const status = await writeTransaction(req, async (client) => {
        if (driverId !== null) {
          // Serialize assignment with deactivation of the selected driver.
          const driver = await client.query(
            "SELECT is_active FROM drivers WHERE tenant_id = $1 AND id = $2 FOR UPDATE", [tenantId, driverId]
          );
          if (!driver.rowCount) return 404;
          if (!driver.rows[0].is_active) return 409;
        }
        const params = [tenantId, vehicleId];
        const vehicle = await client.query("SELECT id FROM vehicles WHERE tenant_id = $1 AND id = $2 AND archived_at IS NULL FOR UPDATE", params);
        if (!vehicle.rowCount) return 404;

        const current = await client.query(
          `SELECT driver_id FROM driver_assignments
           WHERE tenant_id = $1 AND vehicle_id = $2 AND ended_at IS NULL`, params
        );
        if ((current.rows[0]?.driver_id ?? null) === driverId) return 204;
        await client.query(
          `WITH changed AS (
             UPDATE driver_assignments SET ended_at = GREATEST(clock_timestamp(), started_at)
             WHERE tenant_id = $1 AND vehicle_id = $2 AND ended_at IS NULL
             RETURNING ended_at
           )
           INSERT INTO driver_assignments (tenant_id, vehicle_id, driver_id, started_at)
           SELECT $1, $2, $3::bigint, COALESCE((SELECT ended_at FROM changed), clock_timestamp())
           WHERE $3::bigint IS NOT NULL`,
          [...params, driverId]
        );
        await scope.record(client, req, "vehicle.driver_assigned", vehicleId,
          { fromDriverId: current.rows[0]?.driver_id ?? null, toDriverId: driverId });
        return 204;
      });
      if (status === 404) return notFound(res);
      if (status === 409) return res.status(409).json({ message: "Driver is inactive" });
      return res.status(204).end();
    } catch (error) {
      return failure(res, error);
    }
  });

  return router;
}

const tenantRouter = build(tenantScope, {
  read: [requireAuth, authorize("vehicles:read"), (req, res, next) => {
    if (req.auth.customerType !== "business") {
      return res.status(403).json({ message: "Fleet operations require a Business account" });
    }
    next();
  }],
  write: authorize("vehicles:write"),
});

// Reads also confirm scope, so another reseller's customer, a Personal customer or a missing one is a 404.
const resellerRouter = build(resellerScope, {
  read: [R.requireReseller, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!validId(req.params.tenantId)) return res.status(400).json({ message: "Invalid customer ID." });
    try {
      const { rowCount } = await pool.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2 AND customer_type='business'",
        [req.params.tenantId, req.resellerAuth.resellerId]);
      return rowCount ? next() : res.status(404).json({ message: "Customer not found." });
    } catch (error) { return failure(res, error); }
  }],
  write: (req, res, next) => next(),
});

module.exports = tenantRouter;
module.exports.reseller = resellerRouter;
