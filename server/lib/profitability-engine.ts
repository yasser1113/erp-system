/**
 * Advanced Profitability Engine
 * ─────────────────────────────
 * Calculates gross profit using cost_snapshot recorded at posting time.
 * NEVER uses current average cost — only the snapshot frozen at invoice post.
 *
 * Formula per line:
 *   gross_revenue  = lineTotal (before VAT)
 *   net_revenue    = gross_revenue - discount_amount
 *   cogs           = costSnapshot × qty_in_base_unit
 *   gross_profit   = net_revenue - cogs
 *   margin_pct     = gross_profit / net_revenue × 100
 *
 * For BUNDLE lines: cogs = bundle_cost_snapshot (already totalled)
 * For SERVICE lines: cogs = 0 (no inventory impact)
 * For RETURN lines: all values are negated (sign = -1)
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ProfitLineFact {
  invoiceId: number;
  invoiceLineId: number;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceType: "sale" | "return";
  saleType: "POS" | "wholesale" | "service" | "bundle" | "stock";
  productId: number;
  productCode: string;
  productName: string;
  customerId: number | null;
  customerName: string | null;
  salesRepId: number | null;
  salesRepName: string | null;
  costCenterId: number | null;
  costCenterName: string | null;
  departmentTagId: number | null;
  departmentTagName: string | null;
  warehouseId: number | null;
  warehouseName: string | null;
  qtyInBaseUnit: number;
  unitPrice: number;
  discountAmount: number;
  taxAmount: number;
  grossRevenue: number;
  netRevenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
  sign: 1 | -1;
}

export interface ProfitFilter {
  fromDate?: string;
  toDate?: string;
  warehouseId?: number;
  customerId?: number;
  productId?: number;
  salesRepId?: number;
  costCenterId?: number;
  departmentTagId?: number;
  saleType?: "POS" | "wholesale" | "service" | "bundle" | "stock";
}

// ─────────────────────────────────────────────────────────────────────────────
// Core: Record profit facts when invoice is posted
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called immediately after an invoice is posted.
 * Inserts one row per invoice line into profit_line_facts.
 * Idempotent: deletes existing rows for this invoice first.
 */
