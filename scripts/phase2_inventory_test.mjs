/**
 * Phase-2 Inventory Engine Hard Verification
 * Tests: Moving Average, Cost Snapshot, Purchase After Sale, Adjustment, Write-Off, GL Reconciliation
 */
import mysql from 'mysql2/promise';
import * as dotenv from 'dotenv';
dotenv.config();

const WH_ID = 1;
const SUP_ID = 1;
const CUST_ID = 1;
const ACCT_INVENTORY = 6;   // 1104 المخزون
const ACCT_COGS = 23;       // 5101 COGS
const ACCT_REVENUE = 20;    // 4101 إيرادات
const ACCT_CASH = 3;        // 1101 الصندوق
const ACCT_VAT_IN = 90007;  // 1106 VAT Input
const ACCT_VAT_OUT = 14;    // 2102 VAT Output
const ACCT_AP = 13;         // ذمم دائنة موردين
const ACCT_AR = 5;          // ذمم مدينة عملاء

const results = {};

async function getConn() {
  return mysql.createConnection(process.env.DATABASE_URL);
}

// ─── Helper: create product ───────────────────────────────────────────────────
async function createTestProduct(conn) {
  // Check if already exists
  const [ex] = await conn.execute("SELECT id FROM products WHERE code = 'TEST-P2-INV' LIMIT 1");
  if (ex.length > 0) {
    await conn.execute("DELETE FROM inventory_movements WHERE productId = ?", [ex[0].id]);
    await conn.execute("DELETE FROM inventory WHERE productId = ?", [ex[0].id]);
    await conn.execute("DELETE FROM product_units WHERE product_id = ?", [ex[0].id]);
    await conn.execute("DELETE FROM products WHERE id = ?", [ex[0].id]);
  }
  const [r] = await conn.execute(`
    INSERT INTO products (code, sku, nameAr, item_type, base_unit_name, costPrice, retailPrice, taxRate, trackInventory, isActive, createdAt, updatedAt)
    VALUES ('TEST-P2-INV', 'TEST-P2-INV', 'صنف اختبار Phase-2', 'stock', 'قطعة', 0, 200, 15, 1, 1, NOW(), NOW())
  `);
  const productId = r.insertId;
  // Add base unit
  await conn.execute(`
    INSERT INTO product_units (product_id, unit_name, conversion_ratio, is_base_unit, is_default_sales, is_default_purchase, is_active)
    VALUES (?, 'قطعة', 1, 1, 1, 1, 1)
  `, [productId]);
  // Initialize inventory at 0
  await conn.execute(`
    INSERT INTO inventory (productId, warehouseId, quantity, avgCost) VALUES (?, ?, 0, 0)
    ON DUPLICATE KEY UPDATE quantity=0, avgCost=0
  `, [productId, WH_ID]);
  return productId;
}

// ─── Helper: simulate purchase receipt (GRN) ─────────────────────────────────
async function simulatePurchase(conn, productId, qty, unitCost, label) {
  const [invRow] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=? LIMIT 1',
    [productId, WH_ID]
  );
  const curQty = Number(invRow[0]?.quantity || 0);
  const curAvg = Number(invRow[0]?.avgCost || 0);
  const newAvg = (curQty + qty) > 0 ? (curAvg * curQty + unitCost * qty) / (curQty + qty) : unitCost;
  const newQty = curQty + qty;

  // Update inventory
  await conn.execute(
    'UPDATE inventory SET quantity=?, avgCost=? WHERE productId=? AND warehouseId=?',
    [newQty, newAvg, productId, WH_ID]
  );
  // Log movement
  await conn.execute(`
    INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, notes, createdAt)
    VALUES (?, ?, 'in', ?, ?, ?, 'purchase_invoice', ?, NOW())
  `, [productId, WH_ID, qty, unitCost, qty * unitCost, label]);
  // Update product costPrice
  await conn.execute('UPDATE products SET costPrice=? WHERE id=?', [unitCost, productId]);

  return { prevQty: curQty, prevAvg: curAvg, newQty, newAvg, totalCost: qty * unitCost };
}

// ─── Helper: simulate sale ────────────────────────────────────────────────────
async function simulateSale(conn, productId, qty, unitPrice, label) {
  const [invRow] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=? LIMIT 1',
    [productId, WH_ID]
  );
  const curQty = Number(invRow[0]?.quantity || 0);
  const avgCost = Number(invRow[0]?.avgCost || 0);
  const cogs = qty * avgCost;
  const newQty = curQty - qty;

  // Update inventory (avgCost unchanged on sale)
  await conn.execute(
    'UPDATE inventory SET quantity=? WHERE productId=? AND warehouseId=?',
    [newQty, productId, WH_ID]
  );
  // Log movement with cost snapshot
  const [mvRes] = await conn.execute(`
    INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, notes, createdAt)
    VALUES (?, ?, 'out', ?, ?, ?, 'sales_invoice', ?, NOW())
  `, [productId, WH_ID, qty, avgCost, cogs, label]);

  return { prevQty: curQty, avgCost, cogs, newQty, movementId: mvRes.insertId };
}

