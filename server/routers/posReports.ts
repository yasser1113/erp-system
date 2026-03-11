import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const posReportsRouter = router({
  // ملخص اليوم
  todaySummary: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("DB not available");

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().slice(0, 10);

    const [salesData] = await db.execute(sql`
      SELECT
        COUNT(*) as invoiceCount,
        COALESCE(SUM(CAST(totalAmount AS DECIMAL(18,2))), 0) as totalSales,
        COALESCE(SUM(CAST(vatAmount AS DECIMAL(18,2))), 0) as totalVat,
        COALESCE(SUM(CAST(discountAmount AS DECIMAL(18,2))), 0) as totalDiscount,
        COALESCE(SUM(CAST(netAmount AS DECIMAL(18,2))), 0) as netSales,
        COUNT(CASE WHEN paymentMethod = 'cash' THEN 1 END) as cashCount,
        COUNT(CASE WHEN paymentMethod = 'credit' THEN 1 END) as creditCount,
        COUNT(CASE WHEN paymentMethod = 'card' THEN 1 END) as cardCount,
        COALESCE(SUM(CASE WHEN paymentMethod = 'cash' THEN CAST(netAmount AS DECIMAL(18,2)) ELSE 0 END), 0) as cashTotal,
        COALESCE(SUM(CASE WHEN paymentMethod = 'credit' THEN CAST(netAmount AS DECIMAL(18,2)) ELSE 0 END), 0) as creditTotal,
        COALESCE(SUM(CASE WHEN paymentMethod = 'card' THEN CAST(netAmount AS DECIMAL(18,2)) ELSE 0 END), 0) as cardTotal
      FROM sales_invoices
      WHERE DATE(createdAt) = ${todayStr}
        AND status != 'cancelled'
    `);

    const [returnsData] = await db.execute(sql`
      SELECT
        COUNT(*) as returnCount,
        COALESCE(SUM(CAST(netAmount AS DECIMAL(18,2))), 0) as returnTotal
      FROM sales_invoices
      WHERE DATE(createdAt) = ${todayStr}
        AND status = 'cancelled'
    `);

    const row = (salesData as unknown as any[])[0] || {};
    const ret = (returnsData as unknown as any[])[0] || {};

    return {
      invoiceCount: Number(row.invoiceCount || 0),
      totalSales: Number(row.totalSales || 0),
      totalVat: Number(row.totalVat || 0),
      totalDiscount: Number(row.totalDiscount || 0),
      netSales: Number(row.netSales || 0),
      cashCount: Number(row.cashCount || 0),
      creditCount: Number(row.creditCount || 0),
      cardCount: Number(row.cardCount || 0),
      cashTotal: Number(row.cashTotal || 0),
      creditTotal: Number(row.creditTotal || 0),
      cardTotal: Number(row.cardTotal || 0),
      returnCount: Number(ret.returnCount || 0),
      returnTotal: Number(ret.returnTotal || 0),
    };
  }),

  // أفضل الأصناف مبيعاً
  topProducts: protectedProcedure
    .input(z.object({
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
      limit: z.number().default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const today = new Date().toISOString().slice(0, 10);
      const from = input.dateFrom || today;
      const to = input.dateTo || today;

      const [rows] = await db.execute(sql`
        SELECT
          p.id,
          p.nameAr,
          p.nameEn,
          p.barcode,
          p.retailPrice,
          COALESCE(SUM(CAST(sil.quantity AS DECIMAL(18,4))), 0) as totalQty,
          COALESCE(SUM(CAST(sil.lineTotal AS DECIMAL(18,2))), 0) as totalRevenue,
          COUNT(DISTINCT si.id) as invoiceCount
        FROM sales_invoice_lines sil
        JOIN sales_invoices si ON sil.invoiceId = si.id
        JOIN products p ON sil.productId = p.id
        WHERE DATE(si.createdAt) BETWEEN ${from} AND ${to}
          AND si.status != 'cancelled'
        GROUP BY p.id, p.nameAr, p.nameEn, p.barcode, p.retailPrice
        ORDER BY totalRevenue DESC
        LIMIT ${input.limit}
      `);

      return (rows as unknown as any[]).map(r => ({
        id: Number(r.id),
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        barcode: r.barcode,
        retailPrice: Number(r.retailPrice || 0),
        totalQty: Number(r.totalQty || 0),
        totalRevenue: Number(r.totalRevenue || 0),
        invoiceCount: Number(r.invoiceCount || 0),
      }));
    }),

  // مبيعات حسب الساعة
  salesByHour: protectedProcedure
    .input(z.object({ date: z.string().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const date = input.date || new Date().toISOString().slice(0, 10);

      const [rows] = await db.execute(sql`
        SELECT
          HOUR(createdAt) as hour,
          COUNT(*) as invoiceCount,
          COALESCE(SUM(CAST(netAmount AS DECIMAL(18,2))), 0) as totalSales
        FROM sales_invoices
        WHERE DATE(createdAt) = ${date}
          AND status != 'cancelled'
        GROUP BY HOUR(createdAt)
        ORDER BY hour
      `);

      // إنشاء مصفوفة 24 ساعة
      const hourMap = new Map<number, { invoiceCount: number; totalSales: number }>();
      (rows as unknown as any[]).forEach(r => {
        hourMap.set(Number(r.hour), {
          invoiceCount: Number(r.invoiceCount || 0),
          totalSales: Number(r.totalSales || 0),
        });
      });

      return Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        label: `${h.toString().padStart(2, '0')}:00`,
        invoiceCount: hourMap.get(h)?.invoiceCount || 0,
        totalSales: hourMap.get(h)?.totalSales || 0,
      }));
    }),

  // مبيعات حسب الفترة (يومي/أسبوعي/شهري)
  salesTrend: protectedProcedure
    .input(z.object({
      period: z.enum(["daily", "weekly", "monthly"]).default("daily"),
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const now = new Date();
      let from: string;
      let to = now.toISOString().slice(0, 10);

      if (input.dateFrom) {
        from = input.dateFrom;
      } else if (input.period === "daily") {
        const d = new Date(now);
        d.setDate(d.getDate() - 29);
        from = d.toISOString().slice(0, 10);
      } else if (input.period === "weekly") {
        const d = new Date(now);
        d.setDate(d.getDate() - 83);
        from = d.toISOString().slice(0, 10);
      } else {
        const d = new Date(now);
        d.setMonth(d.getMonth() - 11);
        d.setDate(1);
        from = d.toISOString().slice(0, 10);
      }

      if (input.dateTo) to = input.dateTo;

      let groupExpr: string;
      let labelExpr: string;
      if (input.period === "monthly") {
        groupExpr = "DATE_FORMAT(createdAt, '%Y-%m')";
        labelExpr = "DATE_FORMAT(createdAt, '%Y-%m')";
      } else if (input.period === "weekly") {
        groupExpr = "YEARWEEK(createdAt, 1)";
        labelExpr = "DATE_FORMAT(MIN(createdAt), '%Y-%m-%d')";
      } else {
        groupExpr = "DATE(createdAt)";
        labelExpr = "DATE(createdAt)";
      }

      const [rows] = await db.execute(sql`
        SELECT
          ${sql.raw(labelExpr)} as label,
          COUNT(*) as invoiceCount,
          COALESCE(SUM(CAST(netAmount AS DECIMAL(18,2))), 0) as totalSales,
          COALESCE(SUM(CAST(discountAmount AS DECIMAL(18,2))), 0) as totalDiscount,
          COALESCE(SUM(CAST(vatAmount AS DECIMAL(18,2))), 0) as totalVat
        FROM sales_invoices
        WHERE DATE(createdAt) BETWEEN ${from} AND ${to}
          AND status != 'cancelled'
        GROUP BY ${sql.raw(groupExpr)}
        ORDER BY label
      `);

      return (rows as unknown as any[]).map(r => ({
        label: String(r.label),
        invoiceCount: Number(r.invoiceCount || 0),
        totalSales: Number(r.totalSales || 0),
        totalDiscount: Number(r.totalDiscount || 0),
        totalVat: Number(r.totalVat || 0),
      }));
    }),

  // ملخص الكاشير (المستخدمين)
  cashierSummary: protectedProcedure
    .input(z.object({
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const today = new Date().toISOString().slice(0, 10);
      const from = input.dateFrom || today;
      const to = input.dateTo || today;

      const [rows] = await db.execute(sql`
        SELECT
          u.id,
          u.name as cashierName,
          COUNT(si.id) as invoiceCount,
          COALESCE(SUM(CAST(si.netAmount AS DECIMAL(18,2))), 0) as totalSales,
          COALESCE(SUM(CAST(si.discountAmount AS DECIMAL(18,2))), 0) as totalDiscount,
          COALESCE(AVG(CAST(si.netAmount AS DECIMAL(18,2))), 0) as avgInvoice
        FROM sales_invoices si
        JOIN users u ON si.userId = u.id
        WHERE DATE(si.createdAt) BETWEEN ${from} AND ${to}
          AND si.status != 'cancelled'
        GROUP BY u.id, u.name
        ORDER BY totalSales DESC
      `);

      return (rows as unknown as any[]).map(r => ({
        id: Number(r.id),
        cashierName: r.cashierName || 'غير معروف',
        invoiceCount: Number(r.invoiceCount || 0),
        totalSales: Number(r.totalSales || 0),
        totalDiscount: Number(r.totalDiscount || 0),
        avgInvoice: Number(r.avgInvoice || 0),
      }));
    }),

  // أفضل العملاء في POS
  topCustomers: protectedProcedure
    .input(z.object({
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
      limit: z.number().default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const today = new Date().toISOString().slice(0, 10);
      const from = input.dateFrom || today;
      const to = input.dateTo || today;

      const [rows] = await db.execute(sql`
        SELECT
          COALESCE(c.id, 0) as customerId,
          COALESCE(c.name, 'عميل نقدي') as customerName,
          COUNT(si.id) as invoiceCount,
          COALESCE(SUM(CAST(si.netAmount AS DECIMAL(18,2))), 0) as totalSales
        FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        WHERE DATE(si.createdAt) BETWEEN ${from} AND ${to}
          AND si.status != 'cancelled'
        GROUP BY c.id, c.name
        ORDER BY totalSales DESC
        LIMIT ${input.limit}
      `);

      return (rows as unknown as any[]).map(r => ({
        customerId: Number(r.customerId || 0),
        customerName: r.customerName,
        invoiceCount: Number(r.invoiceCount || 0),
        totalSales: Number(r.totalSales || 0),
      }));
    }),

  // قائمة فواتير POS
  invoicesList: protectedProcedure
    .input(z.object({
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
      paymentMethod: z.string().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB not available");

      const today = new Date().toISOString().slice(0, 10);
      const from = input.dateFrom || today;
      const to = input.dateTo || today;
      const offset = (input.page - 1) * input.pageSize;

      const [rows] = await db.execute(sql`
        SELECT
          si.id,
          si.invoiceNumber,
          si.createdAt,
          si.totalAmount,
          si.discountAmount,
          si.vatAmount,
          si.netAmount,
          si.paymentMethod,
          si.status,
          COALESCE(c.name, 'عميل نقدي') as customerName,
          u.name as cashierName
        FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        LEFT JOIN users u ON si.userId = u.id
        WHERE DATE(si.createdAt) BETWEEN ${from} AND ${to}
          ${input.paymentMethod ? sql`AND si.paymentMethod = ${input.paymentMethod}` : sql``}
        ORDER BY si.createdAt DESC
        LIMIT ${input.pageSize} OFFSET ${offset}
      `);

      const [countRows] = await db.execute(sql`
        SELECT COUNT(*) as total
        FROM sales_invoices si
        WHERE DATE(si.createdAt) BETWEEN ${from} AND ${to}
          ${input.paymentMethod ? sql`AND si.paymentMethod = ${input.paymentMethod}` : sql``}
      `);

      const total = Number((countRows as unknown as any[])[0]?.total || 0);

      return {
        data: (rows as unknown as any[]).map(r => ({
          id: Number(r.id),
          invoiceNumber: r.invoiceNumber,
          createdAt: r.createdAt,
          totalAmount: Number(r.totalAmount || 0),
          discountAmount: Number(r.discountAmount || 0),
          vatAmount: Number(r.vatAmount || 0),
          netAmount: Number(r.netAmount || 0),
          paymentMethod: r.paymentMethod,
          status: r.status,
          customerName: r.customerName,
          cashierName: r.cashierName || 'غير معروف',
        })),
        total,
        pages: Math.ceil(total / input.pageSize),
      };
    }),
});
