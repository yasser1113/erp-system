import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { settings, warehouses, users } from "../../drizzle/schema";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

export const settingsRouter = router({
  getAll: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(settings).orderBy(settings.category, settings.key);
  }),

  get: protectedProcedure.input(z.string()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return null;
    const [result] = await db.select().from(settings).where(eq(settings.key, input)).limit(1);
    return result?.value || null;
  }),

  update: protectedProcedure
    .input(z.object({ key: z.string(), value: z.string() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { success: false };
      await db.execute(sql`
        INSERT INTO settings (key, value) VALUES (${input.key}, ${input.value})
        ON DUPLICATE KEY UPDATE value = ${input.value}
      `);
      return { success: true };
    }),

  getWarehouses: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(warehouses).where(eq(warehouses.isActive, true)).orderBy(warehouses.nameAr);
  }),

  createWarehouse: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      address: z.string().optional(),
      isDefault: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(warehouses).values({ ...input, isActive: true });
      return { id: (result as any).insertId };
    }),

  getUsers: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      lastSignedIn: users.lastSignedIn,
    }).from(users).orderBy(users.name);
  }),

  updateUserRole: protectedProcedure
    .input(z.object({ userId: z.number(), role: z.enum(["admin", "accountant", "sales", "warehouse", "user"]) }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new Error("غير مصرح");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.update(users).set({ role: input.role }).where(eq(users.id, input.userId));
      return { success: true };
    }),

  // ── Supervisor PIN Verification ──────────────────────────────────────────────
  verifyPin: protectedProcedure
    .input(z.object({
      pin: z.string().min(4).max(8),
      reason: z.enum(["discount_override", "below_cost_sale", "credit_override", "return_no_invoice"]),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const rows = await db.execute(sql`SELECT value FROM settings WHERE \`key\` = 'supervisor_pin' LIMIT 1`);
      const storedPin = (rows as any)?.[0]?.value;
      // Default PIN is 1234 if not configured
      const valid = input.pin === (storedPin || "1234");
      return { valid };
    }),

  // ── POS Settings ─────────────────────────────────────────────────────────────
  getPosSettings: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { maxDiscountWithoutPin: 10, supervisorPinSet: false };
    const rows = await db.execute(sql`
      SELECT \`key\`, value FROM settings
      WHERE \`key\` IN ('max_discount_without_pin', 'supervisor_pin')
    `);
    const map: Record<string, string> = {};
    for (const r of rows as any[]) map[r.key] = r.value;
    return {
      maxDiscountWithoutPin: Number(map["max_discount_without_pin"] ?? 10),
      supervisorPinSet: !!map["supervisor_pin"],
    };
  }),
});
