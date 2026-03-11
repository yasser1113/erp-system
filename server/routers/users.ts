import { protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";
import { eq, desc, ne } from "drizzle-orm";

// Middleware للتحقق من صلاحية المدير
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه العملية تتطلب صلاحيات المدير" });
  }
  return next({ ctx });
});

export const usersRouter = router({
  // جلب جميع المستخدمين
  list: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return await db.select().from(users).orderBy(desc(users.createdAt));
  }),

  // تحديث دور المستخدم
  updateRole: adminProcedure
    .input(z.object({
      userId: z.number(),
      role: z.enum(["admin", "accountant", "sales", "warehouse", "user"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      // لا يمكن تغيير دور المستخدم الحالي
      const targetUser = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
      if (!targetUser.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "المستخدم غير موجود" });
      }
      
      await db.update(users)
        .set({ role: input.role, updatedAt: new Date() })
        .where(eq(users.id, input.userId));
      
      return { success: true };
    }),

  // تفعيل/تعطيل المستخدم
  toggleActive: adminProcedure
    .input(z.object({
      userId: z.number(),
      isActive: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      // لا يمكن تعطيل نفسك
      const targetUser = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
      if (!targetUser.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "المستخدم غير موجود" });
      }
      if (targetUser[0].openId === ctx.user.openId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكنك تعطيل حسابك الخاص" });
      }
      
      await db.update(users)
        .set({ isActive: input.isActive, updatedAt: new Date() })
        .where(eq(users.id, input.userId));
      
      return { success: true };
    }),

  // الحصول على إحصائيات المستخدمين
  stats: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    
    const allUsers = await db.select().from(users);
    
    const stats = {
      total: allUsers.length,
      active: allUsers.filter(u => u.isActive).length,
      byRole: {
        admin: allUsers.filter(u => u.role === "admin").length,
        accountant: allUsers.filter(u => u.role === "accountant").length,
        sales: allUsers.filter(u => u.role === "sales").length,
        warehouse: allUsers.filter(u => u.role === "warehouse").length,
        user: allUsers.filter(u => u.role === "user").length,
      }
    };
    
    return stats;
  }),
});
