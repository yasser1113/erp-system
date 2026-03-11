/**
 * RBAC Enterprise Matrix + Settings Center + Alerts Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * RBAC:
 *  - 5 roles: cashier, sales, accountant, manager, admin
 *  - 8 permission types per module
 *  - Runtime permission check helper
 *
 * Settings:
 *  - System-wide configuration (VAT rate, fiscal year, credit limits, etc.)
 *  - Audit log for all changes
 *
 * Alerts:
 *  - 9 alert types
 *  - Mark as read / resolve
 *  - Dashboard summary
 */

import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { writeAuditLog } from "../accounting-engine";

// ─────────────────────────────────────────────────────────────────────────────
// RBAC Router
// ─────────────────────────────────────────────────────────────────────────────

export const rbacRouter = router({

  // Get all permissions for a role
  getPermissions: protectedProcedure
    .input(z.object({
      roleName: z.enum(["cashier", "sales", "accountant", "manager", "admin"]).optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const rows = input.roleName
        ? await db.execute(sql`
            SELECT * FROM role_permissions WHERE roleName = ${input.roleName}
            ORDER BY module ASC
          `)
        : await db.execute(sql`
            SELECT * FROM role_permissions ORDER BY roleName, module ASC
          `);

      const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
      return arr;
    }),

  // Update a specific permission
  updatePermission: protectedProcedure
    .input(z.object({
      roleName: z.enum(["cashier", "sales", "accountant", "manager", "admin"]),
      module: z.string(),
      canView: z.boolean().optional(),
      canCreate: z.boolean().optional(),
      canEdit: z.boolean().optional(),
      canPost: z.boolean().optional(),
      canReverse: z.boolean().optional(),
      canOverridePin: z.boolean().optional(),
      canViewCost: z.boolean().optional(),
      canDelete: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Only admin can modify permissions
      if (ctx.user.role !== "admin") {
        throw new Error("Only administrators can modify role permissions");
      }

      await db.execute(sql`
        INSERT INTO role_permissions (
          roleName, module, canView, canCreate, canEdit, canPost,
          canReverse, canOverridePin, canViewCost, canDelete
        ) VALUES (
          ${input.roleName}, ${input.module},
          ${input.canView ? 1 : 0}, ${input.canCreate ? 1 : 0},
          ${input.canEdit ? 1 : 0}, ${input.canPost ? 1 : 0},
          ${input.canReverse ? 1 : 0}, ${input.canOverridePin ? 1 : 0},
          ${input.canViewCost ? 1 : 0}, ${input.canDelete ? 1 : 0}
        )
        ON DUPLICATE KEY UPDATE
          canView = VALUES(canView), canCreate = VALUES(canCreate),
          canEdit = VALUES(canEdit), canPost = VALUES(canPost),
          canReverse = VALUES(canReverse), canOverridePin = VALUES(canOverridePin),
          canViewCost = VALUES(canViewCost), canDelete = VALUES(canDelete),
          updatedAt = NOW()
      `);

      await writeAuditLog({
        userId: ctx.user.id,
        action: "update_permission",
        tableName: "role_permissions",
        newValues: input,
      });

      return { success: true };
    }),

  // Check permission for current user
  checkPermission: protectedProcedure
    .input(z.object({
      module: z.string(),
      action: z.enum(["view", "create", "edit", "post", "reverse", "overridePin", "viewCost", "delete"]),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { allowed: ctx.user.role === "admin" };

      const role = ctx.user.role ?? "sales";
      const [row] = await db.execute(sql`
        SELECT * FROM role_permissions WHERE roleName = ${role} AND module = ${input.module} LIMIT 1
      `);

      if (!row) return { allowed: role === "admin" };
      const perm = row as any;

      const fieldMap: Record<string, string> = {
        view: "canView", create: "canCreate", edit: "canEdit", post: "canPost",
        reverse: "canReverse", overridePin: "canOverridePin",
        viewCost: "canViewCost", delete: "canDelete",
      };

      const field = fieldMap[input.action];
      return { allowed: Boolean(perm[field]) };
    }),

  // Get permission matrix (all roles × all modules)
  getMatrix: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    if (ctx.user.role !== "admin") {
      throw new Error("Access denied");
    }

    const rows = await db.execute(sql`
      SELECT * FROM role_permissions ORDER BY roleName, module
    `);
    const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
    return arr;
  }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Settings Router
// ─────────────────────────────────────────────────────────────────────────────

export const settingsRouter = router({

  getAll: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const rows = await db.execute(sql`
      SELECT * FROM system_settings ORDER BY category, settingKey
    `);
    const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);

    // Convert to key-value map
    const settings: Record<string, any> = {};
    for (const row of arr) {
      const r = row as any;
      settings[r.settingKey] = {
        value: r.settingValue,
        type: r.valueType,
        category: r.category,
        description: r.description,
      };
    }
    return settings;
  }),

  update: protectedProcedure
    .input(z.object({
      key: z.string(),
      value: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (ctx.user.role !== "admin") {
        throw new Error("Only managers and admins can modify settings");
      }

      // Get old value for audit
      const [oldRow] = await db.execute(sql`
        SELECT settingValue FROM system_settings WHERE settingKey = ${input.key} LIMIT 1
      `);

      await db.execute(sql`
        UPDATE system_settings SET settingValue = ${input.value}, updatedAt = NOW()
        WHERE settingKey = ${input.key}
      `);

      await writeAuditLog({
        userId: ctx.user.id,
        action: "update_setting",
        tableName: "system_settings",
        oldValues: { value: (oldRow as any)?.settingValue },
        newValues: { key: input.key, value: input.value },
      });

      return { success: true };
    }),

  getByCategory: protectedProcedure
    .input(z.object({ category: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const rows = await db.execute(sql`
        SELECT * FROM system_settings WHERE category = ${input.category} ORDER BY settingKey
      `);
      const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
      return arr;
    }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Alerts Router
// ─────────────────────────────────────────────────────────────────────────────

export const alertsRouter = router({

  // List alerts with filters
  list: protectedProcedure
    .input(z.object({
      isRead: z.boolean().optional(),
      isResolved: z.boolean().optional(),
      severity: z.enum(["info", "warning", "critical"]).optional(),
      alertType: z.string().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const conditions: string[] = ["1=1"];
      if (input.isRead !== undefined) conditions.push(`isRead = ${input.isRead ? 1 : 0}`);
      if (input.isResolved !== undefined) conditions.push(`isResolved = ${input.isResolved ? 1 : 0}`);
      if (input.severity) conditions.push(`severity = '${input.severity}'`);
      if (input.alertType) conditions.push(`alertType = '${input.alertType}'`);

      const where = conditions.join(" AND ");
      const offset = (input.page - 1) * input.pageSize;

      const rows = await db.execute(sql.raw(`
        SELECT * FROM system_alerts WHERE ${where}
        ORDER BY createdAt DESC
        LIMIT ${input.pageSize} OFFSET ${offset}
      `));

      const [countRow] = await db.execute(sql.raw(`
        SELECT COUNT(*) as total FROM system_alerts WHERE ${where}
      `));

      const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
      return {
        alerts: arr,
        total: Number((countRow as any)?.total ?? 0),
      };
    }),

  // Dashboard summary (unread counts by severity)
  summary: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const rows = await db.execute(sql`
      SELECT
        severity,
        COUNT(*) as total,
        SUM(CASE WHEN isRead = 0 THEN 1 ELSE 0 END) as unread,
        SUM(CASE WHEN isResolved = 0 THEN 1 ELSE 0 END) as unresolved
      FROM system_alerts
      GROUP BY severity
    `);

    const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);

    const [recentRow] = await db.execute(sql`
      SELECT COUNT(*) as cnt FROM system_alerts
      WHERE isRead = 0 AND createdAt >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
    `);

    return {
      bySeverity: arr,
      unreadLast24h: Number((recentRow as any)?.cnt ?? 0),
    };
  }),

  // Mark as read
  markRead: protectedProcedure
    .input(z.object({
      ids: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (input.ids.length === 0) return { success: true };

      const idList = input.ids.join(",");
      await db.execute(sql.raw(`
        UPDATE system_alerts SET isRead = 1 WHERE id IN (${idList})
      `));

      return { success: true };
    }),

  // Mark all as read
  markAllRead: protectedProcedure.mutation(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    await db.execute(sql`UPDATE system_alerts SET isRead = 1 WHERE isRead = 0`);
    return { success: true };
  }),

  // Resolve alert
  resolve: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await db.execute(sql`
        UPDATE system_alerts
        SET isResolved = 1, resolvedBy = ${ctx.user.id}, resolvedAt = NOW()
        WHERE id = ${input.id}
      `);

      return { success: true };
    }),

  // Create alert (internal use – also exported as function)
  create: protectedProcedure
    .input(z.object({
      alertType: z.string(),
      severity: z.enum(["info", "warning", "critical"]),
      entityType: z.string().optional(),
      entityId: z.number().optional(),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const result = await db.execute(sql`
        INSERT INTO system_alerts (
          alertType, severity, entityType, entityId, message, details, createdBy, createdAt
        ) VALUES (
          ${input.alertType}, ${input.severity},
          ${input.entityType ?? null}, ${input.entityId ?? null},
          ${input.message}, ${input.details ? JSON.stringify(input.details) : null},
          ${ctx.user.id}, NOW()
        )
      `);

      return { alertId: (result as any).insertId };
    }),

  // Delete old resolved alerts (cleanup)
  cleanup: protectedProcedure
    .input(z.object({ daysOld: z.number().default(30) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (ctx.user.role !== "admin") throw new Error("Admin only");

      const result = await db.execute(sql`
        DELETE FROM system_alerts
        WHERE isResolved = 1
        AND resolvedAt < DATE_SUB(NOW(), INTERVAL ${input.daysOld} DAY)
      `);

      return { deleted: (result as any).affectedRows ?? 0 };
    }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Exported helper: createSystemAlert (for use in other engines)
// ─────────────────────────────────────────────────────────────────────────────

export async function createSystemAlert(params: {
  alertType: string;
  severity: "info" | "warning" | "critical";
  entityType?: string;
  entityId?: number;
  message: string;
  details?: object;
  createdBy?: number;
}) {
  const db = await getDb();
  if (!db) return;

  try {
    await db.execute(sql`
      INSERT INTO system_alerts (
        alertType, severity, entityType, entityId, message, details, createdBy, createdAt
      ) VALUES (
        ${params.alertType}, ${params.severity},
        ${params.entityType ?? null}, ${params.entityId ?? null},
        ${params.message}, ${params.details ? JSON.stringify(params.details) : null},
        ${params.createdBy ?? null}, NOW()
      )
    `);
  } catch {
    // Non-critical
  }
}
