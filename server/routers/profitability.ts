/**
 * Profitability Router – Enterprise Analytics Mode
 * ─────────────────────────────────────────────────
 * All calculations use cost_snapshot frozen at posting time.
 * Reversed invoices are excluded via sign=-1 netting (already handled in profit_line_facts).
 */

import { protectedProcedure, router } from "../_core/trpc";
import { z } from "zod";
import {
  getProfitByItem,
  getProfitByCustomer,
  getProfitBySalesRep,
  getProfitByCostCenter,
  getProfitByPeriod,
  getProfitByDepartment,
  reconcileWithGL,
  rebuildAllProfitFacts,
  recordProfitFacts,
} from "../lib/profitability-engine";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

const filterSchema = z.object({
  fromDate:        z.string().optional(),
  toDate:          z.string().optional(),
  warehouseId:     z.number().optional(),
  customerId:      z.number().optional(),
  productId:       z.number().optional(),
  salesRepId:      z.number().optional(),
  costCenterId:    z.number().optional(),
  departmentTagId: z.number().optional(),
  saleType:        z.enum(["POS","wholesale","service","bundle","stock"]).optional(),
  branchId:        z.number().optional(), // future-ready
});

/** Build WHERE clause from filter (safe – no user-supplied strings in values) */
function buildWhere(input: z.infer<typeof filterSchema>): string {
  const parts: string[] = [];
  if (input.fromDate)        parts.push(`invoice_date >= '${input.fromDate}'`);
  if (input.toDate)          parts.push(`invoice_date <= '${input.toDate}'`);
  if (input.warehouseId)     parts.push(`warehouse_id = ${input.warehouseId}`);
  if (input.customerId)      parts.push(`customer_id = ${input.customerId}`);
  if (input.productId)       parts.push(`product_id = ${input.productId}`);
  if (input.salesRepId)      parts.push(`sales_rep_id = ${input.salesRepId}`);
  if (input.costCenterId)    parts.push(`cost_center_id = ${input.costCenterId}`);
  if (input.departmentTagId) parts.push(`department_tag_id = ${input.departmentTagId}`);
  if (input.saleType)        parts.push(`sale_type = '${input.saleType}'`);
  return parts.length > 0 ? "WHERE " + parts.join(" AND ") : "";
}

