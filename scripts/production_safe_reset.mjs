/**
 * PRODUCTION-SAFE DATABASE RESET
 * ================================
 * Deletes ALL transactional data only.
 * Preserves: schema, indexes, master data, chart of accounts,
 *            VAT config, system settings, products, customers, suppliers.
 *
 * Run: node scripts/production_safe_reset.mjs
 */

import mysql from 'mysql2/promise';

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) { console.error('DATABASE_URL not set'); process.exit(1); }

// ── Ordered list of transactional tables to DELETE (leaf → root) ──────────
// Order matters: child tables before parent tables to avoid FK violations.
const TRANSACTIONAL_TABLES = [
  // Summary / Fact tables (no FK dependencies)
  'profit_line_facts',
  'profit_by_item_summary',
  'profit_by_customer_summary',
  'profit_by_period_summary',
  'profit_by_salesrep_summary',
  'profit_by_costcenter_summary',
  'monthly_sales_summary',
  'sales_summary_daily',
  'department_summary',
  'product_profit_summary',
  'inventory_summary',
  'dashboard_kpi_snapshot',
  'customer_aging_summary',

  // ZATCA / Notifications
  'zatca_queue',
  'notifications',

  // Audit
  'audit_logs',

  // Approval requests
  'approval_requests',

  // Opening balances (transactional)
  'opening_balance_entries',

  // Expenses
  'expenses',

  // Commission records
  'commission_records',

  // POS
  'pos_cash_movements',
  'pos_shifts',

  // Stock counts
  'stock_count_lines',
  'stock_count_sessions',

  // Inventory adjustments
  'inventory_adjustment_lines',
  'inventory_adjustments',

  // Warehouse transfers
  'warehouse_transfer_lines',
  'warehouse_transfers',

  // Disposal notes
  'disposal_note_lines',
  'disposal_notes',

  // Credit notes
  'credit_note_lines',
  'credit_notes',

  // Payment allocations (before payments)
  'payment_allocations',

  // Payments
  'payments',

  // Journal entry lines (before journal entries)
  'journal_entry_lines',
  'journal_entries',

  // Purchase lines (before purchase invoices)
  'purchase_expense_lines',
  'purchase_invoice_lines',
  'purchase_invoices',

  // Sales lines (before sales invoices)
  'sales_invoice_lines',
  'sales_invoices',

  // Inventory movements (after sales/purchases cleared)
  'inventory_movements',
];

// ── Tables where we UPDATE (not DELETE) ──────────────────────────────────
// inventory: reset quantity=0, avgCost=0
// customers: reset balances
// suppliers: reset balances
// accounts: reset balance columns if they exist