export async function recordProfitFacts(invoiceId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Fetch invoice header
  const [invRows] = await db.execute(sql`
    SELECT
      si.id, si.invoiceNumber, si.invoiceDate, si.type as invoiceType,
      si.paymentMethod, si.customerId, si.salesRepId, si.warehouseId,
      si.departmentTagId,
      c.nameAr as customerName,
      sr.nameAr as salesRepName,
      w.nameAr as warehouseName,
      dt.nameAr as departmentTagName
    FROM sales_invoices si
    LEFT JOIN customers c ON si.customerId = c.id
    LEFT JOIN sales_reps sr ON si.salesRepId = sr.id
    LEFT JOIN warehouses w ON si.warehouseId = w.id
    LEFT JOIN department_tags dt ON si.departmentTagId = dt.id
    WHERE si.id = ${invoiceId}
  `) as unknown as any[][];
  const inv = (invRows as any[])[0];
  if (!inv) throw new Error(`Invoice ${invoiceId} not found`);

  // Fetch invoice lines with product info
  const [lineRows] = await db.execute(sql`
    SELECT
      sil.id as lineId,
      sil.productId, sil.quantity, sil.unitPrice,
      sil.discountAmount, sil.taxAmount, sil.lineTotal,
      sil.costPrice, sil.costSnapshot, sil.bundle_cost_snapshot,
      sil.is_bundle_line, sil.unit_conversion_ratio,
      p.code as productCode, p.nameAr as productName, p.item_type,
      p.taxRate as productTaxRate
    FROM sales_invoice_lines sil
    JOIN products p ON sil.productId = p.id
    WHERE sil.invoiceId = ${invoiceId}
  `) as unknown as any[][];
  const lines = lineRows as any[];

  if (lines.length === 0) return;

  // Delete existing facts for this invoice (idempotent)
  await db.execute(sql`DELETE FROM profit_line_facts WHERE invoice_id = ${invoiceId}`);

  const sign = inv.invoiceType === "return" ? -1 : 1;
  const invoiceDateStr = inv.invoiceDate instanceof Date
    ? inv.invoiceDate.toISOString().substring(0, 10)
    : String(inv.invoiceDate).substring(0, 10);

  // Determine sale type from payment method / invoice type
  const determineSaleType = (
    paymentMethod: string,
    itemType: string,
    isBundleLine: boolean,
    invoiceType: string
  ): "POS" | "wholesale" | "service" | "bundle" | "stock" => {
    if (itemType === "service") return "service";
    if (isBundleLine || itemType === "bundle") return "bundle";
    if (paymentMethod === "cash" || paymentMethod === "card") return "POS";
    return "stock";
  };

  for (const line of lines) {
    const isBundleLine = Boolean(line.is_bundle_line);
    const itemType: string = line.item_type || "stock";
    const convRatio = Number(line.unit_conversion_ratio) || 1;
    const qtyInBase = Number(line.quantity) * convRatio;

    // ── COGS from snapshot ──────────────────────────────────────────────────
    let cogs = 0;
    if (isBundleLine || itemType === "bundle") {
      // Bundle: total bundle cost snapshot
      cogs = Number(line.bundle_cost_snapshot || 0);
    } else if (itemType === "service") {
      cogs = 0;
    } else {
      // Stock: costSnapshot per base unit × qty in base units
      const costPerBase = Number(line.costSnapshot || line.costPrice || 0);
      cogs = costPerBase * qtyInBase;
    }

    // ── Revenue calculation ─────────────────────────────────────────────────
    const grossRevenue = Number(line.lineTotal) + Number(line.discountAmount || 0);
    const netRevenue = Number(line.lineTotal); // lineTotal = after discount, before VAT
    const taxAmount = Number(line.taxAmount || 0);

    // ── Profit ─────────────────────────────────────────────────────────────
    const grossProfit = netRevenue - cogs;
    const marginPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;

    const saleType = determineSaleType(
      inv.paymentMethod,
      itemType,
      isBundleLine,
      inv.invoiceType
    );

    // Fetch cost center from journal entry lines linked to this invoice
    // (cost center is on the COGS line)
    let costCenterId: number | null = null;
    let costCenterName: string | null = null;
    try {
      const [ccRows] = await db.execute(sql`
        SELECT jel.costCenterId, cc.nameAr as ccName
        FROM journal_entries je
        JOIN journal_entry_lines jel ON jel.entryId = je.id
        LEFT JOIN cost_centers cc ON cc.id = jel.costCenterId
        WHERE je.referenceId = ${invoiceId}
          AND je.referenceType IN ('sale','sales_invoice')
          AND jel.costCenterId IS NOT NULL
        LIMIT 1
      `) as unknown as any[][];
      const ccRow = (ccRows as any[])[0];
      if (ccRow) {
        costCenterId = ccRow.costCenterId;
        costCenterName = ccRow.ccName;
      }
    } catch (_) { /* cost center optional */ }

    await db.execute(sql`
      INSERT INTO profit_line_facts (
        invoice_id, invoice_line_id, invoice_number, invoice_date,
        invoice_type, sale_type,
        product_id, product_code, product_name,
        customer_id, customer_name,
        sales_rep_id, sales_rep_name,
        cost_center_id, cost_center_name,
        department_tag_id, department_tag_name,
        warehouse_id, warehouse_name,
        qty_in_base_unit, unit_price, discount_amount, tax_amount,
        gross_revenue, net_revenue, cogs, gross_profit, margin_pct, sign
      ) VALUES (
        ${invoiceId}, ${line.lineId}, ${inv.invoiceNumber}, ${invoiceDateStr},
        ${inv.invoiceType}, ${saleType},
        ${line.productId}, ${line.productCode || ''}, ${line.productName || ''},
        ${inv.customerId ?? null}, ${inv.customerName ?? null},
        ${inv.salesRepId ?? null}, ${inv.salesRepName ?? null},
        ${costCenterId}, ${costCenterName},
        ${inv.departmentTagId ?? null}, ${inv.departmentTagName ?? null},
        ${inv.warehouseId ?? null}, ${inv.warehouseName ?? null},
        ${String(qtyInBase * sign)}, ${String(line.unitPrice)},
        ${String(Number(line.discountAmount || 0) * sign)},
        ${String(taxAmount * sign)},
        ${String(grossRevenue * sign)}, ${String(netRevenue * sign)},
        ${String(cogs * sign)}, ${String(grossProfit * sign)},
        ${String(marginPct)}, ${sign}
      )
    `);
  }

  // Refresh summary tables
  await refreshProfitSummaries(invoiceId);
}

// ─────────────────────────────────────────────────────────────────────────────
// Summary Refresh
// ─────────────────────────────────────────────────────────────────────────────

