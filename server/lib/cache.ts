/**
 * Enterprise In-Process Cache Layer
 * Uses node-cache as a Redis-equivalent for single-instance deployments.
 * For multi-instance: replace with ioredis client pointing to Redis Cluster.
 *
 * TTL Strategy:
 *  - dashboard KPIs:      60s  (refresh on posting)
 *  - master data:        300s  (customers, products, accounts)
 *  - report summaries:   120s  (sales/profit/inventory)
 *  - search results:      30s  (short-lived)
 *
 * Invalidation:
 *  - On invoice POST   → invalidate dashboard + monthly_sales + profit
 *  - On payment POST   → invalidate dashboard + aging
 *  - On stock change   → invalidate inventory + dashboard
 */

import NodeCache from "node-cache";

// ── Cache instances by tier ────────────────────────────────────────────────────
const kpiCache = new NodeCache({ stdTTL: 60, checkperiod: 30, useClones: false });
const masterCache = new NodeCache({ stdTTL: 300, checkperiod: 60, useClones: false });
const reportCache = new NodeCache({ stdTTL: 120, checkperiod: 60, useClones: false });
const searchCache = new NodeCache({ stdTTL: 30, checkperiod: 15, useClones: false });

// ── Cache key namespaces ───────────────────────────────────────────────────────
export const CK = {
  // Dashboard KPIs
  DASHBOARD_KPIS: "dashboard:kpis",
  DASHBOARD_MONTHLY_CHART: "dashboard:monthly_chart",
  DASHBOARD_TOP_PRODUCTS: "dashboard:top_products",

  // Reports
  MONTHLY_SALES: (year: number, month: number) => `report:monthly_sales:${year}:${month}`,
  PROFIT_BY_ITEM: (limit: number) => `report:profit_by_item:${limit}`,
  INVENTORY_SUMMARY: "report:inventory_summary",
  AGING_REPORT: "report:aging",
  TRIAL_BALANCE: "report:trial_balance",

  // Master data
  CUSTOMERS_LIST: "master:customers",
  PRODUCTS_LIST: "master:products",
  ACCOUNTS_TREE: "master:accounts_tree",
  WAREHOUSES: "master:warehouses",

  // Search
  PRODUCT_SEARCH: (q: string) => `search:product:${q.toLowerCase().trim()}`,
};

// ── Generic get-or-set helper ─────────────────────────────────────────────────
async function getOrSet<T>(
  cache: NodeCache,
  key: string,
  fetcher: () => Promise<T>,
  ttl?: number
): Promise<{ data: T; hit: boolean; latencyMs: number }> {
  const t0 = Date.now();
  const cached = cache.get<T>(key);
  if (cached !== undefined) {
    return { data: cached, hit: true, latencyMs: Date.now() - t0 };
  }
  const data = await fetcher();
  if (ttl !== undefined) {
    cache.set(key, data, ttl);
  } else {
    cache.set(key, data);
  }
  return { data, hit: false, latencyMs: Date.now() - t0 };
}

// ── Public API ────────────────────────────────────────────────────────────────

/** KPI cache (60s TTL) */
export async function getKpi<T>(key: string, fetcher: () => Promise<T>) {
  return getOrSet(kpiCache, key, fetcher);
}

/** Master data cache (300s TTL) */
export async function getMaster<T>(key: string, fetcher: () => Promise<T>) {
  return getOrSet(masterCache, key, fetcher);
}

/** Report cache (120s TTL) */
export async function getReport<T>(key: string, fetcher: () => Promise<T>) {
  return getOrSet(reportCache, key, fetcher);
}

/** Search cache (30s TTL) */
export async function getSearch<T>(key: string, fetcher: () => Promise<T>) {
  return getOrSet(searchCache, key, fetcher);
}

// ── Invalidation groups ───────────────────────────────────────────────────────

/** Call after posting a sales invoice */
export function invalidateOnSalesPost() {
  kpiCache.del(CK.DASHBOARD_KPIS);
  kpiCache.del(CK.DASHBOARD_MONTHLY_CHART);
  kpiCache.del(CK.DASHBOARD_TOP_PRODUCTS);
  reportCache.flushAll(); // invalidate all reports
}

/** Call after posting a purchase invoice */
export function invalidateOnPurchasePost() {
  kpiCache.del(CK.DASHBOARD_KPIS);
  reportCache.del(CK.INVENTORY_SUMMARY);
  reportCache.flushAll();
}

/** Call after recording a payment */
export function invalidateOnPayment() {
  kpiCache.del(CK.DASHBOARD_KPIS);
  reportCache.del(CK.AGING_REPORT);
  reportCache.del(CK.TRIAL_BALANCE);
}

/** Call after stock adjustment / disposal */
export function invalidateOnStockChange() {
  kpiCache.del(CK.DASHBOARD_KPIS);
  reportCache.del(CK.INVENTORY_SUMMARY);
}

/** Flush everything (e.g., after bulk import) */
export function flushAll() {
  kpiCache.flushAll();
  masterCache.flushAll();
  reportCache.flushAll();
  searchCache.flushAll();
}

// ── Stats (for monitoring endpoint) ──────────────────────────────────────────
export function getCacheStats() {
  return {
    kpi: kpiCache.getStats(),
    master: masterCache.getStats(),
    report: reportCache.getStats(),
    search: searchCache.getStats(),
  };
}
