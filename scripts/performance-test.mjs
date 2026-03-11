/**
 * Enterprise Load Test — Phase 3: Performance Metrics
 * Measures: Dashboard, Sales Report, Profit by Item, Search, Invoice Posting
 * Provides: EXPLAIN ANALYZE outputs, Index usage, Slow query review
 */
import mysql from 'mysql2/promise';

const DB_URL = process.env.DATABASE_URL;

async function timeQuery(conn, label, sql, params = []) {
  const start = Date.now();
  const [rows] = await conn.execute(sql, params);
  const elapsed = Date.now() - start;
  const rowCount = Array.isArray(rows) ? rows.length : 1;
  return { label, elapsed, rowCount };
}

async function explainQuery(conn, label, sql, params = []) {
  const [rows] = await conn.execute('EXPLAIN ' + sql, params);
  return { label, explain: rows };
}

async function main() {
  console.log('=== Phase 3: Performance Metrics ===\n');
  
  const conn = await mysql.createConnection(DB_URL);
  const metrics = [];
  
  // ── 1. Dashboard Load ──────────────────────────────────────────────────────
  console.log('[1] Dashboard Load Queries...');
  
  const dashStart = Date.now();
  
  // KPI 1: Total sales this month
  const r1 = await timeQuery(conn, 'KPI: Monthly Sales Total',
    `SELECT SUM(totalAmount) as total, COUNT(*) as cnt 
     FROM sales_invoices 
     WHERE status IN ('posted','paid','partial') 
     AND invoiceDate >= DATE_FORMAT(NOW(),'%Y-%m-01')`
  );
  
  // KPI 2: Outstanding receivables
  const r2 = await timeQuery(conn, 'KPI: Outstanding Receivables',
    `SELECT SUM(remainingAmount) as total, COUNT(*) as cnt 
     FROM sales_invoices 
     WHERE status IN ('posted','partial') AND remainingAmount > 0`
  );
  
  // KPI 3: Low stock items
  const r3 = await timeQuery(conn, 'KPI: Low Stock Count',
    `SELECT COUNT(*) as cnt FROM inventory i 
     JOIN products p ON p.id = i.productId 
     WHERE i.quantity <= p.minStock AND p.isActive = 1`
  );
  
  // KPI 4: Top 10 selling products
  const r4 = await timeQuery(conn, 'KPI: Top 10 Products',
    `SELECT p.nameAr, SUM(sil.quantity) as totalQty, SUM(sil.lineTotal) as totalRevenue
     FROM sales_invoice_lines sil
     JOIN products p ON p.id = sil.productId
     JOIN sales_invoices si ON si.id = sil.invoiceId
     WHERE si.status IN ('posted','paid','partial')
     GROUP BY p.id, p.nameAr
     ORDER BY totalRevenue DESC
     LIMIT 10`
  );
  
  // KPI 5: Monthly sales chart (last 6 months)
  const r5 = await timeQuery(conn, 'KPI: Monthly Sales Chart (6 months)',
    `SELECT DATE_FORMAT(invoiceDate,'%Y-%m') as month, 
            SUM(totalAmount) as total, COUNT(*) as cnt
     FROM sales_invoices 
     WHERE status IN ('posted','paid','partial')
     AND invoiceDate >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
     GROUP BY month ORDER BY month`
  );
  
  const dashTotal = Date.now() - dashStart;
  metrics.push({ section: 'Dashboard', queries: [r1,r2,r3,r4,r5], totalMs: dashTotal });
  
  console.log(`  Total dashboard time: ${dashTotal}ms ${dashTotal < 2000 ? '✅' : '❌'} (target: <2000ms)`);
  [r1,r2,r3,r4,r5].forEach(r => console.log(`    ${r.label}: ${r.elapsed}ms (${r.rowCount} rows)`));
  
  // ── 2. Sales Report (Monthly) ──────────────────────────────────────────────
  console.log('\n[2] Sales Report (Monthly)...');
  const salesRepStart = Date.now();
  
  const sr1 = await timeQuery(conn, 'Monthly Sales Detail',
    `SELECT si.invoiceNumber, si.invoiceDate, c.nameAr as customer,
            si.subtotal, si.taxAmount, si.totalAmount, si.status
     FROM sales_invoices si
     LEFT JOIN customers c ON c.id = si.customerId
     WHERE si.invoiceDate >= DATE_FORMAT(NOW(),'%Y-%m-01')
     ORDER BY si.invoiceDate DESC`
  );
  
  const sr2 = await timeQuery(conn, 'Monthly Sales by Customer',
    `SELECT c.nameAr, COUNT(si.id) as invoices, SUM(si.totalAmount) as total
     FROM sales_invoices si
     JOIN customers c ON c.id = si.customerId
     WHERE si.status IN ('posted','paid','partial')
     AND si.invoiceDate >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     GROUP BY c.id, c.nameAr ORDER BY total DESC LIMIT 20`
  );
  
  const salesRepTotal = Date.now() - salesRepStart;
  metrics.push({ section: 'Sales Report', queries: [sr1,sr2], totalMs: salesRepTotal });
  console.log(`  Total sales report time: ${salesRepTotal}ms ${salesRepTotal < 1500 ? '✅' : '❌'} (target: <1500ms)`);
  [sr1,sr2].forEach(r => console.log(`    ${r.label}: ${r.elapsed}ms (${r.rowCount} rows)`));
  
  // ── 3. Profit by Item ──────────────────────────────────────────────────────
  console.log('\n[3] Profit by Item Report...');
  const profitStart = Date.now();
  
  const pr1 = await timeQuery(conn, 'Profit by Item (All Time)',
    `SELECT p.nameAr, p.code,
            SUM(sil.quantity) as totalQty,
            SUM(sil.lineTotal) as revenue,
            SUM(sil.costSnapshot * sil.quantity) as cost,
            SUM(sil.lineTotal - sil.costSnapshot * sil.quantity) as profit,
            ROUND(SUM(sil.lineTotal - sil.costSnapshot * sil.quantity) / NULLIF(SUM(sil.lineTotal),0) * 100, 2) as margin
     FROM sales_invoice_lines sil
     JOIN products p ON p.id = sil.productId
     JOIN sales_invoices si ON si.id = sil.invoiceId
     WHERE si.status IN ('posted','paid','partial')
     GROUP BY p.id, p.nameAr, p.code
     ORDER BY profit DESC
     LIMIT 50`
  );
  
  const profitTotal = Date.now() - profitStart;
  metrics.push({ section: 'Profit by Item', queries: [pr1], totalMs: profitTotal });
  console.log(`  Profit by item time: ${profitTotal}ms ${profitTotal < 1500 ? '✅' : '❌'} (target: <1500ms)`);
  console.log(`    ${pr1.label}: ${pr1.elapsed}ms (${pr1.rowCount} rows)`);
  
  // ── 4. Item Search Latency ──────────────────────────────────────────────────
  console.log('\n[4] Item Search Latency...');
  const searchTests = [];
  
  // Search by name (LIKE)
  const s1 = await timeQuery(conn, 'Search by name LIKE',
    `SELECT id, code, nameAr, retailPrice FROM products WHERE nameAr LIKE ? AND isActive=1 LIMIT 20`,
    ['%لابتوب%']
  );
  
  // Search by barcode (exact)
  const [[firstProd]] = await conn.execute('SELECT barcode FROM products WHERE barcode IS NOT NULL LIMIT 1');
  const s2 = await timeQuery(conn, 'Search by barcode (exact)',
    `SELECT id, code, nameAr, retailPrice FROM products WHERE barcode = ? LIMIT 1`,
    [firstProd?.barcode || '123456789']
  );
  
  // Search by code prefix
  const s3 = await timeQuery(conn, 'Search by code prefix',
    `SELECT id, code, nameAr, retailPrice FROM products WHERE code LIKE ? AND isActive=1 LIMIT 20`,
    ['PL-%']
  );
  
  // Full text search simulation
  const s4 = await timeQuery(conn, 'Search products (all active)',
    `SELECT id, code, nameAr, retailPrice, costPrice FROM products WHERE isActive=1 ORDER BY nameAr LIMIT 50`
  );
  
  searchTests.push(s1, s2, s3, s4);
  const maxSearch = Math.max(...searchTests.map(s => s.elapsed));
  metrics.push({ section: 'Item Search', queries: searchTests, totalMs: maxSearch });
  console.log(`  Max search latency: ${maxSearch}ms ${maxSearch < 300 ? '✅' : '❌'} (target: <300ms)`);
  searchTests.forEach(r => console.log(`    ${r.label}: ${r.elapsed}ms (${r.rowCount} rows)`));
  
  // ── 5. Invoice Posting Time ────────────────────────────────────────────────
  console.log('\n[5] Invoice Posting Simulation...');
  const postStart = Date.now();
  
  // Simulate what happens during posting (read + write)
  const [[invRow]] = await conn.execute(
    `SELECT id, totalAmount FROM sales_invoices WHERE status='posted' LIMIT 1`
  );
  
  // Read invoice lines (part of posting)
  const p1 = await timeQuery(conn, 'Read invoice lines for posting',
    `SELECT sil.*, p.costPrice FROM sales_invoice_lines sil 
     JOIN products p ON p.id = sil.productId 
     WHERE sil.invoiceId = ?`,
    [invRow?.id || 1]
  );
  
  // Read inventory for each product
  const p2 = await timeQuery(conn, 'Read inventory state',
    `SELECT i.productId, i.quantity, i.avgCost 
     FROM inventory i 
     WHERE i.warehouseId = 1 
     ORDER BY i.productId LIMIT 100`
  );
  
  // Trial balance query (post-posting check)
  const p3 = await timeQuery(conn, 'Trial balance check',
    `SELECT SUM(debit) as D, SUM(credit) as C FROM journal_entry_lines`
  );
  
  const postTotal = Date.now() - postStart;
  metrics.push({ section: 'Invoice Posting', queries: [p1,p2,p3], totalMs: postTotal });
  console.log(`  Posting simulation time: ${postTotal}ms ${postTotal < 1000 ? '✅' : '❌'} (target: <1000ms)`);
  [p1,p2,p3].forEach(r => console.log(`    ${r.label}: ${r.elapsed}ms (${r.rowCount} rows)`));
  
  // ── 6. EXPLAIN ANALYZE ────────────────────────────────────────────────────
  console.log('\n[6] EXPLAIN Analysis (Key Queries)...');
  
  const explainResults = [];
  
  // EXPLAIN: Sales invoice join
  const e1 = await explainQuery(conn, 'EXPLAIN: Sales invoices with customer',
    `SELECT si.id, si.invoiceNumber, c.nameAr FROM sales_invoices si LEFT JOIN customers c ON c.id = si.customerId WHERE si.status='posted' LIMIT 100`
  );
  explainResults.push(e1);
  
  // EXPLAIN: Profit by item
  const e2 = await explainQuery(conn, 'EXPLAIN: Profit by item',
    `SELECT p.nameAr, SUM(sil.lineTotal) as revenue FROM sales_invoice_lines sil JOIN products p ON p.id = sil.productId JOIN sales_invoices si ON si.id = sil.invoiceId WHERE si.status IN ('posted','paid') GROUP BY p.id LIMIT 50`
  );
  explainResults.push(e2);
  
  // EXPLAIN: Inventory movements
  const e3 = await explainQuery(conn, 'EXPLAIN: Inventory movements by product',
    `SELECT productId, SUM(quantity) as net FROM inventory_movements WHERE warehouseId=1 GROUP BY productId LIMIT 100`
  );
  explainResults.push(e3);
  
  // EXPLAIN: Journal entry lines trial balance
  const e4 = await explainQuery(conn, 'EXPLAIN: Trial balance',
    `SELECT accountId, SUM(debit) as D, SUM(credit) as C FROM journal_entry_lines GROUP BY accountId`
  );
  explainResults.push(e4);
  
  console.log('\n  EXPLAIN Results:');
  explainResults.forEach(e => {
    console.log(`\n  ${e.label}:`);
    e.explain.forEach(row => {
      const type = row.type || row.access_type || 'N/A';
      const key = row.key || row.index || 'NULL';
      const rows = row.rows || row.estimated_rows || '?';
      const extra = row.Extra || row.operator_info || '';
      console.log(`    table=${row.table||row.id} type=${type} key=${key} rows=${rows} extra=${extra.substring(0,50)}`);
    });
  });
  
  // ── 7. Index Usage Check ──────────────────────────────────────────────────
  console.log('\n[7] Index Usage Check...');
  const [indexes] = await conn.execute(`
    SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME IN ('sales_invoices','products','inventory','journal_entry_lines','payments','inventory_movements')
    ORDER BY TABLE_NAME, INDEX_NAME
  `);
  
  const indexByTable = {};
  indexes.forEach(idx => {
    if (!indexByTable[idx.TABLE_NAME]) indexByTable[idx.TABLE_NAME] = [];
    indexByTable[idx.TABLE_NAME].push(`${idx.INDEX_NAME}(${idx.COLUMN_NAME})`);
  });
  
  console.log('\n  Indexes per table:');
  Object.entries(indexByTable).forEach(([table, idxs]) => {
    console.log(`  ${table}: ${[...new Set(idxs)].join(', ')}`);
  });
  
  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n=== PERFORMANCE SUMMARY ===');
  console.log('Target thresholds:');
  console.log(`  Dashboard < 2000ms:     ${metrics[0].totalMs}ms  ${metrics[0].totalMs < 2000 ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Sales Report < 1500ms:  ${metrics[1].totalMs}ms  ${metrics[1].totalMs < 1500 ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Profit by Item < 1500ms:${metrics[2].totalMs}ms  ${metrics[2].totalMs < 1500 ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Search < 300ms:         ${metrics[3].totalMs}ms  ${metrics[3].totalMs < 300 ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Posting < 1000ms:       ${metrics[4].totalMs}ms  ${metrics[4].totalMs < 1000 ? '✅ PASS' : '❌ FAIL'}`);
  
  // Save raw metrics for report
  console.log('\nRAW_METRICS_JSON:' + JSON.stringify(metrics.map(m => ({ section: m.section, totalMs: m.totalMs, queries: m.queries.map(q => ({ label: q.label, elapsed: q.elapsed, rowCount: q.rowCount })) }))));
  
  await conn.end();
}

main().catch(e => { console.error('PERF ERROR:', e.message); process.exit(1); });
