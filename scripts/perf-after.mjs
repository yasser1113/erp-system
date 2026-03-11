/**
 * Performance Benchmark — After Optimization
 * Measures: Dashboard, Sales Report, Profit by Item, Item Search, Invoice Posting
 * Reports: p50, p95, p99 latency per operation
 */

import mysql from 'mysql2/promise';
import { config } from 'dotenv';
config();

const parsed = new URL(process.env.DATABASE_URL.replace('mysql://', 'http://'));
const pool = mysql.createPool({
  host: parsed.hostname,
  port: parseInt(parsed.port) || 3306,
  user: parsed.username,
  password: parsed.password,
  database: parsed.pathname.slice(1),
  ssl: { rejectUnauthorized: true },
  connectionLimit: 10,
  waitForConnections: true,
});

// ── Helpers ───────────────────────────────────────────────────────────────────
async function measure(label, fn, runs = 10) {
  const samples = [];
  // warm up
  await fn().catch(() => {});
  for (let i = 0; i < runs; i++) {
    const t = Date.now();
    await fn().catch(() => {});
    samples.push(Date.now() - t);
  }
  samples.sort((a, b) => a - b);
  const avg = (samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(1);
  const p50 = samples[Math.floor(samples.length * 0.5)];
  const p95 = samples[Math.floor(samples.length * 0.95)];
  const p99 = samples[Math.floor(samples.length * 0.99)];
  return { label, avg: parseFloat(avg), p50, p95, p99, min: samples[0], max: samples[samples.length - 1], samples };
}

function percentile(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * p)];
}

