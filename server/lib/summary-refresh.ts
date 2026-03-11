/**
 * Summary Refresh Engine
 * Populates and refreshes summary tables after posting operations.
 * These tables serve as materialized views for fast dashboard/report queries.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";

// Helper: get awaited db instance
async function db() { return await getDb(); }

// ── Refresh monthly_sales_summary ────────────────────────────────────────────
export async function refreshMonthlySales(year?: number, month?: number) {
  const db = await getDb(); if (!db) return;
  const whereClause =
    year && month
      ? `WHERE YEAR(si.invoiceDate) = ${year} AND MONTH(si.invoiceDate) = ${month}`
      : "";

  await db.execute(`
    INSERT INTO monthly_sales_summary
      (year, month, total_invoices, total_revenue, total_cost, gross_profit, total_vat, total_discount)
    SELECT
      YEAR(si.invoiceDate)                        AS year,
      MONTH(si.invoiceDate)                       AS month,
      COUNT(*)                                    AS total_invoices,
      COALESCE(SUM(si.totalAmount), 0)            AS total_revenue,
      COALESCE(SUM(
        SELECT COALESCE(SUM(sil.quantity * sil.costPrice), 0)
        FROM sales_invoice_lines sil WHERE sil.invoiceId = si.id
      ), 0)                                       AS total_cost,
      COALESCE(SUM(si.grossProfitSnapshot), 0)    AS gross_profit,
      COALESCE(SUM(si.vatTotal), 0)               AS total_vat,
      COALESCE(SUM(si.discountAmount), 0)         AS total_discount
    FROM sales_invoices si
    WHERE si.status = 'posted' AND si.type = 'invoice'
    ${whereClause ? "AND " + whereClause.replace("WHERE ", "") : ""}
    GROUP BY YEAR(si.invoiceDate), MONTH(si.invoiceDate)
    ON DUPLICATE KEY UPDATE
      total_invoices  = VALUES(total_invoices),
      total_revenue   = VALUES(total_revenue),
      total_cost      = VALUES(total_cost),
      gross_profit    = VALUES(gross_profit),
      total_vat       = VALUES(total_vat),
      total_discount  = VALUES(total_discount),
      updated_at      = NOW()
  `);
}

// ── Refresh product_profit_summary ───────────────────────────────────────────
export async function refreshProductProfit() {
  const db = await getDb(); if (!db) return;
  await db.execute(`
    INSERT INTO product_profit_summary
      (product_id, product_name, product_code, total_qty_sold,
       total_revenue, total_cost, gross_profit, profit_margin, last_sale_date)
    SELECT
      p.id                                                    AS product_id,
      p.name                                                  AS product_name,
      p.code                                                  AS product_code,
      COALESCE(SUM(sil.quantity), 0)                         AS total_qty_sold,
      COALESCE(SUM(sil.quantity * sil.unitPrice), 0)         AS total_revenue,
      COALESCE(SUM(sil.quantity * sil.costPrice), 0)         AS total_cost,
      COALESCE(SUM(sil.quantity * (sil.unitPrice - sil.costPrice)), 0) AS gross_profit,
      CASE
        WHEN SUM(sil.quantity * sil.unitPrice) > 0
        THEN ROUND(SUM(sil.quantity * (sil.unitPrice - sil.costPrice)) /
                   SUM(sil.quantity * sil.unitPrice) * 100, 4)
        ELSE 0
      END                                                     AS profit_margin,
      MAX(si.invoiceDate)                                     AS last_sale_date
    FROM products p
    LEFT JOIN sales_invoice_lines sil ON sil.productId = p.id
    LEFT JOIN sales_invoices si ON si.id = sil.invoiceId
      AND si.status = 'posted' AND si.type = 'invoice'
    GROUP BY p.id, p.name, p.code
    ON DUPLICATE KEY UPDATE
      product_name    = VALUES(product_name),
      total_qty_sold  = VALUES(total_qty_sold),
      total_revenue   = VALUES(total_revenue),
      total_cost      = VALUES(total_cost),
      gross_profit    = VALUES(gross_profit),
      profit_margin   = VALUES(profit_margin),
      last_sale_date  = VALUES(last_sale_date),
      updated_at      = NOW()
  `);
}

// ── Refresh inventory_summary ─────────────────────────────────────────────────
export async function refreshInventorySummary() {
  const db = await getDb(); if (!db) return;
  await db.execute(`
    INSERT INTO inventory_summary
      (product_id, product_name, product_code, total_qty, total_value, avg_cost, min_stock, is_low_stock)
    SELECT
      p.id                                                      AS product_id,
      p.name                                                    AS product_name,
      p.code                                                    AS product_code,
      COALESCE(SUM(inv.quantity), 0)                           AS total_qty,
      COALESCE(SUM(inv.quantity * inv.averageCost), 0)         AS total_value,
      CASE WHEN SUM(inv.quantity) > 0
           THEN SUM(inv.quantity * inv.averageCost) / SUM(inv.quantity)
           ELSE 0 END                                           AS avg_cost,
      COALESCE(p.minStockLevel, 0)                             AS min_stock,
      CASE WHEN COALESCE(SUM(inv.quantity), 0) <= COALESCE(p.minStockLevel, 0)
           THEN 1 ELSE 0 END                                   AS is_low_stock
    FROM products p
    LEFT JOIN inventory inv ON inv.productId = p.id
    WHERE p.isActive = 1
    GROUP BY p.id, p.name, p.code, p.minStockLevel
    ON DUPLICATE KEY UPDATE
      product_name  = VALUES(product_name),
      total_qty     = VALUES(total_qty),
      total_value   = VALUES(total_value),
      avg_cost      = VALUES(avg_cost),
      min_stock     = VALUES(min_stock),
      is_low_stock  = VALUES(is_low_stock),
      updated_at    = NOW()
  `);
}

// ── Refresh dashboard_kpi_snapshot ───────────────────────────────────────────
export async function refreshDashboardKPI() {
  const db = await getDb(); if (!db) return;

  // Single mega-query to compute all KPIs in one round-trip
  const [rows] = await db.execute(`
    SELECT
      -- Sales today
      (SELECT COALESCE(SUM(totalAmount), 0) FROM sales_invoices
       WHERE status='posted' AND type='invoice' AND DATE(invoiceDate) = CURDATE()) AS sales_today,

      -- Sales this month
      (SELECT COALESCE(SUM(totalAmount), 0) FROM sales_invoices
       WHERE status='posted' AND type='invoice'
         AND YEAR(invoiceDate) = YEAR(CURDATE())
         AND MONTH(invoiceDate) = MONTH(CURDATE())) AS sales_this_month,

      -- Profit this month (from summary table if available, else compute)
      (SELECT COALESCE(gross_profit, 0) FROM monthly_sales_summary
       WHERE year = YEAR(CURDATE()) AND month = MONTH(CURDATE())
       LIMIT 1) AS profit_this_month,

      -- Outstanding receivables
      (SELECT COALESCE(SUM(si.totalAmount - COALESCE(
        (SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id), 0
      )), 0)
       FROM sales_invoices si WHERE si.status='posted' AND si.type='invoice'
         AND si.paymentStatus IN ('unpaid','partial')) AS outstanding_receivables,

      -- Pending approvals
      (SELECT COUNT(*) FROM workflow_instances WHERE status='pending') AS pending_approvals,

      -- Total customers
      (SELECT COUNT(*) FROM customers WHERE isActive=1) AS total_customers,

      -- Total products
      (SELECT COUNT(*) FROM products WHERE isActive=1) AS total_products,

      -- Low stock count
      (SELECT COUNT(*) FROM inventory_summary WHERE is_low_stock=1) AS low_stock_count
  `) as any;

  const r = (rows as any[])[0];
  const salesMonth = parseFloat(r.sales_this_month || 0);
  const profitMonth = parseFloat(r.profit_this_month || 0);
  const marginPct = salesMonth > 0 ? (profitMonth / salesMonth) * 100 : 0;

  const st = parseFloat(r.sales_today || 0);
  const sm = salesMonth;
  const pm = profitMonth;
  const mp = parseFloat(marginPct.toFixed(4));
  const or_ = parseFloat(r.outstanding_receivables || 0);
  const pa = parseInt(r.pending_approvals || 0);
  const tc = parseInt(r.total_customers || 0);
  const tp = parseInt(r.total_products || 0);
  const ls = parseInt(r.low_stock_count || 0);
  await db.execute(sql`
    INSERT INTO dashboard_kpi_snapshot
      (id, sales_today, sales_this_month, profit_this_month, profit_margin_pct,
       outstanding_receivables, pending_approvals, total_customers, total_products, low_stock_count)
    VALUES (1, ${st}, ${sm}, ${pm}, ${mp}, ${or_}, ${pa}, ${tc}, ${tp}, ${ls})
    ON DUPLICATE KEY UPDATE
      sales_today             = VALUES(sales_today),
      sales_this_month        = VALUES(sales_this_month),
      profit_this_month       = VALUES(profit_this_month),
      profit_margin_pct       = VALUES(profit_margin_pct),
      outstanding_receivables = VALUES(outstanding_receivables),
      pending_approvals       = VALUES(pending_approvals),
      total_customers         = VALUES(total_customers),
      total_products          = VALUES(total_products),
      low_stock_count         = VALUES(low_stock_count),
      updated_at              = NOW()
  `);
}

// ── Refresh customer_aging_summary ────────────────────────────────────────────
export async function refreshAgingSummary() {
  const db = await getDb(); if (!db) return;
  await db.execute(`
    INSERT INTO customer_aging_summary
      (customer_id, customer_name, current_balance,
       overdue_30, overdue_60, overdue_90, overdue_90plus, total_outstanding)
    SELECT
      c.id,
      c.name,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(), si.invoiceDate) <= 30
        THEN si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
        ELSE 0 END), 0) AS current_balance,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(), si.invoiceDate) BETWEEN 31 AND 60
        THEN si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
        ELSE 0 END), 0) AS overdue_30,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(), si.invoiceDate) BETWEEN 61 AND 90
        THEN si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
        ELSE 0 END), 0) AS overdue_60,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(), si.invoiceDate) BETWEEN 91 AND 180
        THEN si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
        ELSE 0 END), 0) AS overdue_90,
      COALESCE(SUM(CASE WHEN DATEDIFF(CURDATE(), si.invoiceDate) > 180
        THEN si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
        ELSE 0 END), 0) AS overdue_90plus,
      COALESCE(SUM(
        si.totalAmount - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.invoiceId = si.id),0)
      ), 0) AS total_outstanding
    FROM customers c
    LEFT JOIN sales_invoices si ON si.customerId = c.id
      AND si.status = 'posted' AND si.type = 'invoice'
      AND si.paymentStatus IN ('unpaid','partial')
    GROUP BY c.id, c.name
    ON DUPLICATE KEY UPDATE
      customer_name       = VALUES(customer_name),
      current_balance     = VALUES(current_balance),
      overdue_30          = VALUES(overdue_30),
      overdue_60          = VALUES(overdue_60),
      overdue_90          = VALUES(overdue_90),
      overdue_90plus      = VALUES(overdue_90plus),
      total_outstanding   = VALUES(total_outstanding),
      updated_at          = NOW()
  `);
}

// ── Full refresh (run on startup + scheduled) ─────────────────────────────────
export async function refreshAllSummaries() {
  const t0 = Date.now();
  await Promise.all([
    refreshInventorySummary(),
    refreshProductProfit(),
  ]);
  // KPI depends on inventory_summary being fresh
  await refreshDashboardKPI();
  return Date.now() - t0;
}