export async function refreshProfitSummaries(invoiceId?: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await Promise.all([
    refreshProfitByItem(db),
    refreshProfitByCustomer(db),
    refreshProfitBySalesRep(db),
    refreshProfitByCostCenter(db),
    refreshProfitByPeriod(db),
  ]);
}

async function refreshProfitByItem(db: any): Promise<void> {
  await db.execute(sql`
    INSERT INTO profit_by_item_summary
      (product_id, product_code, product_name, total_qty, total_revenue,
       total_cogs, gross_profit, margin_pct, last_sale_date)
    SELECT
      product_id,
      MAX(product_code),
      MAX(product_name),
      SUM(qty_in_base_unit)                                       AS total_qty,
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct,
      MAX(invoice_date)                                           AS last_sale_date
    FROM profit_line_facts
    GROUP BY product_id
    ON DUPLICATE KEY UPDATE
      product_code   = VALUES(product_code),
      product_name   = VALUES(product_name),
      total_qty      = VALUES(total_qty),
      total_revenue  = VALUES(total_revenue),
      total_cogs     = VALUES(total_cogs),
      gross_profit   = VALUES(gross_profit),
      margin_pct     = VALUES(margin_pct),
      last_sale_date = VALUES(last_sale_date),
      updated_at     = NOW()
  `);
}

async function refreshProfitByCustomer(db: any): Promise<void> {
  await db.execute(sql`
    INSERT INTO profit_by_customer_summary
      (customer_id, customer_name, total_revenue, total_cogs,
       gross_profit, margin_pct, invoice_count, last_sale_date)
    SELECT
      customer_id,
      MAX(customer_name),
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct,
      COUNT(DISTINCT invoice_id)                                  AS invoice_count,
      MAX(invoice_date)                                           AS last_sale_date
    FROM profit_line_facts
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
    ON DUPLICATE KEY UPDATE
      customer_name  = VALUES(customer_name),
      total_revenue  = VALUES(total_revenue),
      total_cogs     = VALUES(total_cogs),
      gross_profit   = VALUES(gross_profit),
      margin_pct     = VALUES(margin_pct),
      invoice_count  = VALUES(invoice_count),
      last_sale_date = VALUES(last_sale_date),
      updated_at     = NOW()
  `);
}

async function refreshProfitBySalesRep(db: any): Promise<void> {
  await db.execute(sql`
    INSERT INTO profit_by_salesrep_summary
      (sales_rep_id, sales_rep_name, total_revenue, total_cogs,
       gross_profit, margin_pct, invoice_count, last_sale_date)
    SELECT
      sales_rep_id,
      MAX(sales_rep_name),
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct,
      COUNT(DISTINCT invoice_id)                                  AS invoice_count,
      MAX(invoice_date)                                           AS last_sale_date
    FROM profit_line_facts
    WHERE sales_rep_id IS NOT NULL
    GROUP BY sales_rep_id
    ON DUPLICATE KEY UPDATE
      sales_rep_name = VALUES(sales_rep_name),
      total_revenue  = VALUES(total_revenue),
      total_cogs     = VALUES(total_cogs),
      gross_profit   = VALUES(gross_profit),
      margin_pct     = VALUES(margin_pct),
      invoice_count  = VALUES(invoice_count),
      last_sale_date = VALUES(last_sale_date),
      updated_at     = NOW()
  `);
}

async function refreshProfitByCostCenter(db: any): Promise<void> {
  await db.execute(sql`
    INSERT INTO profit_by_costcenter_summary
      (cost_center_id, cost_center_name, total_revenue, total_cogs, gross_profit, margin_pct)
    SELECT
      cost_center_id,
      MAX(cost_center_name),
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct
    FROM profit_line_facts
    WHERE cost_center_id IS NOT NULL
    GROUP BY cost_center_id
    ON DUPLICATE KEY UPDATE
      cost_center_name = VALUES(cost_center_name),
      total_revenue    = VALUES(total_revenue),
      total_cogs       = VALUES(total_cogs),
      gross_profit     = VALUES(gross_profit),
      margin_pct       = VALUES(margin_pct),
      updated_at       = NOW()
  `);
}