async function run() {
  const conn = await mysql.createConnection(DB_URL);
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║  PRODUCTION-SAFE DATABASE RESET                      ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  // ── STEP 1: Snapshot counts BEFORE ────────────────────────────────────
  console.log('=== BEFORE RESET — Record Counts ===');
  const beforeCounts = {};
  for (const t of TRANSACTIONAL_TABLES) {
    const [[{ cnt }]] = await conn.execute(`SELECT COUNT(*) as cnt FROM \`${t}\``);
    beforeCounts[t] = Number(cnt);
    if (Number(cnt) > 0) console.log(`  ${String(cnt).padStart(6)}  ${t}`);
  }

  // ── STEP 2: Disable FK checks temporarily ─────────────────────────────
  console.log('\n=== STEP 1: Disabling FK checks ===');
  await conn.execute('SET FOREIGN_KEY_CHECKS = 0');
  console.log('  [OK] FK checks disabled');

  // ── STEP 3: DELETE transactional tables ───────────────────────────────
  console.log('\n=== STEP 2: Deleting Transactional Data ===');
  for (const t of TRANSACTIONAL_TABLES) {
    try {
      const [result] = await conn.execute(`DELETE FROM \`${t}\``);
      const affected = result.affectedRows ?? 0;
      console.log(`  [✅] DELETE ${t}: ${affected} rows removed`);
    } catch (err) {
      console.log(`  [⚠️] DELETE ${t}: ${err.message}`);
    }
  }

  // ── STEP 4: Re-enable FK checks ───────────────────────────────────────
  await conn.execute('SET FOREIGN_KEY_CHECKS = 1');
  console.log('\n  [OK] FK checks re-enabled');

  // ── STEP 5: Reset inventory quantities and avgCost ────────────────────
  console.log('\n=== STEP 3: Resetting Inventory Quantities & avgCost ===');
  const [invResult] = await conn.execute(
    'UPDATE inventory SET quantity = 0, avgCost = 0, updatedAt = NOW()'
  );
  console.log(`  [✅] inventory: ${invResult.affectedRows} rows reset (quantity=0, avgCost=0)`);

  // Also reset products.stockQuantity if it exists
  try {
    const [cols] = await conn.execute("SHOW COLUMNS FROM products LIKE 'stockQuantity'");
    if (cols.length > 0) {
      const [r] = await conn.execute('UPDATE products SET stockQuantity = 0');
      console.log(`  [✅] products.stockQuantity: ${r.affectedRows} rows reset to 0`);
    }
  } catch (_) {}

  // ── STEP 6: Reset customer balances ───────────────────────────────────
  console.log('\n=== STEP 4: Resetting AR/AP Balances ===');
  try {
    const [custCols] = await conn.execute("SHOW COLUMNS FROM customers");
    const custColNames = custCols.map(c => c.Field);
    const custUpdates = [];
    if (custColNames.includes('balance')) custUpdates.push('balance = 0');
    if (custColNames.includes('creditBalance')) custUpdates.push('creditBalance = 0');
    if (custColNames.includes('totalSales')) custUpdates.push('totalSales = 0');
    if (custColNames.includes('totalPaid')) custUpdates.push('totalPaid = 0');
    if (custUpdates.length > 0) {
      const [r] = await conn.execute(`UPDATE customers SET ${custUpdates.join(', ')}`);
      console.log(`  [✅] customers: ${r.affectedRows} rows reset (${custUpdates.join(', ')})`);
    } else {
      console.log('  [ℹ️] customers: no balance columns found (balances computed dynamically)');
    }
  } catch (err) {
    console.log(`  [⚠️] customers reset: ${err.message}`);
  }

  try {
    const [suppCols] = await conn.execute("SHOW COLUMNS FROM suppliers");
    const suppColNames = suppCols.map(c => c.Field);
    const suppUpdates = [];
    if (suppColNames.includes('balance')) suppUpdates.push('balance = 0');
    if (suppColNames.includes('creditBalance')) suppUpdates.push('creditBalance = 0');
    if (suppColNames.includes('totalPurchases')) suppUpdates.push('totalPurchases = 0');
    if (suppColNames.includes('totalPaid')) suppUpdates.push('totalPaid = 0');
    if (suppUpdates.length > 0) {
      const [r] = await conn.execute(`UPDATE suppliers SET ${suppUpdates.join(', ')}`);
      console.log(`  [✅] suppliers: ${r.affectedRows} rows reset (${suppUpdates.join(', ')})`);
    } else {
      console.log('  [ℹ️] suppliers: no balance columns found (balances computed dynamically)');
    }
  } catch (err) {
    console.log(`  [⚠️] suppliers reset: ${err.message}`);
  }

  // ── STEP 7: Reset GL account balances if stored ───────────────────────
  console.log('\n=== STEP 5: Resetting GL Account Balances ===');
  try {
    const [accCols] = await conn.execute("SHOW COLUMNS FROM accounts");
    const accColNames = accCols.map(c => c.Field);
    const accUpdates = [];
    if (accColNames.includes('balance')) accUpdates.push('balance = 0');
    if (accColNames.includes('debitBalance')) accUpdates.push('debitBalance = 0');
    if (accColNames.includes('creditBalance')) accUpdates.push('creditBalance = 0');
    if (accUpdates.length > 0) {
      const [r] = await conn.execute(`UPDATE accounts SET ${accUpdates.join(', ')}`);
      console.log(`  [✅] accounts: ${r.affectedRows} rows reset (${accUpdates.join(', ')})`);
    } else {
      console.log('  [ℹ️] accounts: no stored balance columns (GL balances computed from journal_entry_lines — already empty)');
    }
  } catch (err) {
    console.log(`  [⚠️] accounts reset: ${err.message}`);
  }

  // ── STEP 8: Reset VAT periods ─────────────────────────────────────────
  console.log('\n=== STEP 6: Resetting VAT Period Totals ===');
  try {
    const [vatCols] = await conn.execute("SHOW COLUMNS FROM vat_periods");
    const vatColNames = vatCols.map(c => c.Field);
    const vatUpdates = [];
    if (vatColNames.includes('vatOutput')) vatUpdates.push('vatOutput = 0');
    if (vatColNames.includes('vatInput')) vatUpdates.push('vatInput = 0');
    if (vatColNames.includes('netVat')) vatUpdates.push('netVat = 0');
    if (vatColNames.includes('salesAmount')) vatUpdates.push('salesAmount = 0');
    if (vatColNames.includes('purchasesAmount')) vatUpdates.push('purchasesAmount = 0');
    if (vatColNames.includes('status')) vatUpdates.push("status = 'open'");
    if (vatUpdates.length > 0) {
      const [r] = await conn.execute(`UPDATE vat_periods SET ${vatUpdates.join(', ')}`);
      console.log(`  [✅] vat_periods: ${r.affectedRows} rows reset`);
    } else {
      console.log('  [ℹ️] vat_periods: no amount columns (VAT computed from journal_entry_lines — already empty)');
    }
  } catch (err) {
    console.log(`  [⚠️] vat_periods reset: ${err.message}`);
  }

  // ── STEP 9: Reset accounting periods ─────────────────────────────────
  console.log('\n=== STEP 7: Resetting Accounting Period Status ===');
  try {
    const [apCols] = await conn.execute("SHOW COLUMNS FROM accounting_periods");
    const apColNames = apCols.map(c => c.Field);
    if (apColNames.includes('isClosed') || apColNames.includes('status')) {
      const updates = [];
      if (apColNames.includes('isClosed')) updates.push('isClosed = 0');
      if (apColNames.includes('status')) updates.push("status = 'open'");
      if (apColNames.includes('closedAt')) updates.push('closedAt = NULL');
      if (apColNames.includes('closedBy')) updates.push('closedBy = NULL');
      const [r] = await conn.execute(`UPDATE accounting_periods SET ${updates.join(', ')}`);
      console.log(`  [✅] accounting_periods: ${r.affectedRows} rows unlocked (status=open)`);
    } else {
      console.log('  [ℹ️] accounting_periods: no status column to reset');
    }
  } catch (err) {
    console.log(`  [⚠️] accounting_periods reset: ${err.message}`);
  }

  // ── STEP 10: Reset go_live_config ─────────────────────────────────────
  console.log('\n=== STEP 8: Resetting Go-Live Config ===');
  try {
    const [[{ cnt }]] = await conn.execute('SELECT COUNT(*) as cnt FROM go_live_config');
    if (Number(cnt) > 0) {
      await conn.execute('DELETE FROM go_live_config');
      console.log(`  [✅] go_live_config: cleared (${cnt} rows)`);
    } else {
      console.log('  [ℹ️] go_live_config: already empty');
    }
  } catch (err) {
    console.log(`  [⚠️] go_live_config reset: ${err.message}`);
  }

  // ── STEP 11: Verify AFTER counts ──────────────────────────────────────
  console.log('\n=== VERIFICATION — After Reset Counts ===');
  const verifyTables = [
    'sales_invoices', 'sales_invoice_lines',
    'purchase_invoices', 'purchase_invoice_lines',
    'inventory_movements',
    'journal_entries', 'journal_entry_lines',
    'payments', 'payment_allocations',
    'audit_logs', 'zatca_queue',
    'pos_shifts', 'pos_cash_movements',
    'profit_line_facts', 'product_profit_summary', 'inventory_summary',
  ];

  let allZero = true;
  for (const t of verifyTables) {
    const [[{ cnt }]] = await conn.execute(`SELECT COUNT(*) as cnt FROM \`${t}\``);
    const n = Number(cnt);
    const icon = n === 0 ? '✅' : '❌';
    if (n !== 0) allZero = false;
    console.log(`  [${icon}] ${t}: ${n}`);
  }

  // Verify inventory reset
  const [[{ totalQty }]] = await conn.execute('SELECT SUM(quantity) as totalQty FROM inventory');
  const [[{ totalCost }]] = await conn.execute('SELECT SUM(avgCost) as totalCost FROM inventory');
  console.log(`\n  [${Number(totalQty) === 0 ? '✅' : '❌'}] inventory.quantity SUM = ${totalQty}`);
  console.log(`  [${Number(totalCost) === 0 ? '✅' : '❌'}] inventory.avgCost SUM = ${totalCost}`);

  // Verify master data preserved
  console.log('\n=== VERIFICATION — Master Data Preserved ===');
  const masterTables = [
    'accounts', 'products', 'customers', 'suppliers',
    'warehouses', 'units', 'settings', 'system_settings',
    'price_lists', 'sales_reps', 'categories', 'users'
  ];
  for (const t of masterTables) {
    const [[{ cnt }]] = await conn.execute(`SELECT COUNT(*) as cnt FROM \`${t}\``);
    const n = Number(cnt);
    const icon = n > 0 ? '✅' : '⚠️';
    console.log(`  [${icon}] ${t}: ${n} rows preserved`);
  }

  await conn.end();

  console.log('\n╔══════════════════════════════════════════════════════╗');
  if (allZero) {
    console.log('║  ✅ RESET COMPLETE — DATABASE IS CLEAN               ║');
    console.log('║  All transactional data removed.                     ║');
    console.log('║  Master data, schema, indexes preserved.             ║');
  } else {
    console.log('║  ⚠️  RESET PARTIAL — Some tables still have data     ║');
  }
  console.log('╚══════════════════════════════════════════════════════╝\n');
}

run().catch(err => {
  console.error('FATAL ERROR:', err);
  process.exit(1);
});
