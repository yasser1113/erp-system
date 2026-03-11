import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

export const salesRepsRouter = router({
  list: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(50), search: z.string().optional() }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const page = input?.page ?? 1;
      const limit = input?.limit ?? 50;
      const offset = (page - 1) * limit;
      const search = input?.search;
      const whereClause = search ? sql`WHERE nameAr LIKE ${`%${search}%`} OR nameEn LIKE ${`%${search}%`}` : sql``;
      const rows = await db.execute(sql`SELECT * FROM sales_reps ${whereClause} ORDER BY nameAr LIMIT ${limit} OFFSET ${offset}`);
      const [countRow] = await db.execute(sql`SELECT COUNT(*) as total FROM sales_reps ${whereClause}`);
      return { data: rows as any[], total: Number((countRow as any)?.total ?? 0) };
    }),

  getById: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return null;
    const [row] = await db.execute(sql`SELECT * FROM sales_reps WHERE id = ${input.id}`);
    if (!row) return null;
    const commissions = await db.execute(sql`
      SELECT cr.*, si.invoiceNumber, si.totalAmount
      FROM commission_records cr
      JOIN sales_invoices si ON cr.invoiceId = si.id
      WHERE cr.salesRepId = ${input.id}
      ORDER BY cr.calculatedAt DESC LIMIT 50
    `);
    const stats = await db.execute(sql`
      SELECT 
        COUNT(si.id) as totalInvoices,
        COALESCE(SUM(si.totalAmount),0) as totalSales,
        COALESCE(SUM(cr.commissionAmount),0) as totalCommissions
      FROM sales_invoices si
      LEFT JOIN commission_records cr ON cr.invoiceId = si.id AND cr.salesRepId = ${input.id}
      WHERE si.salesRepId = ${input.id} AND si.status != 'cancelled'
    `);
    return { ...(row as any), commissions: commissions as any[], stats: (stats as any[])[0] };
  }),

  create: protectedProcedure
    .input(z.object({
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      commissionRate: z.number().min(0).max(100).default(0),
      monthlyTarget: z.number().min(0).default(0),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.execute(sql`
        INSERT INTO sales_reps (nameAr, nameEn, phone, email, commissionRate, monthlyTarget)
        VALUES (${input.nameAr}, ${input.nameEn ?? null}, ${input.phone ?? null}, ${input.email ?? null}, ${input.commissionRate}, ${input.monthlyTarget})
      `);
      return { id: (result as any).insertId };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().min(1).optional(),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      commissionRate: z.number().min(0).max(100).optional(),
      monthlyTarget: z.number().min(0).optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { id, ...fields } = input;
      const sets = Object.entries(fields).filter(([, v]) => v !== undefined);
      if (sets.length === 0) return { success: true };
      const setClauses = sets.map(([k, v]) => sql`${sql.raw(k)} = ${v}`);
      await db.execute(sql`UPDATE sales_reps SET ${sql.join(setClauses, sql`, `)} WHERE id = ${id}`);
      return { success: true };
    }),

  getCommissions: protectedProcedure
    .input(z.object({ salesRepId: z.number().optional(), status: z.string().optional(), month: z.string().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const conditions: any[] = [];
      if (input.salesRepId) conditions.push(sql`cr.salesRepId = ${input.salesRepId}`);
      if (input.status) conditions.push(sql`cr.status = ${input.status}`);
      if (input.month) conditions.push(sql`DATE_FORMAT(cr.calculatedAt, '%Y-%m') = ${input.month}`);
      const where = conditions.length > 0 ? sql`WHERE ${sql.join(conditions, sql` AND `)}` : sql``;
      const rows = await db.execute(sql`
        SELECT cr.*, sr.nameAr as repName, si.invoiceNumber, si.totalAmount as invoiceTotal
        FROM commission_records cr
        JOIN sales_reps sr ON cr.salesRepId = sr.id
        JOIN sales_invoices si ON cr.invoiceId = si.id
        ${where}
        ORDER BY cr.calculatedAt DESC LIMIT 100
      `);
      return rows as any[];
    }),

  markCommissionPaid: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`UPDATE commission_records SET status = 'paid', paidAt = NOW() WHERE id IN (${sql.join(input.ids.map(id => sql`${id}`), sql`, `)})`);
      return { success: true };
    }),
});