async function refreshProfitByPeriod(db: any): Promise<void> {
  // Daily
  await db.execute(sql`
    INSERT INTO profit_by_period_summary
      (period_key, period_type, total_revenue, total_cogs, gross_profit, margin_pct, invoice_count)
    SELECT
      DATE_FORMAT(invoice_date, '%Y-%m-%d')                       AS period_key,
      'daily'                                                     AS period_type,
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct,
      COUNT(DISTINCT invoice_id)                                  AS invoice_count
    FROM profit_line_facts
    GROUP BY DATE_FORMAT(invoice_date, '%Y-%m-%d')
    ON DUPLICATE KEY UPDATE
      total_revenue = VALUES(total_revenue),
      total_cogs    = VALUES(total_cogs),
      gross_profit  = VALUES(gross_profit),
      margin_pct    = VALUES(margin_pct),
      invoice_count = VALUES(invoice_count),
      updated_at    = NOW()
  `);

  // Monthly
  await db.execute(sql`
    INSERT INTO profit_by_period_summary
      (period_key, period_type, total_revenue, total_cogs, gross_profit, margin_pct, invoice_count)
    SELECT
      DATE_FORMAT(invoice_date, '%Y-%m')                          AS period_key,
      'monthly'                                                   AS period_type,
      SUM(net_revenue)                                            AS total_revenue,
      SUM(cogs)                                                   AS total_cogs,
      SUM(gross_profit)                                           AS gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 4)
           ELSE 0 END                                             AS margin_pct,
      COUNT(DISTINCT invoice_id)                                  AS invoice_count
    FROM profit_line_facts
    GROUP BY DATE_FORMAT(invoice_date, '%Y-%m')
    ON DUPLICATE KEY UPDATE
      total_revenue = VALUES(total_revenue),
      total_cogs    = VALUES(total_cogs),
      gross_profit  = VALUES(gross_profit),
      margin_pct    = VALUES(margin_pct),
      invoice_count = VALUES(invoice_count),
      updated_at    = NOW()
  `);
}

// ─────────────────────────────────────────────────────────────────────────────
// Query Helpers (with multi-dimensional filters)
// ─────────────────────────────────────────────────────────────────────────────

function buildWhereClause(filter: ProfitFilter): string {
  const parts: string[] = [];
  if (filter.fromDate)        parts.push(`invoice_date >= '${filter.fromDate}'`);
  if (filter.toDate)          parts.push(`invoice_date <= '${filter.toDate}'`);
  if (filter.warehouseId)     parts.push(`warehouse_id = ${filter.warehouseId}`);
  if (filter.customerId)      parts.push(`customer_id = ${filter.customerId}`);
  if (filter.productId)       parts.push(`product_id = ${filter.productId}`);
  if (filter.salesRepId)      parts.push(`sales_rep_id = ${filter.salesRepId}`);
  if (filter.costCenterId)    parts.push(`cost_center_id = ${filter.costCenterId}`);
  if (filter.departmentTagId) parts.push(`department_tag_id = ${filter.departmentTagId}`);
  if (filter.saleType)        parts.push(`sale_type = '${filter.saleType}'`);
  return parts.length > 0 ? "WHERE " + parts.join(" AND ") : "";
}

export async function getProfitByItem(filter: ProfitFilter = {}): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const where = buildWhereClause(filter);
  const [rows] = await db.execute(sql`
    SELECT
      product_id, MAX(product_code) as product_code, MAX(product_name) as product_name,
      SUM(qty_in_base_unit)  as total_qty,
      SUM(net_revenue)       as total_revenue,
      SUM(cogs)              as total_cogs,
      SUM(gross_profit)      as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END        as margin_pct,
      MAX(invoice_date)      as last_sale_date,
      COUNT(DISTINCT invoice_id) as invoice_count
    FROM profit_line_facts
    ${sql.raw(where)}
    GROUP BY product_id
    ORDER BY gross_profit DESC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    productId:    Number(r.product_id),
    productCode:  r.product_code,
    productName:  r.product_name,
    totalQty:     Number(r.total_qty),
    totalRevenue: Number(r.total_revenue),
    totalCogs:    Number(r.total_cogs),
    grossProfit:  Number(r.gross_profit),
    marginPct:    Number(r.margin_pct),
    lastSaleDate: r.last_sale_date,
    invoiceCount: Number(r.invoice_count),
  }));
}

export async function getProfitByCustomer(filter: ProfitFilter = {}): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const where = buildWhereClause({ ...filter, customerId: undefined });
  const [rows] = await db.execute(sql`
    SELECT
      customer_id, MAX(customer_name) as customer_name,
      SUM(net_revenue)   as total_revenue,
      SUM(cogs)          as total_cogs,
      SUM(gross_profit)  as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END    as margin_pct,
      COUNT(DISTINCT invoice_id) as invoice_count,
      MAX(invoice_date)  as last_sale_date
    FROM profit_line_facts
    ${sql.raw(where ? where + " AND customer_id IS NOT NULL" : "WHERE customer_id IS NOT NULL")}
    ${filter.customerId ? sql`AND customer_id = ${filter.customerId}` : sql``}
    GROUP BY customer_id
    ORDER BY gross_profit DESC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    customerId:   Number(r.customer_id),
    customerName: r.customer_name,
    totalRevenue: Number(r.total_revenue),
    totalCogs:    Number(r.total_cogs),
    grossProfit:  Number(r.gross_profit),
    marginPct:    Number(r.margin_pct),
    invoiceCount: Number(r.invoice_count),
    lastSaleDate: r.last_sale_date,
  }));
}