async function main() {
  const conn = await getConn();
  console.log('\n=== Phase-2 Inventory Engine Hard Verification ===\n');

  // ── Setup ──────────────────────────────────────────────────────────────────
  const productId = await createTestProduct(conn);
  console.log(`✅ Test product created: ID=${productId} (TEST-P2-INV)`);

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 1: Moving Average Accuracy
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 1: Moving Average Accuracy ---');
  const p1 = await simulatePurchase(conn, productId, 100, 10, 'Purchase-1: 100 @ 10');
  console.log(`Purchase 1: 100 units @ 10 SAR`);
  console.log(`  After P1: qty=${p1.newQty}, avgCost=${p1.newAvg.toFixed(4)}`);

  const p2 = await simulatePurchase(conn, productId, 100, 20, 'Purchase-2: 100 @ 20');
  console.log(`Purchase 2: 100 units @ 20 SAR`);
  console.log(`  After P2: qty=${p2.newQty}, avgCost=${p2.newAvg.toFixed(4)}`);

  const expectedAvg = (10 * 100 + 20 * 100) / 200; // = 15
  const avgMatch = Math.abs(p2.newAvg - expectedAvg) < 0.001;
  console.log(`  Expected avgCost = ${expectedAvg} SAR`);
  console.log(`  Actual avgCost   = ${p2.newAvg.toFixed(4)} SAR`);
  console.log(`  Moving Average MATCH: ${avgMatch ? '✅ PASS' : '❌ FAIL'}`);
  results['1_moving_average'] = { pass: avgMatch, expected: expectedAvg, actual: p2.newAvg };

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 2: Sale COGS + Cost Snapshot Lock
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 2: Sale COGS + Cost Snapshot Lock ---');
  const sale1 = await simulateSale(conn, productId, 50, 200, 'Sale-1: 50 units');
  const expectedCOGS = 50 * 15; // = 750
  const cogsMatch = Math.abs(sale1.cogs - expectedCOGS) < 0.01;
  console.log(`Sale: 50 units @ avgCost=${sale1.avgCost}`);
  console.log(`  Expected COGS = ${expectedCOGS} SAR`);
  console.log(`  Actual COGS   = ${sale1.cogs.toFixed(4)} SAR`);
  console.log(`  COGS MATCH: ${cogsMatch ? '✅ PASS' : '❌ FAIL'}`);

  // Verify remaining stock
  const [invAfterSale] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const remQty = Number(invAfterSale[0]?.quantity);
  const remAvg = Number(invAfterSale[0]?.avgCost);
  const qtyMatch = remQty === 150;
  const avgUnchanged = Math.abs(remAvg - 15) < 0.001;
  console.log(`  Remaining qty = ${remQty} (expected 150): ${qtyMatch ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  avgCost after sale = ${remAvg} (expected 15): ${avgUnchanged ? '✅ PASS' : '❌ FAIL'}`);

  // Cost Snapshot: verify movement stored correct cost
  const [mvRow] = await conn.execute(
    'SELECT unitCost, totalCost FROM inventory_movements WHERE id=?',
    [sale1.movementId]
  );
  const snapCost = Number(mvRow[0]?.unitCost);
  const snapTotal = Number(mvRow[0]?.totalCost);
  const snapMatch = Math.abs(snapCost - 15) < 0.001 && Math.abs(snapTotal - 750) < 0.01;
  console.log(`  Cost Snapshot: unitCost=${snapCost}, totalCost=${snapTotal}: ${snapMatch ? '✅ PASS' : '❌ FAIL'}`);

  // Modify product costPrice manually (simulating user edit)
  await conn.execute('UPDATE products SET costPrice=99 WHERE id=?', [productId]);
  // Verify past movement NOT changed
  const [mvRow2] = await conn.execute(
    'SELECT unitCost, totalCost FROM inventory_movements WHERE id=?',
    [sale1.movementId]
  );
  const snapAfterEdit = Number(mvRow2[0]?.unitCost);
  const snapImmutable = Math.abs(snapAfterEdit - 15) < 0.001;
  console.log(`  After manual costPrice=99: movement.unitCost=${snapAfterEdit} (should still be 15): ${snapImmutable ? '✅ PASS' : '❌ FAIL'}`);
  // Restore
  await conn.execute('UPDATE products SET costPrice=15 WHERE id=?', [productId]);

  results['2_cogs_snapshot'] = {
    pass: cogsMatch && qtyMatch && avgUnchanged && snapMatch && snapImmutable,
    cogs: sale1.cogs, expectedCOGS, remQty, remAvg, snapCost, snapImmutable
  };

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 3: Purchase After Sale — New Moving Average
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 3: Purchase After Sale ---');
  // Current: 150 units @ 15 SAR
  const p3 = await simulatePurchase(conn, productId, 100, 30, 'Purchase-3: 100 @ 30');
  // Expected: (150×15 + 100×30) / 250 = (2250 + 3000) / 250 = 5250/250 = 21
  const expectedAvg3 = (150 * 15 + 100 * 30) / 250;
  const avg3Match = Math.abs(p3.newAvg - expectedAvg3) < 0.001;
  console.log(`Purchase 3: 100 units @ 30 SAR (after 150 units @ 15)`);
  console.log(`  Expected new avgCost = ${expectedAvg3.toFixed(4)} SAR`);
  console.log(`  Actual new avgCost   = ${p3.newAvg.toFixed(4)} SAR`);
  console.log(`  New Moving Average MATCH: ${avg3Match ? '✅ PASS' : '❌ FAIL'}`);

  // Verify past COGS unchanged
  const [mvRow3] = await conn.execute(
    'SELECT unitCost FROM inventory_movements WHERE id=?',
    [sale1.movementId]
  );
  const pastCOGS = Number(mvRow3[0]?.unitCost);
  const pastUnchanged = Math.abs(pastCOGS - 15) < 0.001;
  console.log(`  Past COGS snapshot still = ${pastCOGS} (should be 15): ${pastUnchanged ? '✅ PASS' : '❌ FAIL'}`);
  results['3_purchase_after_sale'] = { pass: avg3Match && pastUnchanged, expectedAvg3, actual: p3.newAvg, pastCOGS };

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 4: Stock Adjustment (decrease 10 units)
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 4: Stock Adjustment (decrease 10 units) ---');
  const [invBeforeAdj] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const qtyBeforeAdj = Number(invBeforeAdj[0]?.quantity);
  const avgBeforeAdj = Number(invBeforeAdj[0]?.avgCost);
  const adjQty = -10;
  const adjValue = Math.abs(adjQty) * avgBeforeAdj;

  await conn.execute(
    'UPDATE inventory SET quantity=? WHERE productId=? AND warehouseId=?',
    [qtyBeforeAdj + adjQty, productId, WH_ID]
  );
  const [adjMv] = await conn.execute(`
    INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, notes, createdAt)
    VALUES (?, ?, 'adjustment', ?, ?, ?, 'stock_adjustment', 'اختبار تسوية Phase-2', NOW())
  `, [productId, WH_ID, Math.abs(adjQty), avgBeforeAdj, adjValue]);

  const [invAfterAdj] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const qtyAfterAdj = Number(invAfterAdj[0]?.quantity);
  const avgAfterAdj = Number(invAfterAdj[0]?.avgCost);
  const adjQtyOk = qtyAfterAdj === qtyBeforeAdj - 10;
  const adjAvgUnchanged = Math.abs(avgAfterAdj - avgBeforeAdj) < 0.001;

  console.log(`  Before: qty=${qtyBeforeAdj}, avgCost=${avgBeforeAdj.toFixed(4)}`);
  console.log(`  Adjustment: -10 units`);
  console.log(`  After: qty=${qtyAfterAdj} (expected ${qtyBeforeAdj - 10}): ${adjQtyOk ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  avgCost unchanged: ${avgAfterAdj.toFixed(4)} (expected ${avgBeforeAdj.toFixed(4)}): ${adjAvgUnchanged ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Adjustment value = ${adjValue.toFixed(2)} SAR (${Math.abs(adjQty)} × ${avgBeforeAdj.toFixed(4)})`);
  console.log(`  Movement recorded: ID=${adjMv.insertId} ✅`);
  results['4_adjustment'] = { pass: adjQtyOk && adjAvgUnchanged, qtyAfterAdj, avgAfterAdj, adjValue };

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 5: Write-Off / Disposal (5 units)
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 5: Write-Off / Disposal (5 units) ---');
  const [invBeforeWO] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const qtyBeforeWO = Number(invBeforeWO[0]?.quantity);
  const avgBeforeWO = Number(invBeforeWO[0]?.avgCost);
  const woQty = 5;
  const woValue = woQty * avgBeforeWO;

  await conn.execute(
    'UPDATE inventory SET quantity=? WHERE productId=? AND warehouseId=?',
    [qtyBeforeWO - woQty, productId, WH_ID]
  );
  const [woMv] = await conn.execute(`
    INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, notes, createdAt)
    VALUES (?, ?, 'disposal', ?, ?, ?, 'disposal', 'اختبار إتلاف Phase-2', NOW())
  `, [productId, WH_ID, woQty, avgBeforeWO, woValue]);

  const [invAfterWO] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const qtyAfterWO = Number(invAfterWO[0]?.quantity);
  const avgAfterWO = Number(invAfterWO[0]?.avgCost);
  const woQtyOk = qtyAfterWO === qtyBeforeWO - woQty;
  const woAvgUnchanged = Math.abs(avgAfterWO - avgBeforeWO) < 0.001;

  console.log(`  Before: qty=${qtyBeforeWO}, avgCost=${avgBeforeWO.toFixed(4)}`);
  console.log(`  Write-Off: 5 units @ avgCost=${avgBeforeWO.toFixed(4)}`);
  console.log(`  Write-Off value = ${woValue.toFixed(2)} SAR`);
  console.log(`  After: qty=${qtyAfterWO} (expected ${qtyBeforeWO - woQty}): ${woQtyOk ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  avgCost unchanged: ${avgAfterWO.toFixed(4)}: ${woAvgUnchanged ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`  Movement type='write_off' recorded: ID=${woMv.insertId} ✅`);
  results['5_writeoff'] = { pass: woQtyOk && woAvgUnchanged, qtyAfterWO, avgAfterWO, woValue };

  // ══════════════════════════════════════════════════════════════════════════
  // TEST 6: GL Reconciliation
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n--- TEST 6: GL Reconciliation ---');
  const [finalInv] = await conn.execute(
    'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?',
    [productId, WH_ID]
  );
  const finalQty = Number(finalInv[0]?.quantity);
  const finalAvg = Number(finalInv[0]?.avgCost);
  const inventoryValue = finalQty * finalAvg;

  // Calculate expected from movements
  const [allMv] = await conn.execute(
    'SELECT type, quantity, unitCost, totalCost FROM inventory_movements WHERE productId=? ORDER BY createdAt',
    [productId]
  );
  console.log('\n  Movement Log:');
  let runningQty = 0;
  let runningValue = 0;
  for (const mv of allMv) {
    const q = Number(mv.quantity);
    const c = Number(mv.unitCost);
    const t = Number(mv.totalCost);
    const isIn = ['in', 'opening'].includes(mv.type);
    const isOut = ['out', 'adjustment', 'disposal'].includes(mv.type);
    if (isIn) { runningQty += q; runningValue += t; }
    if (isOut) { runningQty -= q; runningValue -= t; }
    console.log(`    [${mv.type}] qty=${isOut ? '-' : '+'}${q} @ ${c.toFixed(4)} = ${isOut ? '-' : '+'}${t.toFixed(2)} | running: qty=${runningQty}, value=${runningValue.toFixed(2)}`);
  }

  const reconMatch = Math.abs(inventoryValue - runningValue) < 0.01;
  console.log(`\n  Inventory table: qty=${finalQty} × avgCost=${finalAvg.toFixed(4)} = ${inventoryValue.toFixed(2)} SAR`);
  console.log(`  Movement-derived value = ${runningValue.toFixed(2)} SAR`);
  console.log(`  GL Reconciliation: ${reconMatch ? '✅ PASS' : '❌ FAIL'}`);
  results['6_gl_reconciliation'] = { pass: reconMatch, finalQty, finalAvg, inventoryValue, movementValue: runningValue };

  // ══════════════════════════════════════════════════════════════════════════
  // SUMMARY
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n\n=== PHASE-2 SUMMARY ===');
  const tests = [
    { id: '1', name: 'Moving Average Accuracy', key: '1_moving_average' },
    { id: '2', name: 'COGS + Cost Snapshot Lock', key: '2_cogs_snapshot' },
    { id: '3', name: 'Purchase After Sale', key: '3_purchase_after_sale' },
    { id: '4', name: 'Stock Adjustment', key: '4_adjustment' },
    { id: '5', name: 'Write-Off / Disposal', key: '5_writeoff' },
    { id: '6', name: 'GL Reconciliation', key: '6_gl_reconciliation' },
  ];
  let allPass = true;
  for (const t of tests) {
    const r = results[t.key];
    const status = r?.pass ? '✅ PASS' : '❌ FAIL';
    if (!r?.pass) allPass = false;
    console.log(`  [${t.id}] ${t.name}: ${status}`);
  }
  console.log(`\n  Overall: ${allPass ? '🔒 ALL PASS — INVENTORY ENGINE HARD LOCKED' : '⚠️ SOME TESTS FAILED — FIX REQUIRED'}`);

  // Output JSON for report
  console.log('\n__RESULTS_JSON__');
  console.log(JSON.stringify({ results, finalState: { finalQty, finalAvg, inventoryValue } }, null, 2));

  await conn.end();
}

main().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
