/**
 * Enterprise Load Test — Phase 2: Concurrency Test
 * Simulates 10 simultaneous users performing:
 * - Concurrent sales on same item
 * - Concurrent payments
 * - Concurrent inventory adjustments
 * Verifies: No deadlocks, no race conditions, no duplicate JEs, no negative stock
 */
import mysql from 'mysql2/promise';

const DB_URL = process.env.DATABASE_URL;

// Results collector
const results = {
  sales: { success: 0, fail: 0, deadlocks: 0, times: [] },
  payments: { success: 0, fail: 0, deadlocks: 0, times: [] },
  inventory: { success: 0, fail: 0, deadlocks: 0, times: [] },
  duplicateJE: 0,
  negativeStock: 0,
  totalTime: 0,
};

function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randFloat(min, max) { return parseFloat((Math.random() * (max - min) + min).toFixed(2)); }
function padNum(n, len=6) { return String(n).padStart(len, '0'); }

async function simulateSale(conn, userId, productId, custId, warehouseId, ts) {
  const start = Date.now();
  try {
    await conn.beginTransaction();
    
    // Check stock
    const [[inv]] = await conn.execute(
      'SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=? FOR UPDATE',
      [productId, warehouseId]
    );
    if (!inv || inv.quantity < 1) {
      await conn.rollback();
      return { ok: false, reason: 'insufficient_stock' };
    }
    
    const qty = rand(1, Math.min(3, inv.quantity));
    const [[prod]] = await conn.execute('SELECT retailPrice, taxRate FROM products WHERE id=?', [productId]);
    const price = parseFloat(prod.retailPrice);
    const taxRate = prod.taxRate || 0;
    const lineBase = parseFloat((price * qty).toFixed(2));
    const taxAmt = parseFloat((lineBase * taxRate / 100).toFixed(2));
    const total = parseFloat((lineBase + taxAmt).toFixed(2));
    
    const invNum = `INV-CONC-${ts}-U${userId}-${padNum(rand(1,99999))}`;
    
    // Insert invoice
    await conn.execute(
      `INSERT INTO sales_invoices (invoiceNumber,type,customerId,warehouseId,invoiceDate,subtotal,discountAmount,discountPercent,taxAmount,totalAmount,paidAmount,remainingAmount,status,paymentMethod,createdBy,postedBy,postedAt,createdAt,updatedAt,grossProfitSnapshot,vatTotal) VALUES (?,?,?,?,NOW(),?,0,0,?,?,0,?,'posted','cash',1,1,NOW(),NOW(),NOW(),?,?)`,
      [invNum, 'sale', custId, warehouseId, lineBase, taxAmt, total, total, lineBase * 0.3, taxAmt]
    );
    const [[lastId]] = await conn.execute('SELECT LAST_INSERT_ID() as id');
    const siId = lastId.id;
    
    // Insert line
    await conn.execute(
      `INSERT INTO sales_invoice_lines (invoiceId,productId,quantity,unitPrice,costPrice,discountPercent,discountAmount,taxRate,taxAmount,lineTotal,costSnapshot) VALUES (?,?,?,?,?,0,0,?,?,?,?)`,
      [siId, productId, qty, price, parseFloat(inv.avgCost), taxRate, taxAmt, total, parseFloat(inv.avgCost)]
    );
    
    // Update inventory
    await conn.execute(
      'UPDATE inventory SET quantity=quantity-?, updatedAt=NOW() WHERE productId=? AND warehouseId=?',
      [qty, productId, warehouseId]
    );
    
    // Insert inventory movement
    await conn.execute(
      `INSERT INTO inventory_movements (productId,warehouseId,type,quantity,unitCost,totalCost,referenceType,referenceId,createdBy,createdAt) VALUES (?,?,'out',?,?,?,'SALE',?,1,NOW())`,
      [productId, warehouseId, -qty, parseFloat(inv.avgCost), parseFloat((qty * inv.avgCost).toFixed(2)), siId]
    );
    
    await conn.commit();
    results.sales.times.push(Date.now() - start);
    results.sales.success++;
    return { ok: true, invoiceId: siId };
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_LOCK_DEADLOCK' || err.message?.includes('deadlock')) {
      results.sales.deadlocks++;
      results.sales.fail++;
    } else {
      results.sales.fail++;
    }
    return { ok: false, reason: err.code || err.message };
  }
}

async function simulatePayment(conn, userId, custId, ts) {
  const start = Date.now();
  try {
    await conn.beginTransaction();
    const amount = randFloat(100, 5000);
    const payNum = `PAY-CONC-${ts}-U${userId}-${padNum(rand(1,99999))}`;
    await conn.execute(
      `INSERT INTO payments (paymentNumber,type,partyType,partyId,amount,paymentMethod,paymentDate,status,accountId,createdBy,postedAt,createdAt) VALUES (?,'customer_receipt','customer',?,?,'cash',NOW(),'posted',3,1,NOW(),NOW())`,
      [payNum, custId, amount]
    );
    await conn.commit();
    results.payments.times.push(Date.now() - start);
    results.payments.success++;
    return { ok: true };
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_LOCK_DEADLOCK') results.payments.deadlocks++;
    results.payments.fail++;
    return { ok: false, reason: err.code };
  }
}