export async function getProfitBySalesRep(filter: ProfitFilter = {}): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const where = buildWhereClause({ ...filter, salesRepId: undefined });
  const [rows] = await db.execute(sql`
    SELECT
      sales_rep_id, MAX(sales_rep_name) as sales_rep_name,
      SUM(net_revenue)   as total_revenue,
      SUM(cogs)          as total_cogs,
      SUM(gross_profit)  as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END    as margin_pct,
      COUNT(DISTINCT invoice_id) as invoice_count,
      MAX(invoice_date)  as last_sale_date
    FROM profit_line_facts
    ${sql.raw(where ? where + " AND sales_rep_id IS NOT NULL" : "WHERE sales_rep_id IS NOT NULL")}
    ${filter.salesRepId ? sql`AND sales_rep_id = ${filter.salesRepId}` : sql``}
    GROUP BY sales_rep_id
    ORDER BY gross_profit DESC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    salesRepId:   Number(r.sales_rep_id),
    salesRepName: r.sales_rep_name,
    totalRevenue: Number(r.total_revenue),
    totalCogs:    Number(r.total_cogs),
    grossProfit:  Number(r.gross_profit),
    marginPct:    Number(r.margin_pct),
    invoiceCount: Number(r.invoice_count),
    lastSaleDate: r.last_sale_date,
  }));
}

export async function getProfitByCostCenter(filter: ProfitFilter = {}): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const where = buildWhereClause({ ...filter, costCenterId: undefined });
  const [rows] = await db.execute(sql`
    SELECT
      cost_center_id, MAX(cost_center_name) as cost_center_name,
      SUM(net_revenue)   as total_revenue,
      SUM(cogs)          as total_cogs,
      SUM(gross_profit)  as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END    as margin_pct
    FROM profit_line_facts
    ${sql.raw(where ? where + " AND cost_center_id IS NOT NULL" : "WHERE cost_center_id IS NOT NULL")}
    ${filter.costCenterId ? sql`AND cost_center_id = ${filter.costCenterId}` : sql``}
    GROUP BY cost_center_id
    ORDER BY gross_profit DESC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    costCenterId:   Number(r.cost_center_id),
    costCenterName: r.cost_center_name,
    totalRevenue:   Number(r.total_revenue),
    totalCogs:      Number(r.total_cogs),
    grossProfit:    Number(r.gross_profit),
    marginPct:      Number(r.margin_pct),
  }));
}

