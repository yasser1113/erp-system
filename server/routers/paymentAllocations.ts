import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

export const paymentAllocationsRouter = router({
  // تخصيص دفعة على فواتير بنظام FIFO
  allocateFIFO: protectedProcedure
    .input(z.object({
      customerId: z.number(),
      paymentId: z.number(),
      amount: z.number().min(0.01),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // جلب الفواتير المستحقة بترتيب FIFO (الأقدم أولاً)
      const unpaidInvoices = await db.execute(sql`
        SELECT si.id, si.totalAmount,
          COALESCE(SUM(pa.allocatedAmount), 0) as allocatedSoFar,
          si.totalAmount - COALESCE(SUM(pa.allocatedAmount), 0) as remaining
        FROM sales_invoices si
        LEFT JOIN payment_allocations pa ON pa.invoiceId = si.id
        WHERE si.customerId = ${input.customerId}
          AND si.status IN ('posted', 'partial')
        GROUP BY si.id, si.totalAmount
        HAVING remaining > 0
        ORDER BY si.createdAt ASC
      `);

      let remaining = input.amount;
      const allocations: { invoiceId: number; amount: number }[] = [];

      for (const inv of unpaidInvoices as any[]) {
        if (remaining <= 0) break;
        const toAllocate = Math.min(remaining, Number(inv.remaining));
        allocations.push({ invoiceId: inv.id, amount: toAllocate });
        remaining -= toAllocate;
      }

      // إدراج التخصيصات
      for (const alloc of allocations) {
        await db.execute(sql`
          INSERT INTO payment_allocations (paymentId, invoiceType, invoiceId, allocatedAmount)
          VALUES (${input.paymentId}, 'sales', ${alloc.invoiceId}, ${alloc.amount})
        `);
        // تحديث حالة الفاتورة
        const [inv] = await db.execute(sql`
          SELECT si.totalAmount, COALESCE(SUM(pa.allocatedAmount),0) as totalAllocated
          FROM sales_invoices si
          LEFT JOIN payment_allocations pa ON pa.invoiceId = si.id
          WHERE si.id = ${alloc.invoiceId}
          GROUP BY si.id, si.totalAmount
        `);
        if (inv) {
          const totalAllocated = Number((inv as any).totalAllocated);
          const total = Number((inv as any).totalAmount);
          const newStatus = totalAllocated >= total ? "paid" : "partial";
          await db.execute(sql`UPDATE sales_invoices SET status = ${newStatus} WHERE id = ${alloc.invoiceId}`);
        }
      }

      return { success: true, allocations, unallocated: remaining };
    }),

  // جلب تخصيصات فاتورة معينة
  getByInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT pa.*, p.paymentDate, p.paymentMethod
        FROM payment_allocations pa
        JOIN payments p ON pa.paymentId = p.id
        WHERE pa.invoiceId = ${input.invoiceId}
        ORDER BY pa.createdAt
      `);
      return rows as any[];
    }),

  // جلب تخصيصات دفعة معينة
  getByPayment: protectedProcedure
    .input(z.object({ paymentId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT pa.*, si.invoiceNumber, si.totalAmount
        FROM payment_allocations pa
        JOIN sales_invoices si ON pa.invoiceId = si.id
        WHERE pa.paymentId = ${input.paymentId}
        ORDER BY pa.createdAt
      `);
      return rows as any[];
    }),

  // كشف حساب العميل
  getCustomerStatement: protectedProcedure
    .input(z.object({
      customerId: z.number(),
      fromDate: z.string().optional(),
      toDate: z.string().optional()
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { invoices: [], payments: [], balance: 0 };

      const invoices = await db.execute(sql`
        SELECT si.id, si.invoiceNumber, si.createdAt as date,
          si.totalAmount as debit, 0 as credit,
          si.status, 'invoice' as type
        FROM sales_invoices si
        WHERE si.customerId = ${input.customerId} AND si.status != 'cancelled'
        ORDER BY si.createdAt
      `);

      const payments = await db.execute(sql`
        SELECT p.id, CONCAT('دفعة #', p.paymentNumber) as invoiceNumber,
          p.paymentDate as date,
          0 as debit, p.amount as credit, 'paid' as status, 'payment' as type
        FROM payments p
        WHERE p.partyType = 'customer' AND p.partyId = ${input.customerId}
        ORDER BY p.paymentDate
      `);

      const [balRow] = await db.execute(sql`
        SELECT
          COALESCE(SUM(CASE WHEN si.status != 'cancelled' THEN si.totalAmount ELSE 0 END), 0) as totalDebit,
          COALESCE((SELECT SUM(amount) FROM payments WHERE partyType = 'customer' AND partyId = ${input.customerId}), 0) as totalCredit
        FROM sales_invoices si WHERE si.customerId = ${input.customerId}
      `);

      const balance = Number((balRow as any)?.totalDebit ?? 0) - Number((balRow as any)?.totalCredit ?? 0);
      return { invoices: invoices as any[], payments: payments as any[], balance };
    }),
});

export const departmentTagsRouter = router({
  list: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.execute(sql`SELECT * FROM department_tags WHERE isActive = true ORDER BY nameAr`);
    return rows as any[];
  }),

  create: protectedProcedure
    .input(z.object({ nameAr: z.string().min(1), nameEn: z.string().optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.execute(sql`INSERT INTO department_tags (nameAr, nameEn) VALUES (${input.nameAr}, ${input.nameEn ?? null})`);
      return { id: (result as any).insertId };
    }),

  getSummary: protectedProcedure
    .input(z.object({ fromDate: z.string().optional(), toDate: z.string().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const dateFilter = input.fromDate && input.toDate
        ? sql`AND DATE(si.invoiceDate) BETWEEN ${input.fromDate} AND ${input.toDate}`
        : sql``;
      const rows = await db.execute(sql`
        SELECT dt.nameAr, dt.nameEn,
          COUNT(DISTINCT sil.invoiceId) as invoiceCount,
          COALESCE(SUM(sil.lineTotal), 0) as totalSales,
          COALESCE(SUM((sil.unitPrice - COALESCE(sil.costSnapshot, 0)) * sil.quantity), 0) as totalProfit
        FROM department_tags dt
        LEFT JOIN sales_invoice_lines sil ON sil.departmentTagId = dt.id
        LEFT JOIN sales_invoices si ON sil.invoiceId = si.id AND si.status != 'cancelled' ${dateFilter}
        WHERE dt.isActive = true
        GROUP BY dt.id, dt.nameAr, dt.nameEn
        ORDER BY totalSales DESC
      `);
      return rows as any[];
    }),
});
