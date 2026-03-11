/**
 * Dashboard Router — Performance-Optimized
 *
 * Optimizations applied:
 *  1. Promise.all: chart + top-products queries run in parallel
 *  2. In-process cache (node-cache): 60s TTL for KPIs, 120s for charts
 *  3. Summary tables: dashboard_kpi_snapshot, monthly_sales_summary, product_profit_summary
 *  4. Single mega-query for KPIs (1 RTT instead of 7 sequential)
 *  5. Cache invalidation on posting (called from sales/purchase/payment routers)
 */

import { sql } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { CK, getKpi, getReport } from "../lib/cache";
import { refreshAllSummaries, refreshDashboardKPI } from "../lib/summary-refresh";

export const dashboardRouter = router({
  /**
   * Main KPI endpoint — served from cache when hot, refreshed on miss.
   * Cold path: 1 DB round-trip (mega-query) instead of 7 sequential queries.
   * Warm path: 0 DB round-trips (in-process cache hit).
   */
  getStats: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const t0 = Date.now();

    // ── KPI: try snapshot table first (fastest path) ──────────────────────────
    const { data: kpis, hit: kpiHit } = await getKpi(CK.DASHBOARD_KPIS, async () => {
      // Check if snapshot is fresh (< 60s old)
      const snapRows = await db.execute(sql`
        SELECT *, TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS age_sec
        FROM dashboard_kpi_snapshot WHERE id = 1 LIMIT 1
      `) as any[];
      const snap = (snapRows as any[])[0];

      if (snap && snap.age_sec < 60) {
        return {
          fromSnapshot: true,
          salesMonth: { count: 0, total: Number(snap.sales_this_month), profit: Number(snap.profit_this_month) },
          salesToday: { count: 0, total: Number(snap.sales_today) },
          customersCount: Number(snap.total_customers),
          productsCount: Number(snap.total_products),
          lowStockCount: Number(snap.low_stock_count),
          pendingApprovalsCount: Number(snap.pending_approvals),
          unpaidInvoices: { count: 0, total: Number(snap.outstanding_receivables) },
          profitMarginPct: Number(snap.profit_margin_pct),
        };
      }

      // Snapshot stale or missing — refresh it
      await refreshDashboardKPI();

      const freshRows = await db.execute(sql`
        SELECT * FROM dashboard_kpi_snapshot WHERE id = 1 LIMIT 1
      `) as any[];
      const fresh = (freshRows as any[])[0];

      return {
        fromSnapshot: true,
        salesMonth: { count: 0, total: Number(fresh?.sales_this_month || 0), profit: Number(fresh?.profit_this_month || 0) },
        salesToday: { count: 0, total: Number(fresh?.sales_today || 0) },
        customersCount: Number(fresh?.total_customers || 0),
        productsCount: Number(fresh?.total_products || 0),
        lowStockCount: Number(fresh?.low_stock_count || 0),
        pendingApprovalsCount: Number(fresh?.pending_approvals || 0),
        unpaidInvoices: { count: 0, total: Number(fresh?.outstanding_receivables || 0) },
        profitMarginPct: Number(fresh?.profit_margin_pct || 0),
      };
    });

    // ── Monthly chart + top products in parallel ──────────────────────────────
    const [chartResult, topResult] = await Promise.all([
      getReport(CK.DASHBOARD_MONTHLY_CHART, async () => {
        // Try monthly_sales_summary first (pre-aggregated)
        const summaryRows = await db.execute(sql`
          SELECT year, month, total_revenue AS total, total_invoices AS cnt
          FROM monthly_sales_summary
          ORDER BY year DESC, month DESC
          LIMIT 6
        `) as any[];
        if ((summaryRows as any[]).length > 0) {
          return (summaryRows as any[]).reverse().map((r: any) => ({
            month: `${r.year}-${String(r.month).padStart(2, '0')}`,
            total: Number(r.total),
            count: Number(r.cnt),
          }));
        }
        // Fallback: compute from raw data
        const rows = await db.execute(sql`
          SELECT
            DATE_FORMAT(invoiceDate, '%Y-%m') AS month,
            COALESCE(SUM(totalAmount), 0) AS total,
            COUNT(*) AS cnt
          FROM sales_invoices
          WHERE type = 'invoice' AND status = 'posted'
            AND invoiceDate >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
          GROUP BY DATE_FORMAT(invoiceDate, '%Y-%m')
          ORDER BY month ASC
        `) as any[];
        return (rows as any[]).map((r: any) => ({
          month: r.month, total: Number(r.total), count: Number(r.cnt),
        }));
      }),

      getReport(CK.DASHBOARD_TOP_PRODUCTS, async () => {
        // Try product_profit_summary first
        const summaryRows = await db.execute(sql`
          SELECT product_name AS nameAr, total_qty_sold AS totalQty, total_revenue AS totalAmount
          FROM product_profit_summary
          ORDER BY total_revenue DESC
          LIMIT 5
        `) as any[];
        if ((summaryRows as any[]).length > 0) {
          return (summaryRows as any[]).map((r: any) => ({
            nameAr: r.nameAr, totalQty: Number(r.totalQty), totalAmount: Number(r.totalAmount),
          }));
        }
        // Fallback: live query
        const today = new Date();
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const rows = await db.execute(sql`
          SELECT p.nameAr, SUM(sil.quantity) AS totalQty, SUM(sil.lineTotal) AS totalAmount
          FROM sales_invoice_lines sil
          JOIN products p ON sil.productId = p.id
          JOIN sales_invoices si ON sil.invoiceId = si.id
          WHERE si.type = 'invoice' AND si.status = 'posted'
            AND si.invoiceDate >= ${startOfMonth}
          GROUP BY p.id, p.nameAr
          ORDER BY totalAmount DESC
          LIMIT 5
        `) as any[];
        return (rows as any[]).map((r: any) => ({
          nameAr: r.nameAr, totalQty: Number(r.totalQty), totalAmount: Number(r.totalAmount),
        }));
      }),
    ]);

    const totalMs = Date.now() - t0;

    return {
      ...kpis,
      monthlySales: chartResult.data,
      topProducts: topResult.data,
      _meta: {
        totalMs,
        kpiHit,
        chartHit: chartResult.hit,
        topHit: topResult.hit,
        source: kpis.fromSnapshot ? "snapshot_table" : "live_query",
      },
    };
  }),

  /** Force-refresh all summary tables (admin action) */
  refreshSummaries: protectedProcedure.mutation(async () => {
    const ms = await refreshAllSummaries();
    return { ok: true, ms };
  }),
});