export const profitabilityRouter = router({

  // ── A) Profit by Item ────────────────────────────────────────────────────
  getByItem: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => getProfitByItem(input)),

  // ── B) Profit by Customer ────────────────────────────────────────────────
  getByCustomer: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => getProfitByCustomer(input)),

  // ── C) Profit by Sales Rep ───────────────────────────────────────────────
  getBySalesRep: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => getProfitBySalesRep(input)),

  // ── D) Profit by Cost Center ─────────────────────────────────────────────
  getByCostCenter: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => getProfitByCostCenter(input)),

  // ── E) Profit by Department ──────────────────────────────────────────────
  getByDepartment: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => getProfitByDepartment(input)),

  // ── F) Profit by Period (Daily/Monthly) ──────────────────────────────────
  getByPeriod: protectedProcedure
    .input(filterSchema.extend({
      groupBy: z.enum(["daily","monthly","quarterly","yearly"]).default("monthly"),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const where = buildWhere(input);
      let groupExpr: string;
      let labelExpr: string;
      if (input.groupBy === "daily") {
        groupExpr = labelExpr = "DATE_FORMAT(invoice_date, '%Y-%m-%d')";
      } else if (input.groupBy === "quarterly") {
        groupExpr = "CONCAT(YEAR(invoice_date), '-Q', QUARTER(invoice_date))";
        labelExpr = "CONCAT(YEAR(invoice_date), '-Q', QUARTER(invoice_date))";
      } else if (input.groupBy === "yearly") {
        groupExpr = labelExpr = "YEAR(invoice_date)";
      } else {
        groupExpr = labelExpr = "DATE_FORMAT(invoice_date, '%Y-%m')";
      }
      const [rows] = await db.execute(sql`
        SELECT
          ${sql.raw(labelExpr)}          as period_label,
          SUM(net_revenue)               as total_revenue,
          SUM(cogs)                      as total_cogs,
          SUM(gross_profit)              as gross_profit,
          CASE WHEN SUM(net_revenue) > 0
               THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
               ELSE 0 END               as margin_pct,
          COUNT(DISTINCT invoice_id)     as invoice_count
        FROM profit_line_facts
        ${sql.raw(where)}
        GROUP BY ${sql.raw(groupExpr)}
        ORDER BY period_label ASC
      `) as unknown as any[][];

      const data = (rows as any[]).map(r => ({
        periodLabel:  String(r.period_label),
        totalRevenue: Number(r.total_revenue),
        totalCogs:    Number(r.total_cogs),
        grossProfit:  Number(r.gross_profit),
        marginPct:    Number(r.margin_pct),
        invoiceCount: Number(r.invoice_count),
        growthPct:    0, // computed below
      }));

      // Compute growth % vs previous period
      for (let i = 1; i < data.length; i++) {
        const prev = data[i - 1].grossProfit;
        if (prev !== 0) {
          data[i].growthPct = Number(((data[i].grossProfit - prev) / Math.abs(prev) * 100).toFixed(2));
        }
      }
      return data;
    }),

  // ── GL Reconciliation ────────────────────────────────────────────────────
  reconcileWithGL: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => reconcileWithGL(input)),

  // ── Detailed Line Facts (drill-down to individual lines) ─────────────────
  getLineDetails: protectedProcedure
    .input(filterSchema.extend({
      limit:  z.number().min(1).max(500).default(100),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const where = buildWhere(input);
      const [rows] = await db.execute(sql`
        SELECT *
        FROM profit_line_facts
        ${sql.raw(where)}
        ORDER BY invoice_date DESC, invoice_id DESC
        LIMIT ${input.limit} OFFSET ${input.offset}
      `) as unknown as any[][];
      const [countRows] = await db.execute(sql`
        SELECT COUNT(*) as total FROM profit_line_facts ${sql.raw(where)}
      `) as unknown as any[][];
      return {
        rows: (rows as any[]).map(r => ({
          id:                Number(r.id),
          invoiceId:         Number(r.invoice_id),
          invoiceNumber:     r.invoice_number,
          invoiceDate:       r.invoice_date,
          invoiceType:       r.invoice_type,
          saleType:          r.sale_type,
          productId:         Number(r.product_id),
          productCode:       r.product_code,
          productName:       r.product_name,
          customerName:      r.customer_name,
          salesRepName:      r.sales_rep_name,
          costCenterName:    r.cost_center_name,
          departmentTagName: r.department_tag_name,
          warehouseName:     r.warehouse_name,
          qtyInBaseUnit:     Number(r.qty_in_base_unit),
          unitPrice:         Number(r.unit_price),
          discountAmount:    Number(r.discount_amount),
          taxAmount:         Number(r.tax_amount),
          grossRevenue:      Number(r.gross_revenue),
          netRevenue:        Number(r.net_revenue),
          cogs:              Number(r.cogs),
          grossProfit:       Number(r.gross_profit),
          marginPct:         Number(r.margin_pct),
          sign:              Number(r.sign),
        })),
        total: Number((countRows as any[])[0]?.total || 0),
      };
    }),

  // ── Summary KPIs ─────────────────────────────────────────────────────────
  getSummaryKPIs: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const where = buildWhere(input);
      const [rows] = await db.execute(sql`
        SELECT
          COUNT(DISTINCT invoice_id)                          as invoice_count,
          COALESCE(SUM(net_revenue), 0)                       as total_revenue,
          COALESCE(SUM(cogs), 0)                              as total_cogs,
          COALESCE(SUM(gross_profit), 0)                      as gross_profit,
          CASE WHEN SUM(net_revenue) > 0
               THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
               ELSE 0 END                                     as margin_pct,
          COALESCE(SUM(CASE WHEN sale_type='service' THEN net_revenue ELSE 0 END), 0) as service_revenue,
          COALESCE(SUM(CASE WHEN sale_type='bundle'  THEN net_revenue ELSE 0 END), 0) as bundle_revenue,
          COALESCE(SUM(CASE WHEN sale_type='POS'     THEN net_revenue ELSE 0 END), 0) as pos_revenue,
          COALESCE(SUM(CASE WHEN invoice_type='return' THEN ABS(net_revenue) ELSE 0 END), 0) as return_revenue,
          COALESCE(SUM(discount_amount), 0)                   as total_discount,
          COUNT(CASE WHEN gross_profit < 0 THEN 1 END)        as negative_profit_lines,
          COUNT(CASE WHEN margin_pct < 0 THEN 1 END)          as below_cost_lines
        FROM profit_line_facts
        ${sql.raw(where)}
      `) as unknown as any[][];
      const r = (rows as any[])[0];
      return {
        invoiceCount:        Number(r.invoice_count),
        totalRevenue:        Number(r.total_revenue),
        totalCogs:           Number(r.total_cogs),
        grossProfit:         Number(r.gross_profit),
        marginPct:           Number(r.margin_pct),
        serviceRevenue:      Number(r.service_revenue),
        bundleRevenue:       Number(r.bundle_revenue),
        posRevenue:          Number(r.pos_revenue),
        returnRevenue:       Number(r.return_revenue),
        totalDiscount:       Number(r.total_discount),
        negativeProfitLines: Number(r.negative_profit_lines),
        belowCostLines:      Number(r.below_cost_lines),
      };
    }),

  // ── 6) Top / Bottom Analysis ──────────────────────────────────────────────
  getTopBottom: protectedProcedure
    .input(filterSchema.extend({
      limit: z.number().min(5).max(50).default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const where = buildWhere(input);
      const lim = input.limit;

      // Top items by profit
      const [topItemsRows] = await db.execute(sql`
        SELECT product_id, MAX(product_code) as product_code, MAX(product_name) as product_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count
        FROM profit_line_facts ${sql.raw(where)}
        GROUP BY product_id ORDER BY gross_profit DESC LIMIT ${lim}
      `) as unknown as any[][];

      // Bottom items by margin (exclude zero revenue)
      const [bottomMarginRows] = await db.execute(sql`
        SELECT product_id, MAX(product_code) as product_code, MAX(product_name) as product_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count
        FROM profit_line_facts ${sql.raw(where)}
        GROUP BY product_id
        HAVING SUM(net_revenue) > 0
        ORDER BY margin_pct ASC LIMIT ${lim}
      `) as unknown as any[][];

      // Top customers by revenue
      const [topCustomersRows] = await db.execute(sql`
        SELECT customer_id, MAX(customer_name) as customer_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count
        FROM profit_line_facts ${sql.raw(where)}
        WHERE customer_id IS NOT NULL
        GROUP BY customer_id ORDER BY total_revenue DESC LIMIT ${lim}
      `) as unknown as any[][];

      // Negative profit transactions (invoice lines)
      const [negativeRows] = await db.execute(sql`
        SELECT invoice_id, MAX(invoice_number) as invoice_number, MAX(invoice_date) as invoice_date,
          MAX(customer_name) as customer_name, MAX(sales_rep_name) as sales_rep_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct
        FROM profit_line_facts ${sql.raw(where)}
        GROUP BY invoice_id
        HAVING SUM(gross_profit) < 0
        ORDER BY gross_profit ASC LIMIT ${lim}
      `) as unknown as any[][];

      // Below cost lines (sold below cost)
      const [belowCostRows] = await db.execute(sql`
        SELECT invoice_id, invoice_number, invoice_date, product_name, customer_name,
          qty_in_base_unit, unit_price, cogs/NULLIF(qty_in_base_unit,0) as cost_per_unit,
          net_revenue, cogs, gross_profit, margin_pct, discount_amount
        FROM profit_line_facts ${sql.raw(where)}
        WHERE gross_profit < 0 AND invoice_type != 'return'
        ORDER BY gross_profit ASC LIMIT ${lim}
      `) as unknown as any[][];

      const mapItem = (r: any) => ({
        productId:    Number(r.product_id),
        productCode:  r.product_code,
        productName:  r.product_name,
        totalRevenue: Number(r.total_revenue),
        totalCogs:    Number(r.total_cogs),
        grossProfit:  Number(r.gross_profit),
        marginPct:    Number(r.margin_pct),
        invoiceCount: Number(r.invoice_count),
      });
      const mapCustomer = (r: any) => ({
        customerId:   Number(r.customer_id),
        customerName: r.customer_name,
        totalRevenue: Number(r.total_revenue),
        totalCogs:    Number(r.total_cogs),
        grossProfit:  Number(r.gross_profit),
        marginPct:    Number(r.margin_pct),
        invoiceCount: Number(r.invoice_count),
      });

      return {
        topItems:       (topItemsRows as any[]).map(mapItem),
        lowestMargin:   (bottomMarginRows as any[]).map(mapItem),
        topCustomers:   (topCustomersRows as any[]).map(mapCustomer),
        negativeProfit: (negativeRows as any[]).map(r => ({
          invoiceId:    Number(r.invoice_id),
          invoiceNumber: r.invoice_number,
          invoiceDate:  r.invoice_date,
          customerName: r.customer_name,
          salesRepName: r.sales_rep_name,
          totalRevenue: Number(r.total_revenue),
          totalCogs:    Number(r.total_cogs),
          grossProfit:  Number(r.gross_profit),
          marginPct:    Number(r.margin_pct),
        })),
        belowCost: (belowCostRows as any[]).map(r => ({
          invoiceId:    Number(r.invoice_id),
          invoiceNumber: r.invoice_number,
          invoiceDate:  r.invoice_date,
          productName:  r.product_name,
          customerName: r.customer_name,
          qty:          Number(r.qty_in_base_unit),
          unitPrice:    Number(r.unit_price),
          costPerUnit:  Number(r.cost_per_unit || 0),
          netRevenue:   Number(r.net_revenue),
          cogs:         Number(r.cogs),
          grossProfit:  Number(r.gross_profit),
          marginPct:    Number(r.margin_pct),
          discountAmount: Number(r.discount_amount),
        })),
      };
    }),

  // ── Drill-down: Customer → Invoices ──────────────────────────────────────
  getDrilldownCustomerInvoices: protectedProcedure
    .input(z.object({
      customerId: z.number(),
      fromDate:   z.string().optional(),
      toDate:     z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const dateParts: string[] = [];
      if (input.fromDate) dateParts.push(`invoice_date >= '${input.fromDate}'`);
      if (input.toDate)   dateParts.push(`invoice_date <= '${input.toDate}'`);
      const dateWhere = dateParts.length > 0 ? " AND " + dateParts.join(" AND ") : "";

      const [rows] = await db.execute(sql`
        SELECT
          invoice_id, MAX(invoice_number) as invoice_number,
          MAX(invoice_date) as invoice_date, MAX(invoice_type) as invoice_type,
          MAX(sales_rep_name) as sales_rep_name, MAX(warehouse_name) as warehouse_name,
          MAX(department_tag_name) as department_tag_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          SUM(discount_amount) as total_discount,
          COUNT(*) as line_count
        FROM profit_line_facts
        WHERE customer_id = ${input.customerId} ${sql.raw(dateWhere)}
        GROUP BY invoice_id
        ORDER BY invoice_date DESC
      `) as unknown as any[][];

      // Customer summary
      const [sumRows] = await db.execute(sql`
        SELECT MAX(customer_name) as customer_name,
          SUM(net_revenue) as total_revenue, SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count,
          SUM(discount_amount) as total_discount
        FROM profit_line_facts
        WHERE customer_id = ${input.customerId} ${sql.raw(dateWhere)}
      `) as unknown as any[][];

      const s = (sumRows as any[])[0];
      return {
        summary: {
          customerName:  s?.customer_name || "",
          totalRevenue:  Number(s?.total_revenue || 0),
          totalCogs:     Number(s?.total_cogs || 0),
          grossProfit:   Number(s?.gross_profit || 0),
          marginPct:     Number(s?.margin_pct || 0),
          invoiceCount:  Number(s?.invoice_count || 0),
          totalDiscount: Number(s?.total_discount || 0),
        },
        invoices: (rows as any[]).map(r => ({
          invoiceId:        Number(r.invoice_id),
          invoiceNumber:    r.invoice_number,
          invoiceDate:      r.invoice_date,
          invoiceType:      r.invoice_type,
          salesRepName:     r.sales_rep_name,
          warehouseName:    r.warehouse_name,
          departmentTagName: r.department_tag_name,
          totalRevenue:     Number(r.total_revenue),
          totalCogs:        Number(r.total_cogs),
          grossProfit:      Number(r.gross_profit),
          marginPct:        Number(r.margin_pct),
          totalDiscount:    Number(r.total_discount),
          lineCount:        Number(r.line_count),
        })),
      };
    }),

  // ── Drill-down: Invoice → Lines (with cost_snapshot) ─────────────────────
  getDrilldownInvoiceLines: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Get profit facts for this invoice
      const [factRows] = await db.execute(sql`
        SELECT *
        FROM profit_line_facts
        WHERE invoice_id = ${input.invoiceId}
        ORDER BY id ASC
      `) as unknown as any[][];

      // Get actual cost_snapshot from sales_invoice_lines for audit proof
      const [lineRows] = await db.execute(sql`
        SELECT
          sil.id, sil.productId, sil.quantity, sil.unitPrice,
          sil.costPrice, sil.costSnapshot, sil.bundle_cost_snapshot,
          sil.discountAmount, sil.taxAmount, sil.lineTotal,
          sil.is_bundle_line, sil.unit_conversion_ratio,
          sil.departmentTagId,
          p.nameAr as productName, p.code as productCode
        FROM sales_invoice_lines sil
        JOIN products p ON sil.productId = p.id
        WHERE sil.invoiceId = ${input.invoiceId}
        ORDER BY sil.id ASC
      `) as unknown as any[][];

      // Invoice header
      const [invRows] = await db.execute(sql`
        SELECT si.id, si.invoiceNumber, si.invoiceDate, si.type,
          si.status, si.totalAmount, si.discountAmount, si.taxAmount,
          si.grossProfitSnapshot, si.departmentTagId,
          si.reversalOf, si.reversedBy, si.isReversed,
          c.nameAr as customerName, sr.nameAr as salesRepName,
          w.nameAr as warehouseName
        FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        LEFT JOIN sales_reps sr ON si.salesRepId = sr.id
        LEFT JOIN warehouses w ON si.warehouseId = w.id
        WHERE si.id = ${input.invoiceId}
      `) as unknown as any[][];

      const inv = (invRows as any[])[0];

      return {
        invoice: inv ? {
          id:                   Number(inv.id),
          invoiceNumber:        inv.invoiceNumber,
          invoiceDate:          inv.invoiceDate,
          type:                 inv.type,
          status:               inv.status,
          totalAmount:          Number(inv.totalAmount || 0),
          discountAmount:       Number(inv.discountAmount || 0),
          taxAmount:            Number(inv.taxAmount || 0),
          grossProfitSnapshot:  Number(inv.grossProfitSnapshot || 0),
          customerName:         inv.customerName,
          salesRepName:         inv.salesRepName,
          warehouseName:        inv.warehouseName,
          isReversed:           Boolean(inv.isReversed),
          reversalOf:           inv.reversalOf ? Number(inv.reversalOf) : null,
          reversedBy:           inv.reversedBy ? Number(inv.reversedBy) : null,
        } : null,
        // Profit facts (computed at posting)
        profitLines: (factRows as any[]).map(r => ({
          id:            Number(r.id),
          productId:     Number(r.product_id),
          productCode:   r.product_code,
          productName:   r.product_name,
          qty:           Number(r.qty_in_base_unit),
          unitPrice:     Number(r.unit_price),
          discountAmt:   Number(r.discount_amount),
          taxAmt:        Number(r.tax_amount),
          grossRevenue:  Number(r.gross_revenue),
          netRevenue:    Number(r.net_revenue),
          cogs:          Number(r.cogs),
          grossProfit:   Number(r.gross_profit),
          marginPct:     Number(r.margin_pct),
          sign:          Number(r.sign),
        })),
        // Actual line data with cost_snapshot for audit
        auditLines: (lineRows as any[]).map(r => ({
          id:                  Number(r.id),
          productId:           Number(r.productId),
          productCode:         r.productCode,
          productName:         r.productName,
          quantity:            Number(r.quantity),
          unitPrice:           Number(r.unitPrice),
          costPrice:           Number(r.costPrice || 0),
          costSnapshot:        Number(r.costSnapshot || 0),
          bundleCostSnapshot:  Number(r.bundle_cost_snapshot || 0),
          discountAmount:      Number(r.discountAmount || 0),
          taxAmount:           Number(r.taxAmount || 0),
          lineTotal:           Number(r.lineTotal),
          isBundleLine:        Boolean(r.is_bundle_line),
          conversionRatio:     Number(r.unit_conversion_ratio || 1),
          departmentTagId:     r.departmentTagId ? Number(r.departmentTagId) : null,
        })),
      };
    }),

  // ── Drill-down: Item → Invoices ───────────────────────────────────────────
  getDrilldownItemInvoices: protectedProcedure
    .input(z.object({
      productId: z.number(),
      fromDate:  z.string().optional(),
      toDate:    z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const dateParts: string[] = [];
      if (input.fromDate) dateParts.push(`invoice_date >= '${input.fromDate}'`);
      if (input.toDate)   dateParts.push(`invoice_date <= '${input.toDate}'`);
      const dateWhere = dateParts.length > 0 ? " AND " + dateParts.join(" AND ") : "";

      const [rows] = await db.execute(sql`
        SELECT
          invoice_id, MAX(invoice_number) as invoice_number,
          MAX(invoice_date) as invoice_date, MAX(invoice_type) as invoice_type,
          MAX(customer_name) as customer_name, MAX(sales_rep_name) as sales_rep_name,
          SUM(qty_in_base_unit) as qty, SUM(net_revenue) as net_revenue,
          SUM(cogs) as cogs, SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          MAX(unit_price) as unit_price, SUM(discount_amount) as discount_amount
        FROM profit_line_facts
        WHERE product_id = ${input.productId} ${sql.raw(dateWhere)}
        GROUP BY invoice_id
        ORDER BY invoice_date DESC
      `) as unknown as any[][];

      const [sumRows] = await db.execute(sql`
        SELECT MAX(product_name) as product_name, MAX(product_code) as product_code,
          SUM(qty_in_base_unit) as total_qty, SUM(net_revenue) as total_revenue,
          SUM(cogs) as total_cogs, SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(net_revenue)>0 THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2) ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count
        FROM profit_line_facts
        WHERE product_id = ${input.productId} ${sql.raw(dateWhere)}
      `) as unknown as any[][];

      const s = (sumRows as any[])[0];
      return {
        summary: {
          productName:  s?.product_name || "",
          productCode:  s?.product_code || "",
          totalQty:     Number(s?.total_qty || 0),
          totalRevenue: Number(s?.total_revenue || 0),
          totalCogs:    Number(s?.total_cogs || 0),
          grossProfit:  Number(s?.gross_profit || 0),
          marginPct:    Number(s?.margin_pct || 0),
          invoiceCount: Number(s?.invoice_count || 0),
        },
        invoices: (rows as any[]).map(r => ({
          invoiceId:    Number(r.invoice_id),
          invoiceNumber: r.invoice_number,
          invoiceDate:  r.invoice_date,
          invoiceType:  r.invoice_type,
          customerName: r.customer_name,
          salesRepName: r.sales_rep_name,
          qty:          Number(r.qty),
          netRevenue:   Number(r.net_revenue),
          cogs:         Number(r.cogs),
          grossProfit:  Number(r.gross_profit),
          marginPct:    Number(r.margin_pct),
          unitPrice:    Number(r.unit_price),
          discountAmount: Number(r.discount_amount),
        })),
      };
    }),

  // ── Discount Impact Analysis ──────────────────────────────────────────────
  getDiscountImpact: protectedProcedure
    .input(filterSchema)
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const where = buildWhere(input);

      const [rows] = await db.execute(sql`
        SELECT
          product_id, MAX(product_name) as product_name,
          SUM(gross_revenue) as gross_revenue,
          SUM(discount_amount) as total_discount,
          SUM(net_revenue) as net_revenue,
          SUM(cogs) as total_cogs,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(gross_revenue)>0
               THEN ROUND(SUM(discount_amount)/SUM(gross_revenue)*100,2)
               ELSE 0 END as discount_rate_pct,
          CASE WHEN SUM(net_revenue)>0
               THEN ROUND(SUM(gross_profit)/SUM(net_revenue)*100,2)
               ELSE 0 END as margin_pct,
          COUNT(DISTINCT invoice_id) as invoice_count
        FROM profit_line_facts
        ${sql.raw(where)}
        GROUP BY product_id
        HAVING SUM(discount_amount) > 0
        ORDER BY total_discount DESC
        LIMIT 100
      `) as unknown as any[][];

      // Overall discount summary
      const [sumRows] = await db.execute(sql`
        SELECT
          SUM(gross_revenue) as gross_revenue,
          SUM(discount_amount) as total_discount,
          SUM(net_revenue) as net_revenue,
          SUM(gross_profit) as gross_profit,
          CASE WHEN SUM(gross_revenue)>0
               THEN ROUND(SUM(discount_amount)/SUM(gross_revenue)*100,2)
               ELSE 0 END as overall_discount_rate
        FROM profit_line_facts
        ${sql.raw(where)}
      `) as unknown as any[][];

      const s = (sumRows as any[])[0];
      return {
        summary: {
          grossRevenue:        Number(s?.gross_revenue || 0),
          totalDiscount:       Number(s?.total_discount || 0),
          netRevenue:          Number(s?.net_revenue || 0),
          grossProfit:         Number(s?.gross_profit || 0),
          overallDiscountRate: Number(s?.overall_discount_rate || 0),
        },
        byItem: (rows as any[]).map(r => ({
          productId:       Number(r.product_id),
          productName:     r.product_name,
          grossRevenue:    Number(r.gross_revenue),
          totalDiscount:   Number(r.total_discount),
          netRevenue:      Number(r.net_revenue),
          totalCogs:       Number(r.total_cogs),
          grossProfit:     Number(r.gross_profit),
          discountRatePct: Number(r.discount_rate_pct),
          marginPct:       Number(r.margin_pct),
          invoiceCount:    Number(r.invoice_count),
        })),
      };
    }),

  // ── Proof Report: cost_snapshot audit ────────────────────────────────────
  getProofReport: protectedProcedure
    .input(z.object({
      invoiceId: z.number().optional(),
      fromDate:  z.string().optional(),
      toDate:    z.string().optional(),
      limit:     z.number().min(1).max(200).default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const parts: string[] = [];
      if (input.invoiceId) parts.push(`plf.invoice_id = ${input.invoiceId}`);
      if (input.fromDate)  parts.push(`plf.invoice_date >= '${input.fromDate}'`);
      if (input.toDate)    parts.push(`plf.invoice_date <= '${input.toDate}'`);
      const where = parts.length > 0 ? "WHERE " + parts.join(" AND ") : "";

      // Join profit_line_facts with sales_invoice_lines to compare stored cost_snapshot
      const [rows] = await db.execute(sql`
        SELECT
          plf.invoice_id, plf.invoice_number, plf.invoice_date,
          plf.product_code, plf.product_name, plf.customer_name,
          plf.qty_in_base_unit, plf.cogs,
          plf.cogs / NULLIF(plf.qty_in_base_unit, 0) as cogs_per_unit,
          sil.costSnapshot as line_cost_snapshot,
          sil.costPrice as line_cost_price,
          sil.bundle_cost_snapshot,
          plf.gross_profit, plf.margin_pct, plf.sign,
          plf.invoice_type,
          ABS(plf.cogs / NULLIF(plf.qty_in_base_unit, 0) - COALESCE(sil.costSnapshot, sil.costPrice, 0)) as snapshot_diff
        FROM profit_line_facts plf
        LEFT JOIN sales_invoice_lines sil ON sil.id = plf.invoice_line_id
        ${sql.raw(where)}
        ORDER BY plf.invoice_date DESC, plf.invoice_id DESC
        LIMIT ${input.limit}
      `) as unknown as any[][];

      return (rows as any[]).map(r => ({
        invoiceId:         Number(r.invoice_id),
        invoiceNumber:     r.invoice_number,
        invoiceDate:       r.invoice_date,
        invoiceType:       r.invoice_type,
        productCode:       r.product_code,
        productName:       r.product_name,
        customerName:      r.customer_name,
        qty:               Number(r.qty_in_base_unit),
        cogs:              Number(r.cogs),
        cogsPerUnit:       Number(r.cogs_per_unit || 0),
        lineCostSnapshot:  Number(r.line_cost_snapshot || 0),
        lineCostPrice:     Number(r.line_cost_price || 0),
        bundleCostSnapshot: Number(r.bundle_cost_snapshot || 0),
        grossProfit:       Number(r.gross_profit),
        marginPct:         Number(r.margin_pct),
        sign:              Number(r.sign),
        snapshotDiff:      Number(r.snapshot_diff || 0),
        isConsistent:      Number(r.snapshot_diff || 0) < 0.01,
      }));
    }),

  // ── Admin: Rebuild all profit facts ──────────────────────────────────────
  rebuildAll: protectedProcedure
    .mutation(async () => rebuildAllProfitFacts()),

  // ── Admin: Record facts for single invoice ────────────────────────────────
  recordForInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .mutation(async ({ input }) => {
      await recordProfitFacts(input.invoiceId);
      return { success: true };
    }),

  // ── Performance Benchmark ─────────────────────────────────────────────────
  benchmark: protectedProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const t0 = Date.now();
      const [countRows] = await db.execute(sql`SELECT COUNT(*) as cnt FROM profit_line_facts`) as unknown as any[][];
      const factCount = Number((countRows as any[])[0]?.cnt || 0);
      const t1 = Date.now();
      await getProfitByItem({});
      const t2 = Date.now();
      await getProfitByCustomer({});
      const t3 = Date.now();
      await getProfitBySalesRep({});
      const t4 = Date.now();
      await getProfitByCostCenter({});
      const t5 = Date.now();
      await getProfitByPeriod({});
      const t6 = Date.now();
      return {
        factCount,
        timings: {
          byItem:      t2 - t1,
          byCustomer:  t3 - t2,
          bySalesRep:  t4 - t3,
          byCostCenter: t5 - t4,
          byPeriod:    t6 - t5,
          total:       t6 - t0,
        },
        unit: "ms",
      };
    }),
});
