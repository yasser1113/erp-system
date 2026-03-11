import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { z } from "zod";

export const reportsRouter = router({
  getSalesSummary: protectedProcedure
    .input(z.object({
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      groupBy: z.enum(["day", "month", "customer", "product", "salesRep"]).default("month"),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      let groupExpr = sql`DATE_FORMAT(si.invoiceDate, '%Y-%m')`;
      let labelExpr = sql`DATE_FORMAT(si.invoiceDate, '%Y-%m')`;

      if (input.groupBy === "day") {
        groupExpr = sql`DATE(si.invoiceDate)`;
        labelExpr = sql`DATE(si.invoiceDate)`;
      } else if (input.groupBy === "customer") {
        groupExpr = sql`si.customerId`;
        labelExpr = sql`c.nameAr`;
      } else if (input.groupBy === "product") {
        groupExpr = sql`sil.productId`;
        labelExpr = sql`p.nameAr`;
      }

      const result = await db.execute(sql`
        SELECT 
          ${labelExpr} as label,
          COUNT(DISTINCT si.id) as invoiceCount,
          COALESCE(SUM(si.totalAmount), 0) as totalSales,
          COALESCE(SUM(si.discountAmount), 0) as totalDiscount,
          COALESCE(SUM(si.taxAmount), 0) as totalTax,
          COALESCE(SUM(sil.costPrice * sil.quantity), 0) as totalCost,
          COALESCE(SUM(si.totalAmount) - SUM(sil.costPrice * sil.quantity), 0) as grossProfit
        FROM sales_invoices si
        LEFT JOIN sales_invoice_lines sil ON si.id = sil.invoiceId
        LEFT JOIN customers c ON si.customerId = c.id
        LEFT JOIN products p ON sil.productId = p.id
        WHERE si.type = 'sale' AND si.status != 'cancelled'
        ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND si.invoiceDate <= ${input.toDate}` : sql``}
        GROUP BY ${groupExpr}
        ORDER BY totalSales DESC
        LIMIT 50
      `);

      return (result as unknown as any[]).map(r => ({
        label: r.label,
        invoiceCount: Number(r.invoiceCount),
        totalSales: Number(r.totalSales),
        totalDiscount: Number(r.totalDiscount),
        totalTax: Number(r.totalTax),
        totalCost: Number(r.totalCost),
        grossProfit: Number(r.grossProfit),
        profitMargin: Number(r.totalSales) > 0
          ? ((Number(r.grossProfit) / Number(r.totalSales)) * 100).toFixed(2)
          : "0",
      }));
    }),

  getInventoryReport: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const result = await db.execute(sql`
      SELECT p.code, p.nameAr, p.barcode,
        c.nameAr as categoryName,
        COALESCE(i.quantity, 0) as quantity,
        COALESCE(i.avgCost, p.costPrice) as avgCost,
        COALESCE(i.quantity, 0) * COALESCE(i.avgCost, p.costPrice) as totalValue,
        p.retailPrice,
        COALESCE(i.quantity, 0) * p.retailPrice as retailValue,
        p.minStock,
        w.nameAr as warehouseName
      FROM products p
      LEFT JOIN inventory i ON p.id = i.productId
      LEFT JOIN warehouses w ON i.warehouseId = w.id
      LEFT JOIN categories c ON p.categoryId = c.id
      WHERE p.isActive = true
      ORDER BY p.nameAr
    `);

    return (result as unknown as any[]).map(r => ({
      ...r,
      quantity: Number(r.quantity),
      avgCost: Number(r.avgCost),
      totalValue: Number(r.totalValue),
      retailPrice: Number(r.retailPrice),
      retailValue: Number(r.retailValue),
      minStock: Number(r.minStock),
    }));
  }),

  getAgingReport: protectedProcedure
    .input(z.enum(["customer", "supplier"]))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (input === "customer") {
        const result = await db.execute(sql`
          SELECT c.code, c.nameAr, c.phone,
            COALESCE(SUM(CASE WHEN DATEDIFF(NOW(), si.invoiceDate) <= 30 THEN si.remainingAmount ELSE 0 END), 0) as age0_30,
            COALESCE(SUM(CASE WHEN DATEDIFF(NOW(), si.invoiceDate) BETWEEN 31 AND 60 THEN si.remainingAmount ELSE 0 END), 0) as age31_60,
            COALESCE(SUM(CASE WHEN DATEDIFF(NOW(), si.invoiceDate) BETWEEN 61 AND 90 THEN si.remainingAmount ELSE 0 END), 0) as age61_90,
            COALESCE(SUM(CASE WHEN DATEDIFF(NOW(), si.invoiceDate) > 90 THEN si.remainingAmount ELSE 0 END), 0) as ageOver90,
            COALESCE(SUM(si.remainingAmount), 0) as total
          FROM customers c
          JOIN sales_invoices si ON c.id = si.customerId
          WHERE si.status IN ('posted', 'partial') AND si.type = 'sale'
          GROUP BY c.id, c.code, c.nameAr, c.phone
          HAVING total > 0
          ORDER BY total DESC
        `);
        return (result as unknown as any[]).map(r => ({
          ...r,
          age0_30: Number(r.age0_30),
          age31_60: Number(r.age31_60),
          age61_90: Number(r.age61_90),
          ageOver90: Number(r.ageOver90),
          total: Number(r.total),
        }));
      } else {
        const result = await db.execute(sql`
          SELECT s.code, s.nameAr, s.phone,
            COALESCE(SUM(pi.remainingAmount), 0) as total
          FROM suppliers s
          JOIN purchase_invoices pi ON s.id = pi.supplierId
          WHERE pi.status IN ('posted', 'partial')
          GROUP BY s.id, s.code, s.nameAr, s.phone
          HAVING total > 0
          ORDER BY total DESC
        `);
        return (result as unknown as any[]).map(r => ({
          ...r,
          total: Number(r.total),
        }));
      }
    }),
  // ── Stock Movement Card (كارت الصنف) ─────────────────────────────────────
  getStockCard: protectedProcedure
    .input(z.object({
      productId: z.number(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const result = await db.execute(sql`
        SELECT
          im.id,
          im.movementType,
          im.quantity,
          im.unitCost,
          im.totalCost,
          im.balanceAfter,
          im.referenceType,
          im.referenceNumber,
          im.notes,
          im.createdAt,
          p.nameAr as productName,
          p.code as productCode,
          p.unit as productUnit,
          w.nameAr as warehouseName
        FROM inventory_movements im
        JOIN products p ON im.productId = p.id
        LEFT JOIN warehouses w ON im.warehouseId = w.id
        WHERE im.productId = ${input.productId}
        ${input.fromDate ? sql`AND im.createdAt >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND im.createdAt <= ${input.toDate}` : sql``}
        ORDER BY im.createdAt ASC
      `);

      const rows = (result as unknown as any[]).map(r => ({
        ...r,
        quantity: Number(r.quantity),
        unitCost: Number(r.unitCost),
        totalCost: Number(r.totalCost),
        balanceAfter: Number(r.balanceAfter),
      }));

      // Opening balance
      const openingResult = await db.execute(sql`
        SELECT COALESCE(SUM(CASE WHEN movementType IN ('purchase','return_in','adjustment_in') THEN quantity
                                WHEN movementType IN ('sale','return_out','adjustment_out','disposal') THEN -quantity
                                ELSE 0 END), 0) as openingBalance
        FROM inventory_movements
        WHERE productId = ${input.productId}
        ${input.fromDate ? sql`AND createdAt < ${input.fromDate}` : sql`AND 1=0`}
      `);
      const openingBalance = Number((openingResult as unknown as any[])[0]?.openingBalance || 0);

      return { rows, openingBalance };
    }),

  // ── Audit Log Report ────────────────────────────────────────────────────────
  getAuditLog: protectedProcedure
    .input(z.object({
      userId: z.number().optional(),
      tableName: z.string().optional(),
      action: z.string().optional(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;

      const result = await db.execute(sql`
        SELECT al.*, u.name as userName
        FROM audit_logs al
        LEFT JOIN users u ON al.userId = u.id
        WHERE 1=1
        ${input.userId ? sql`AND al.userId = ${input.userId}` : sql``}
        ${input.tableName ? sql`AND al.tableName = ${input.tableName}` : sql``}
        ${input.action ? sql`AND al.action = ${input.action}` : sql``}
        ${input.fromDate ? sql`AND al.createdAt >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND al.createdAt <= ${input.toDate}` : sql``}
        ORDER BY al.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      const countResult = await db.execute(sql`
        SELECT COUNT(*) as total FROM audit_logs al
        WHERE 1=1
        ${input.userId ? sql`AND al.userId = ${input.userId}` : sql``}
        ${input.tableName ? sql`AND al.tableName = ${input.tableName}` : sql``}
        ${input.action ? sql`AND al.action = ${input.action}` : sql``}
        ${input.fromDate ? sql`AND al.createdAt >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND al.createdAt <= ${input.toDate}` : sql``}
      `);

      return {
        data: result as unknown as any[],
        total: Number((countResult as unknown as any[])[0]?.total || 0),
      };
    }),

  // ── Profitability by Product/Customer/Period ────────────────────────────────
  getProfitability: protectedProcedure
    .input(z.object({
      groupBy: z.enum(["product", "customer", "salesRep", "month"]).default("product"),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      limit: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      let groupExpr: any;
      let labelExpr: any;
      let joinClause: any = sql``;

      if (input.groupBy === "product") {
        groupExpr = sql`sil.productId`;
        labelExpr = sql`p.nameAr`;
        joinClause = sql`LEFT JOIN products p ON sil.productId = p.id`;
      } else if (input.groupBy === "customer") {
        groupExpr = sql`si.customerId`;
        labelExpr = sql`c.nameAr`;
        joinClause = sql`LEFT JOIN customers c ON si.customerId = c.id`;
      } else if (input.groupBy === "salesRep") {
        groupExpr = sql`si.salesRepId`;
        labelExpr = sql`COALESCE(sr.name, 'غير محدد')`;
        joinClause = sql`LEFT JOIN users sr ON si.salesRepId = sr.id`;
      } else {
        groupExpr = sql`DATE_FORMAT(si.invoiceDate, '%Y-%m')`;
        labelExpr = sql`DATE_FORMAT(si.invoiceDate, '%Y-%m')`;
        joinClause = sql``;
      }

      const result = await db.execute(sql`
        SELECT
          ${labelExpr} as label,
          COALESCE(SUM(sil.quantity * sil.unitPrice), 0) as revenue,
          COALESCE(SUM(sil.quantity * sil.costPrice), 0) as cost,
          COALESCE(SUM(sil.quantity * sil.unitPrice) - SUM(sil.quantity * sil.costPrice), 0) as grossProfit,
          CASE WHEN SUM(sil.quantity * sil.unitPrice) > 0
               THEN ROUND((SUM(sil.quantity * sil.unitPrice) - SUM(sil.quantity * sil.costPrice)) / SUM(sil.quantity * sil.unitPrice) * 100, 2)
               ELSE 0 END as marginPct,
          COUNT(DISTINCT si.id) as invoiceCount,
          COALESCE(SUM(sil.quantity), 0) as totalQty
        FROM sales_invoices si
        JOIN sales_invoice_lines sil ON si.id = sil.invoiceId
        ${joinClause}
        WHERE si.type = 'sale' AND si.status != 'cancelled'
        ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND si.invoiceDate <= ${input.toDate}` : sql``}
        GROUP BY ${groupExpr}
        ORDER BY grossProfit DESC
        LIMIT ${input.limit}
      `);

      return (result as unknown as any[]).map(r => ({
        ...r,
        revenue: Number(r.revenue),
        cost: Number(r.cost),
        grossProfit: Number(r.grossProfit),
        marginPct: Number(r.marginPct),
        invoiceCount: Number(r.invoiceCount),
        totalQty: Number(r.totalQty),
      }));
    }),

  // ── Bundle Breakdown Report (للمراجعين) ───────────────────────────────────────
  getBundleBreakdown: protectedProcedure
    .input(z.object({
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      bundleProductId: z.number().optional(),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Get bundle lines sold
      const bundleLines = await db.execute(sql`
        SELECT
          si.id as invoiceId,
          si.invoiceNumber,
          si.invoiceDate,
          sil.id as lineId,
          sil.productId as bundleProductId,
          p.nameAr as bundleName,
          p.code as bundleCode,
          sil.quantity as bundleQtySold,
          sil.unitPrice as bundleSalePrice,
          sil.lineTotal as bundleRevenue,
          COALESCE(sil.bundle_cost_snapshot, 0) as bundleCostSnapshot
        FROM sales_invoices si
        JOIN sales_invoice_lines sil ON si.id = sil.invoiceId
        JOIN products p ON sil.productId = p.id
        WHERE si.type = 'sale'
          AND si.status != 'cancelled'
          AND p.item_type = 'bundle'
          ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
          ${input.toDate ? sql`AND si.invoiceDate <= ${input.toDate}` : sql``}
          ${input.bundleProductId ? sql`AND sil.productId = ${input.bundleProductId}` : sql``}
        ORDER BY si.invoiceDate DESC, si.id DESC
        LIMIT ${input.limit}
      `);

      const lines = (bundleLines as unknown as any[]);

      // For each bundle line, get the component stock movements from stock_ledger
      const result = await Promise.all(lines.map(async (line: any) => {
        const components = await db!.execute(sql`
          SELECT
            sl.productId as componentProductId,
            cp.nameAr as componentName,
            cp.code as componentCode,
            ABS(sl.qty_change) as qtyDeducted,
            COALESCE(sl.cost_snapshot, 0) as unitCost,
            ABS(sl.qty_change) * COALESCE(sl.cost_snapshot, 0) as totalCost
          FROM stock_ledger sl
          JOIN products cp ON sl.productId = cp.id
          WHERE sl.reference_id = ${line.invoiceId}
            AND sl.movement_type IN ('bundle_out', 'sale')
            AND sl.qty_change < 0
        `);
        const comps = (components as unknown as any[]).map((c: any) => ({
          componentProductId: Number(c.componentProductId),
          componentName: String(c.componentName),
          componentCode: String(c.componentCode),
          qtyDeducted: Number(c.qtyDeducted),
          unitCost: Number(c.unitCost),
          totalCost: Number(c.totalCost),
        }));
        const totalComponentCost = comps.reduce((s, c) => s + c.totalCost, 0);
        const bundleRevenue = Number(line.bundleRevenue);
        return {
          invoiceId: Number(line.invoiceId),
          invoiceNumber: String(line.invoiceNumber),
          invoiceDate: line.invoiceDate,
          bundleProductId: Number(line.bundleProductId),
          bundleName: String(line.bundleName),
          bundleCode: String(line.bundleCode),
          bundleQtySold: Number(line.bundleQtySold),
          bundleSalePrice: Number(line.bundleSalePrice),
          bundleRevenue,
          bundleCostSnapshot: Number(line.bundleCostSnapshot),
          totalComponentCost,
          bundleProfit: bundleRevenue - totalComponentCost,
          profitMargin: bundleRevenue > 0 ? ((bundleRevenue - totalComponentCost) / bundleRevenue * 100).toFixed(2) : "0",
          components: comps,
        };
      }));

      return result;
    }),
});