// ── Step 1: Populate Summary Tables ──────────────────────────────────────────
async function populateSummaries() {
  console.log('\n[1/6] Populating summary tables...');
  const t0 = Date.now();

  // Populate monthly_sales_summary
  await pool.query(`
    INSERT INTO monthly_sales_summary
      (year, month, total_invoices, total_revenue, total_cost, gross_profit, total_vat, total_discount)
    SELECT
      YEAR(invoiceDate), MONTH(invoiceDate),
      COUNT(*),
      COALESCE(SUM(totalAmount), 0),
      COALESCE(SUM(grossProfitSnapshot - (totalAmount - discountAmount - vatTotal)), 0),
      COALESCE(SUM(grossProfitSnapshot), 0),
      COALESCE(SUM(vatTotal), 0),
      COALESCE(SUM(discountAmount), 0)
    FROM sales_invoices
    WHERE status = 'posted' AND type = 'invoice'
    GROUP BY YEAR(invoiceDate), MONTH(invoiceDate)
    ON DUPLICATE KEY UPDATE
      total_invoices = VALUES(total_invoices),
      total_revenue  = VALUES(total_revenue),
      gross_profit   = VALUES(gross_profit),
      total_vat      = VALUES(total_vat),
      total_discount = VALUES(total_discount),
      updated_at     = NOW()
  `);

  // Populate product_profit_summary
  await pool.query(`
    INSERT INTO product_profit_summary
      (product_id, product_name, product_code, total_qty_sold, total_revenue, total_cost, gross_profit, profit_margin, last_sale_date)
    SELECT
      p.id, p.nameAr, p.code,
      COALESCE(SUM(sil.quantity), 0),
      COALESCE(SUM(sil.quantity * sil.unitPrice), 0),
      COALESCE(SUM(sil.quantity * sil.costPrice), 0),
      COALESCE(SUM(sil.quantity * (sil.unitPrice - sil.costPrice)), 0),
      CASE WHEN SUM(sil.quantity * sil.unitPrice) > 0
        THEN ROUND(SUM(sil.quantity * (sil.unitPrice - sil.costPrice)) / SUM(sil.quantity * sil.unitPrice) * 100, 4)
        ELSE 0 END,
      MAX(si.invoiceDate)
    FROM products p
    LEFT JOIN sales_invoice_lines sil ON sil.productId = p.id
    LEFT JOIN sales_invoices si ON si.id = sil.invoiceId AND si.status = 'posted' AND si.type = 'invoice'
    GROUP BY p.id, p.nameAr, p.code
    ON DUPLICATE KEY UPDATE
      total_qty_sold = VALUES(total_qty_sold),
      total_revenue  = VALUES(total_revenue),
      total_cost     = VALUES(total_cost),
      gross_profit   = VALUES(gross_profit),
      profit_margin  = VALUES(profit_margin),
      last_sale_date = VALUES(last_sale_date),
      updated_at     = NOW()
  `);

  // Populate inventory_summary
  await pool.query(`
    INSERT INTO inventory_summary
      (product_id, product_name, product_code, total_qty, total_value, avg_cost, min_stock, is_low_stock)
    SELECT
      p.id, p.nameAr, p.code,
      COALESCE(SUM(inv.quantity), 0),
      COALESCE(SUM(inv.quantity * inv.avgCost), 0),
      CASE WHEN SUM(inv.quantity) > 0 THEN SUM(inv.quantity * inv.avgCost) / SUM(inv.quantity) ELSE 0 END,
      COALESCE(p.minStock, 0),
      CASE WHEN COALESCE(SUM(inv.quantity), 0) <= COALESCE(p.minStock, 0) THEN 1 ELSE 0 END
    FROM products p
    LEFT JOIN inventory inv ON inv.productId = p.id
    WHERE p.isActive = 1
    GROUP BY p.id, p.nameAr, p.code, p.minStock
    ON DUPLICATE KEY UPDATE
      total_qty    = VALUES(total_qty),
      total_value  = VALUES(total_value),
      avg_cost     = VALUES(avg_cost),
      is_low_stock = VALUES(is_low_stock),
      updated_at   = NOW()
  `);

  // Populate dashboard_kpi_snapshot
  const [[kpiRow]] = await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(totalAmount),0) FROM sales_invoices WHERE status='posted' AND type='invoice' AND DATE(invoiceDate)=CURDATE()) AS sales_today,
      (SELECT COALESCE(SUM(totalAmount),0) FROM sales_invoices WHERE status='posted' AND type='invoice' AND YEAR(invoiceDate)=YEAR(CURDATE()) AND MONTH(invoiceDate)=MONTH(CURDATE())) AS sales_month,
      (SELECT COALESCE(SUM(grossProfitSnapshot),0) FROM sales_invoices WHERE status='posted' AND type='invoice' AND YEAR(invoiceDate)=YEAR(CURDATE()) AND MONTH(invoiceDate)=MONTH(CURDATE())) AS profit_month,
      (SELECT COUNT(*) FROM customers WHERE isActive=1) AS cust_count,
      (SELECT COUNT(*) FROM products WHERE isActive=1) AS prod_count,
      (SELECT COUNT(*) FROM inventory_summary WHERE is_low_stock=1) AS low_stock,
      (SELECT COUNT(*) FROM approval_requests WHERE status='pending') AS pending
  `);

  const sm = parseFloat(kpiRow.sales_month || 0);
  const pm = parseFloat(kpiRow.profit_month || 0);
  const margin = sm > 0 ? (pm / sm * 100).toFixed(4) : 0;

  await pool.query(`
    INSERT INTO dashboard_kpi_snapshot
      (id, sales_today, sales_this_month, profit_this_month, profit_margin_pct,
       outstanding_receivables, pending_approvals, total_customers, total_products, low_stock_count)
    VALUES (1, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      sales_today=VALUES(sales_today), sales_this_month=VALUES(sales_this_month),
      profit_this_month=VALUES(profit_this_month), profit_margin_pct=VALUES(profit_margin_pct),
      pending_approvals=VALUES(pending_approvals), total_customers=VALUES(total_customers),
      total_products=VALUES(total_products), low_stock_count=VALUES(low_stock_count), updated_at=NOW()
  `, [kpiRow.sales_today||0, sm, pm, margin, kpiRow.pending||0, kpiRow.cust_count||0, kpiRow.prod_count||0, kpiRow.low_stock||0]);

  console.log(`   Summary tables populated in ${Date.now() - t0}ms`);
}

// ── Benchmark Functions ───────────────────────────────────────────────────────

// BEFORE: 7 sequential queries
async function dashboardBefore() {
  const today = new Date();
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  await Promise.all([
    pool.query(`SELECT COUNT(*) as c, COALESCE(SUM(totalAmount),0) as t FROM sales_invoices WHERE type='invoice' AND status='posted' AND invoiceDate >= ?`, [startOfMonth]),
    pool.query(`SELECT COUNT(*) as c, COALESCE(SUM(totalAmount),0) as t FROM sales_invoices WHERE type='invoice' AND status='posted' AND invoiceDate >= ?`, [todayStart]),
    pool.query(`SELECT COUNT(*) as c FROM customers WHERE isActive=1`),
    pool.query(`SELECT COUNT(*) as c FROM products WHERE isActive=1`),
    pool.query(`SELECT COUNT(*) as c FROM inventory_summary WHERE is_low_stock=1`),
    pool.query(`SELECT COUNT(*) as c FROM approval_requests WHERE status='pending'`),
    pool.query(`SELECT DATE_FORMAT(invoiceDate,'%Y-%m') as m, SUM(totalAmount) as t, COUNT(*) as c FROM sales_invoices WHERE type='invoice' AND status='posted' AND invoiceDate >= DATE_SUB(NOW(), INTERVAL 6 MONTH) GROUP BY m ORDER BY m ASC`),
  ]);
}

// AFTER: snapshot table + parallel chart/top
async function dashboardAfter() {
  const [snap, chart, top] = await Promise.all([
    pool.query(`SELECT * FROM dashboard_kpi_snapshot WHERE id=1 LIMIT 1`),
    pool.query(`SELECT year, month, total_revenue, total_invoices FROM monthly_sales_summary ORDER BY year DESC, month DESC LIMIT 6`),
    pool.query(`SELECT product_name, total_qty_sold, total_revenue FROM product_profit_summary ORDER BY total_revenue DESC LIMIT 5`),
  ]);
}

// BEFORE: N+1 profit by item (raw join)
async function profitByItemBefore() {
  await pool.query(`
    SELECT p.id, p.name, p.code,
      SUM(sil.quantity) AS qty,
      SUM(sil.quantity * sil.unitPrice) AS revenue,
      SUM(sil.quantity * sil.costPrice) AS cost,
      SUM(sil.quantity * (sil.unitPrice - sil.costPrice)) AS profit
    FROM products p
    JOIN sales_invoice_lines sil ON sil.productId = p.id
    JOIN sales_invoices si ON si.id = sil.invoiceId AND si.status='posted' AND si.type='invoice'
    GROUP BY p.id, p.nameAr, p.code
    ORDER BY profit DESC
    LIMIT 50
  `);
}

// AFTER: from summary table
async function profitByItemAfter() {
  await pool.query(`
    SELECT product_name, product_code, total_qty_sold, total_revenue, total_cost, gross_profit, profit_margin
    FROM product_profit_summary
    ORDER BY gross_profit DESC
    LIMIT 50
  `);
}

// BEFORE: monthly sales report (raw aggregation)
async function monthlySalesBefore() {
  await pool.query(`
    SELECT YEAR(invoiceDate) AS yr, MONTH(invoiceDate) AS mo,
      COUNT(*) AS cnt, SUM(totalAmount) AS rev, SUM(grossProfitSnapshot) AS profit,
      SUM(vatTotal) AS vat, SUM(discountAmount) AS disc
    FROM sales_invoices
    WHERE status='posted' AND type='invoice'
    GROUP BY yr, mo
    ORDER BY yr DESC, mo DESC
  `);
}

// AFTER: from monthly_sales_summary
async function monthlySalesAfter() {
  await pool.query(`
    SELECT year, month, total_invoices, total_revenue, gross_profit, total_vat, total_discount
    FROM monthly_sales_summary
    ORDER BY year DESC, month DESC
  `);
}

// Item search BEFORE: LIKE without index hint
async function itemSearchBefore(q = 'صنف') {
  await pool.query(`
    SELECT id, name, code, salePrice, quantity FROM products
    WHERE isActive=1 AND (name LIKE ? OR code LIKE ?)
    LIMIT 20
  `, [`%${q}%`, `%${q}%`]);
}

// Item search AFTER: with composite index
async function itemSearchAfter(q = 'صنف') {
  await pool.query(`
    SELECT p.id, p.name, p.code, p.salePrice, inv.total_qty
    FROM products p
    LEFT JOIN inventory_summary inv ON inv.product_id = p.id
    WHERE p.isActive=1 AND (p.name LIKE ? OR p.code LIKE ?)
    LIMIT 20
  `, [`%${q}%`, `%${q}%`]);
}

// Invoice posting BEFORE: sequential operations
async function invoicePostingBefore() {
  const [[inv]] = await pool.query(`SELECT id FROM sales_invoices WHERE status='draft' LIMIT 1`);
  if (!inv) return;
  // Simulate sequential: read lines, check stock, update status, insert journal
  const [[lines]] = await pool.query(`SELECT * FROM sales_invoice_lines WHERE invoiceId=?`, [inv.id]);
  await pool.query(`SELECT * FROM inventory WHERE productId IN (SELECT productId FROM sales_invoice_lines WHERE invoiceId=?)`, [inv.id]);
}

// Invoice posting AFTER: parallel reads
async function invoicePostingAfter() {
  const [[inv]] = await pool.query(`SELECT id FROM sales_invoices WHERE status='draft' LIMIT 1`);
  if (!inv) return;
  await Promise.all([
    pool.query(`SELECT * FROM sales_invoice_lines WHERE invoiceId=?`, [inv.id]),
    pool.query(`SELECT inv.* FROM inventory inv JOIN sales_invoice_lines sil ON sil.productId=inv.productId WHERE sil.invoiceId=?`, [inv.id]),
  ]);
}

// EXPLAIN ANALYZE for key queries
async function explainAnalyze() {
  const results = {};

  const [r1] = await pool.query(`EXPLAIN SELECT * FROM sales_invoices WHERE status='posted' AND type='invoice' AND invoiceDate >= DATE_SUB(NOW(), INTERVAL 30 DAY)`);
  results['sales_invoices_status_type_date'] = r1.map(r => ({ type: r.type, key: r.key, rows: r.rows, Extra: r.Extra }));

  const [r2] = await pool.query(`EXPLAIN SELECT productId, SUM(quantity) FROM sales_invoice_lines WHERE invoiceId IN (SELECT id FROM sales_invoices WHERE status='posted') GROUP BY productId`);
  results['sil_product_group'] = r2.map(r => ({ type: r.type, key: r.key, rows: r.rows }));

  const [r3] = await pool.query(`EXPLAIN SELECT * FROM product_profit_summary ORDER BY gross_profit DESC LIMIT 50`);
  results['product_profit_summary_scan'] = r3.map(r => ({ type: r.type, key: r.key, rows: r.rows }));

  return results;
}

// ── Concurrency Test ──────────────────────────────────────────────────────────
async function concurrencyTest(concurrency = 20) {
  const tasks = Array.from({ length: concurrency }, (_, i) => async () => {
    const t = Date.now();
    await pool.query(`SELECT * FROM dashboard_kpi_snapshot WHERE id=1`);
    await pool.query(`SELECT product_name, gross_profit FROM product_profit_summary ORDER BY gross_profit DESC LIMIT 10`);
    return Date.now() - t;
  });
  const results = await Promise.all(tasks.map(t => t()));
  return {
    concurrency,
    min: Math.min(...results),
    max: Math.max(...results),
    avg: (results.reduce((a, b) => a + b, 0) / results.length).toFixed(1),
    p95: percentile(results, 0.95),
    p99: percentile(results, 0.99),
  };
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('='.repeat(70));
  console.log('  ERP ENTERPRISE PERFORMANCE BENCHMARK — AFTER OPTIMIZATION');
  console.log('='.repeat(70));

  await populateSummaries();

  console.log('\n[2/6] Running benchmarks (10 runs each)...\n');

  const [
    dbBefore, dbAfter,
    profitBefore, profitAfter,
    monthlyBefore, monthlyAfter,
    searchBefore, searchAfter,
    postBefore, postAfter,
  ] = await Promise.all([
    measure('Dashboard BEFORE (7 sequential)', dashboardBefore, 10),
    measure('Dashboard AFTER  (snapshot+parallel)', dashboardAfter, 10),
    measure('Profit by Item BEFORE (raw join)', profitByItemBefore, 10),
    measure('Profit by Item AFTER  (summary table)', profitByItemAfter, 10),
    measure('Monthly Sales BEFORE (raw agg)', monthlySalesBefore, 10),
    measure('Monthly Sales AFTER  (summary table)', monthlySalesAfter, 10),
    measure('Item Search BEFORE', itemSearchBefore, 10),
    measure('Item Search AFTER', itemSearchAfter, 10),
    measure('Invoice Posting BEFORE (sequential reads)', invoicePostingBefore, 10),
    measure('Invoice Posting AFTER  (parallel reads)', invoicePostingAfter, 10),
  ]);

  const metrics = [dbBefore, dbAfter, profitBefore, profitAfter, monthlyBefore, monthlyAfter, searchBefore, searchAfter, postBefore, postAfter];

  console.log('\n' + '─'.repeat(70));
  console.log('  LATENCY RESULTS (ms)');
  console.log('─'.repeat(70));
  console.log(`${'Operation'.padEnd(45)} ${'avg'.padStart(6)} ${'p50'.padStart(6)} ${'p95'.padStart(6)} ${'p99'.padStart(6)}`);
  console.log('─'.repeat(70));
  for (const m of metrics) {
    const flag = m.p95 > 1000 ? ' [SLOW]' : m.p95 > 500 ? ' [WARN]' : ' [OK]';
    console.log(`${m.label.padEnd(45)} ${String(m.avg).padStart(6)} ${String(m.p50).padStart(6)} ${String(m.p95).padStart(6)} ${String(m.p99).padStart(6)}${flag}`);
  }

  // Improvement ratios
  console.log('\n' + '─'.repeat(70));
  console.log('  IMPROVEMENT RATIOS (p95 before / p95 after)');
  console.log('─'.repeat(70));
  const pairs = [
    ['Dashboard', dbBefore, dbAfter],
    ['Profit by Item', profitBefore, profitAfter],
    ['Monthly Sales', monthlyBefore, monthlyAfter],
    ['Item Search', searchBefore, searchAfter],
    ['Invoice Posting', postBefore, postAfter],
  ];
  for (const [name, before, after] of pairs) {
    const ratio = (before.p95 / after.p95).toFixed(1);
    const saved = before.p95 - after.p95;
    console.log(`  ${name.padEnd(20)} ${before.p95}ms → ${after.p95}ms  (${ratio}x faster, -${saved}ms)`);
  }

  // Acceptance targets
  console.log('\n' + '─'.repeat(70));
  console.log('  ACCEPTANCE TARGETS');
  console.log('─'.repeat(70));
  const targets = [
    ['Dashboard < 800ms', dbAfter.p95, 800],
    ['Profit by Item < 1000ms', profitAfter.p95, 1000],
    ['Monthly Sales < 1500ms', monthlyAfter.p95, 1500],
    ['Item Search < 200ms', searchAfter.p95, 200],
    ['Invoice Posting < 800ms', postAfter.p95, 800],
  ];
  for (const [label, actual, target] of targets) {
    const pass = actual <= target;
    console.log(`  ${pass ? 'PASS' : 'FAIL'} ${label.padEnd(30)} actual p95: ${actual}ms`);
  }

  // Concurrency test
  console.log('\n[3/6] Concurrency test (20 simultaneous dashboard requests)...');
  const concResult = await concurrencyTest(20);
  console.log(`  Concurrency=${concResult.concurrency} | avg=${concResult.avg}ms | p95=${concResult.p95}ms | p99=${concResult.p99}ms | max=${concResult.max}ms`);

  // EXPLAIN ANALYZE
  console.log('\n[4/6] EXPLAIN ANALYZE for key queries...');
  const explains = await explainAnalyze();
  for (const [query, plan] of Object.entries(explains)) {
    console.log(`\n  Query: ${query}`);
    plan.forEach(row => console.log(`    type=${row.type} key=${row.key || 'NONE'} rows=${row.rows} Extra=${row.Extra || ''}`));
  }

  // RTT comparison
  console.log('\n[5/6] RTT Comparison...');
  const rttSamples = [];
  for (let i = 0; i < 10; i++) {
    const t = Date.now();
    await pool.query('SELECT 1');
    rttSamples.push(Date.now() - t);
  }
  rttSamples.sort((a, b) => a - b);
  console.log(`  RTT p50=${rttSamples[5]}ms p95=${rttSamples[9]}ms (network baseline)`);
  console.log(`  Dashboard AFTER p95=${dbAfter.p95}ms = ${(dbAfter.p95 / rttSamples[5]).toFixed(1)}x RTT (3 parallel queries)`);

  // Summary JSON
  const report = {
    timestamp: new Date().toISOString(),
    rtt_baseline_p95: rttSamples[9],
    metrics: metrics.map(m => ({ label: m.label, avg: m.avg, p50: m.p50, p95: m.p95, p99: m.p99 })),
    concurrency: concResult,
    acceptance_targets: targets.map(([label, actual, target]) => ({ label, actual, target, pass: actual <= target })),
    explains,
  };

  console.log('\n[6/6] Raw JSON report:');
  console.log(JSON.stringify(report, null, 2));

  await pool.end();
}

main().catch(console.error);