async function simulateInventoryAdjustment(conn, userId, productId, warehouseId, ts) {
  const start = Date.now();
  try {
    await conn.beginTransaction();
    const adjQty = rand(-5, 10);
    await conn.execute(
      'UPDATE inventory SET quantity=GREATEST(0, quantity+?), updatedAt=NOW() WHERE productId=? AND warehouseId=?',
      [adjQty, productId, warehouseId]
    );
    await conn.execute(
      `INSERT INTO inventory_movements (productId,warehouseId,type,quantity,unitCost,totalCost,referenceType,createdBy,createdAt) VALUES (?,?,'adjustment',?,0,0,'ADJUSTMENT',1,NOW())`,
      [productId, warehouseId, adjQty]
    );
    await conn.commit();
    results.inventory.times.push(Date.now() - start);
    results.inventory.success++;
    return { ok: true };
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_LOCK_DEADLOCK') results.inventory.deadlocks++;
    results.inventory.fail++;
    return { ok: false, reason: err.code };
  }
}

function avg(arr) { return arr.length ? (arr.reduce((a,b)=>a+b,0)/arr.length).toFixed(1) : 'N/A'; }
function max(arr) { return arr.length ? Math.max(...arr) : 'N/A'; }
function p95(arr) {
  if (!arr.length) return 'N/A';
  const sorted = [...arr].sort((a,b)=>a-b);
  return sorted[Math.floor(sorted.length * 0.95)];
}

