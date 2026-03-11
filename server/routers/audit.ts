import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { auditLogs } from "../../drizzle/schema";
import { desc, sql } from "drizzle-orm";
import { z } from "zod";

export const auditRouter = router({
  list: protectedProcedure
    .input(z.object({
      userId: z.number().optional(),
      action: z.string().optional(),
      tableName: z.string().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const offset = (input.page - 1) * input.limit;

      const result = await db.execute(sql`
        SELECT al.*, u.name as userName
        FROM audit_log al
        LEFT JOIN users u ON al.userId = u.id
        WHERE 1=1
        ${input.userId ? sql`AND al.userId = ${input.userId}` : sql``}
        ${input.action ? sql`AND al.action = ${input.action}` : sql``}
        ${input.tableName ? sql`AND al.tableName = ${input.tableName}` : sql``}
        ORDER BY al.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      return {
        data: (result as unknown as any[]).map(r => ({
          ...r,
          oldValues: r.oldValues ? JSON.parse(r.oldValues) : null,
          newValues: r.newValues ? JSON.parse(r.newValues) : null,
        })),
        total: 0,
      };
    }),

  log: protectedProcedure
    .input(z.object({
      action: z.string(),
      tableName: z.string(),
      recordId: z.number().optional(),
      oldValues: z.record(z.string(), z.any()).optional(),
      newValues: z.record(z.string(), z.any()).optional(),
      description: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { success: false };
      await db.insert(auditLogs).values({
        userId: ctx.user!.id,
        userName: ctx.user?.name || "system",
        action: input.action,
        tableName: input.tableName,
        recordId: input.recordId,
        oldValues: input.oldValues || null,
        newValues: input.newValues || null,
        notes: input.description,
        ipAddress: "system",
      });
      return { success: true };
    }),
});