export async function getProfitByPeriod(
  filter: ProfitFilter & { groupBy?: "daily" | "monthly" | "custom" } = {}
): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const groupBy = filter.groupBy || "monthly";
  const where = buildWhereClause(filter);

  let groupExpr: string;
  let labelExpr: string;
  if (groupBy === "daily") {
    groupExpr = "DATE_FORMAT(invoice_date, '%Y-%m-%d')";
    labelExpr = "DATE_FORMAT(invoice_date, '%Y-%m-%d')";
  } else {
    groupExpr = "DATE_FORMAT(invoice_date, '%Y-%m')";
    labelExpr = "DATE_FORMAT(invoice_date, '%Y-%m')";
  }

  const [rows] = await db.execute(sql`
    SELECT
      ${sql.raw(labelExpr)}        as period_label,
      SUM(net_revenue)             as total_revenue,
      SUM(cogs)                    as total_cogs,
      SUM(gross_profit)            as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END              as margin_pct,
      COUNT(DISTINCT invoice_id)   as invoice_count
    FROM profit_line_facts
    ${sql.raw(where)}
    GROUP BY ${sql.raw(groupExpr)}
    ORDER BY period_label ASC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    periodLabel:  r.period_label,
    totalRevenue: Number(r.total_revenue),
    totalCogs:    Number(r.total_cogs),
    grossProfit:  Number(r.gross_profit),
    marginPct:    Number(r.margin_pct),
    invoiceCount: Number(r.invoice_count),
  }));
}

export async function getProfitByDepartment(filter: ProfitFilter = {}): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const where = buildWhereClause({ ...filter, departmentTagId: undefined });
  const [rows] = await db.execute(sql`
    SELECT
      department_tag_id, MAX(department_tag_name) as dept_name,
      SUM(net_revenue)   as total_revenue,
      SUM(cogs)          as total_cogs,
      SUM(gross_profit)  as gross_profit,
      CASE WHEN SUM(net_revenue) > 0
           THEN ROUND(SUM(gross_profit) / SUM(net_revenue) * 100, 2)
           ELSE 0 END    as margin_pct,
      COUNT(DISTINCT invoice_id) as invoice_count
    FROM profit_line_facts
    ${sql.raw(where ? where + " AND department_tag_id IS NOT NULL" : "WHERE department_tag_id IS NOT NULL")}
    ${filter.departmentTagId ? sql`AND department_tag_id = ${filter.departmentTagId}` : sql``}
    GROUP BY department_tag_id
    ORDER BY gross_profit DESC
  `) as unknown as any[][];
  return (rows as any[]).map(r => ({
    departmentTagId:   Number(r.department_tag_id),
    departmentTagName: r.dept_name,
    totalRevenue:      Number(r.total_revenue),
    totalCogs:         Number(r.total_cogs),
    grossProfit:       Number(r.gross_profit),
    marginPct:         Number(r.margin_pct),
    invoiceCount:      Number(r.invoice_count),
  }));
}

/**
 * GL Reconciliation: compare profit_line_facts totals against journal entries
 * COGS account (id=23) and Revenue account (id=20).
 */
export async function reconcileWithGL(filter: ProfitFilter = {}): Promise<{
  profitFactsRevenue: number;
  profitFactsCogs: number;
  glRevenue: number;
  glCogs: number;
  revenueMatch: boolean;
  cogsMatch: boolean;
  diff: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const where = buildWhereClause(filter);

  // Profit facts totals
  const [factRows] = await db.execute(sql`
    SELECT
      COALESCE(SUM(net_revenue), 0) as total_revenue,
      COALESCE(SUM(cogs), 0)        as total_cogs
    FROM profit_line_facts
    ${sql.raw(where)}
  `) as unknown as any[][];
  const facts = (factRows as any[])[0];

  // GL totals from journal entries
  const dateFilter = filter.fromDate || filter.toDate
    ? `WHERE je.entryDate >= '${filter.fromDate || "2000-01-01"}' AND je.entryDate <= '${filter.toDate || "2099-12-31"}'`
    : "";

  const [glRows] = await db.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN jel.accountId = 20 THEN jel.credit - jel.debit ELSE 0 END), 0) as gl_revenue,
      COALESCE(SUM(CASE WHEN jel.accountId = 23 THEN jel.debit - jel.credit ELSE 0 END), 0) as gl_cogs
    FROM journal_entries je
    JOIN journal_entry_lines jel ON jel.entryId = je.id
    ${sql.raw(dateFilter)}
  `) as unknown as any[][];
  const gl = (glRows as any[])[0];

  const pfRev  = Number(facts.total_revenue);
  const pfCogs = Number(facts.total_cogs);
  const glRev  = Number(gl.gl_revenue);
  const glCogs = Number(gl.gl_cogs);

  return {
    profitFactsRevenue: pfRev,
    profitFactsCogs:    pfCogs,
    glRevenue:          glRev,
    glCogs:             glCogs,
    revenueMatch:       Math.abs(pfRev - glRev) < 0.01,
    cogsMatch:          Math.abs(pfCogs - glCogs) < 0.01,
    diff:               Math.abs(pfRev - glRev) + Math.abs(pfCogs - glCogs),
  };
}

/**
 * Rebuild all profit_line_facts from scratch (for historical data migration).
 * Processes all posted invoices.
 */
export async function rebuildAllProfitFacts(): Promise<{ processed: number; errors: string[] }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [invRows] = await db.execute(sql`
    SELECT id FROM sales_invoices
    WHERE status IN ('posted','paid','partial','reversed')
    ORDER BY invoiceDate ASC
  `) as unknown as any[][];
  const invoices = invRows as any[];

  let processed = 0;
  const errors: string[] = [];

  for (const inv of invoices) {
    try {
      await recordProfitFacts(inv.id);
      processed++;
    } catch (e: any) {
      errors.push(`Invoice ${inv.id}: ${e.message}`);
    }
  }

  return { processed, errors };
}
