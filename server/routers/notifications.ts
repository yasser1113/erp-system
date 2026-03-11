import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { notifications } from "../../drizzle/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { z } from "zod";

export const notificationsRouter = router({
  getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { count: 0 };
    const [result] = await db.select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.isRead, false), eq(notifications.userId, ctx.user!.id)));
    return { count: Number(result?.count || 0) };
  }),

  list: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(20) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const offset = (input.page - 1) * input.limit;
      const data = await db.select().from(notifications)
        .where(eq(notifications.userId, ctx.user!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(input.limit).offset(offset);
      return { data, total: data.length };
    }),

  markRead: protectedProcedure
    .input(z.number())
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { success: false };
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, input));
      return { success: true };
    }),

  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { success: false };
    await db.update(notifications).set({ isRead: true })
      .where(eq(notifications.userId, ctx.user!.id));
    return { success: true };
  }),
});