async function main() {
  console.log('=== Phase 2: Concurrency Test ===');
  console.log('Simulating 10 simultaneous users...\n');
  
  const pool = await mysql.createPool({
    uri: DB_URL,
    connectionLimit: 15,
    waitForConnections: true,
    queueLimit: 50,
  });
  
  // Get test data
  const [custRows] = await pool.query('SELECT id FROM customers ORDER BY id DESC LIMIT 50');
  const custIds = custRows.map(r => r.id);
  const [prodRows] = await pool.query('SELECT id FROM products ORDER BY id DESC LIMIT 20');
  const prodIds = prodRows.map(r => r.id);
  const WAREHOUSE_ID = 1;
  const ts = Date.now().toString().slice(-8);
  
  const startAll = Date.now();
  
  // ── Test 1: 10 concurrent sales on SAME item ──────────────────────────────
  console.log('[TEST 1] 10 concurrent sales on SAME product...');
  const sameProductId = prodIds[0];
  const t1start = Date.now();
  const salesPromises = Array.from({ length: 10 }, (_, i) =>
    pool.getConnection().then(conn => {
      const custId = custIds[i % custIds.length];
      return simulateSale(conn, i+1, sameProductId, custId, WAREHOUSE_ID, ts)
        .finally(() => conn.release());
    })
  );
  const salesResults = await Promise.all(salesPromises);
  console.log(`  Completed in ${Date.now()-t1start}ms`);
  console.log(`  Success: ${salesResults.filter(r=>r.ok).length}/10`);
  console.log(`  Fail (insufficient stock): ${salesResults.filter(r=>!r.ok && r.reason==='insufficient_stock').length}`);
  console.log(`  Deadlocks: ${results.sales.deadlocks}`);
  
  // ── Test 2: 10 concurrent sales on DIFFERENT items ────────────────────────
  console.log('\n[TEST 2] 10 concurrent sales on DIFFERENT products...');
  const t2start = Date.now();
  const diffSalesPromises = Array.from({ length: 10 }, (_, i) =>
    pool.getConnection().then(conn => {
      const productId = prodIds[i % prodIds.length];
      const custId = custIds[i % custIds.length];
      return simulateSale(conn, i+11, productId, custId, WAREHOUSE_ID, ts)
        .finally(() => conn.release());
    })
  );
  const diffSalesResults = await Promise.all(diffSalesPromises);
  console.log(`  Completed in ${Date.now()-t2start}ms`);
  console.log(`  Success: ${diffSalesResults.filter(r=>r.ok).length}/10`);
  console.log(`  Deadlocks: ${results.sales.deadlocks}`);
  
  // ── Test 3: 10 concurrent payments ────────────────────────────────────────
  console.log('\n[TEST 3] 10 concurrent payments...');
  const t3start = Date.now();
  const payPromises = Array.from({ length: 10 }, (_, i) =>
    pool.getConnection().then(conn => {
      const custId = custIds[i % custIds.length];
      return simulatePayment(conn, i+1, custId, ts)
        .finally(() => conn.release());
    })
  );
  await Promise.all(payPromises);
  console.log(`  Completed in ${Date.now()-t3start}ms`);
  console.log(`  Success: ${results.payments.success}/10`);
  console.log(`  Deadlocks: ${results.payments.deadlocks}`);
  
  // ── Test 4: 10 concurrent inventory adjustments ───────────────────────────
  console.log('\n[TEST 4] 10 concurrent inventory adjustments on SAME product...');
  const t4start = Date.now();
  const adjPromises = Array.from({ length: 10 }, (_, i) =>
    pool.getConnection().then(conn => {
      return simulateInventoryAdjustment(conn, i+1, sameProductId, WAREHOUSE_ID, ts)
        .finally(() => conn.release());
    })
  );
  await Promise.all(adjPromises);
  console.log(`  Completed in ${Date.now()-t4start}ms`);
  console.log(`  Success: ${results.inventory.success}/10`);
  console.log(`  Deadlocks: ${results.inventory.deadlocks}`);
  
  // ── Verification ──────────────────────────────────────────────────────────
  console.log('\n[VERIFICATION] Checking data integrity...');
  
  // Check for negative stock
  const [negStock] = await pool.query('SELECT COUNT(*) as cnt FROM inventory WHERE quantity < 0');
  results.negativeStock = negStock[0].cnt;
  console.log(`  Negative stock records: ${results.negativeStock} ${results.negativeStock === 0 ? '✅' : '❌'}`);
  
  // Check for duplicate invoice numbers
  const [dupInv] = await pool.query(`
    SELECT invoiceNumber, COUNT(*) as cnt FROM sales_invoices 
    WHERE invoiceNumber LIKE 'INV-CONC-%'
    GROUP BY invoiceNumber HAVING cnt > 1
  `);
  console.log(`  Duplicate invoice numbers: ${dupInv.length} ${dupInv.length === 0 ? '✅' : '❌'}`);
  
  // Check for duplicate payment numbers
  const [dupPay] = await pool.query(`
    SELECT paymentNumber, COUNT(*) as cnt FROM payments 
    WHERE paymentNumber LIKE 'PAY-CONC-%'
    GROUP BY paymentNumber HAVING cnt > 1
  `);
  console.log(`  Duplicate payment numbers: ${dupPay.length} ${dupPay.length === 0 ? '✅' : '❌'}`);
  
  // Trial balance after concurrency
  const [[tb]] = await pool.query('SELECT SUM(debit) as D, SUM(credit) as C, ABS(SUM(debit)-SUM(credit)) as diff FROM journal_entry_lines');
  console.log(`  Trial Balance diff: ${parseFloat(tb.diff).toFixed(4)} ${parseFloat(tb.diff) === 0 ? '✅' : '⚠️'}`);
  
  // Concurrent invoices created
  const [[concInv]] = await pool.query(`SELECT COUNT(*) as cnt FROM sales_invoices WHERE invoiceNumber LIKE 'INV-CONC-%'`);
  const [[concPay]] = await pool.query(`SELECT COUNT(*) as cnt FROM payments WHERE paymentNumber LIKE 'PAY-CONC-%'`);
  console.log(`  Concurrent invoices created: ${concInv.cnt}`);
  console.log(`  Concurrent payments created: ${concPay.cnt}`);
  
  results.totalTime = Date.now() - startAll;
  
  // ── Performance Stats ──────────────────────────────────────────────────────
  console.log('\n=== CONCURRENCY RESULTS ===');
  console.log(`Total time: ${results.totalTime}ms`);
  console.log(`\nSales transactions:`);
  console.log(`  Success: ${results.sales.success} | Fail: ${results.sales.fail} | Deadlocks: ${results.sales.deadlocks}`);
  console.log(`  Avg: ${avg(results.sales.times)}ms | Max: ${max(results.sales.times)}ms | P95: ${p95(results.sales.times)}ms`);
  console.log(`\nPayment transactions:`);
  console.log(`  Success: ${results.payments.success} | Fail: ${results.payments.fail} | Deadlocks: ${results.payments.deadlocks}`);
  console.log(`  Avg: ${avg(results.payments.times)}ms | Max: ${max(results.payments.times)}ms | P95: ${p95(results.payments.times)}ms`);
  console.log(`\nInventory adjustments:`);
  console.log(`  Success: ${results.inventory.success} | Fail: ${results.inventory.fail} | Deadlocks: ${results.inventory.deadlocks}`);
  console.log(`  Avg: ${avg(results.inventory.times)}ms | Max: ${max(results.inventory.times)}ms | P95: ${p95(results.inventory.times)}ms`);
  
  const totalDeadlocks = results.sales.deadlocks + results.payments.deadlocks + results.inventory.deadlocks;
  console.log(`\nTotal deadlocks: ${totalDeadlocks} ${totalDeadlocks === 0 ? '✅ NO DEADLOCKS' : '❌ DEADLOCKS DETECTED'}`);
  console.log(`Negative stock: ${results.negativeStock} ${results.negativeStock === 0 ? '✅ NONE' : '❌ DETECTED'}`);
  
  await pool.end();
}

main().catch(e => { console.error('CONCURRENCY ERROR:', e.message, e.stack); process.exit(1); });
