import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { approvalRequests } from "../../drizzle/schema";
import { eq, desc, sql } from "drizzle-orm";
import { z } from "zod";

export const approvalsRouter = router({
  list: protectedProcedure
    .input(z.object({
      status: z.string().optional(),
      page: z.number().default(1),
      limit: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const offset = (input.page - 1) * input.limit;

      const result = await db.execute(sql`
        SELECT ar.*, u.name as requestedByName, rv.name as reviewedByName
        FROM approval_requests ar
        LEFT JOIN users u ON ar.requestedBy = u.id
        LEFT JOIN users rv ON ar.reviewedBy = rv.id
        WHERE 1=1
        ${input.status ? sql`AND ar.status = ${input.status}` : sql``}
        ORDER BY ar.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      return {
        data: (result as unknown as any[]).map(r => ({
          ...r,
          requestedValue: Number(r.requestedValue || 0),
        })),
        total: 0,
      };
    }),

  create: protectedProcedure
    .input(z.object({
      type: z.enum(["discount", "below_cost", "credit_override", "disposal", "return_no_invoice", "price_override"]),
      referenceType: z.string().optional(),
      referenceId: z.number().optional(),
      requestedValue: z.number().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(approvalRequests).values({
        type: input.type,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        requestedValue: input.requestedValue ? String(input.requestedValue) : undefined,
        notes: input.notes,
        requestedBy: ctx.user!.id,
        status: "pending",
      });
      return { id: (result as any).insertId };
    }),

  approve: protectedProcedure
    .input(z.object({ id: z.number(), notes: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new Error("غير مصرح");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.update(approvalRequests).set({
        status: "approved",
        reviewedBy: ctx.user.id,
        reviewedAt: new Date(),
        reviewNotes: input.notes,
      }).where(eq(approvalRequests.id, input.id));
      return { success: true };
    }),

  reject: protectedProcedure
    .input(z.object({ id: z.number(), notes: z.string() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new Error("غير مصرح");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.update(approvalRequests).set({
        status: "rejected",
        reviewedBy: ctx.user.id,
        reviewedAt: new Date(),
        reviewNotes: input.notes,
      }).where(eq(approvalRequests.id, input.id));
      return { success: true };
    }),

  getCount: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { count: 0 };
    const [result] = await db.select({ count: sql<number>`count(*)` })
      .from(approvalRequests).where(eq(approvalRequests.status, "pending"));
    return { count: Number(result?.count || 0) };
  }),
});
