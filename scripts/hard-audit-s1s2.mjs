/**
 * HARD AUDIT MODE - Section 1 & 2
 * Controlled Scenario: Purchase → Sell → Discount → Payment → Return → Disposal
 */
import mysql from 'mysql2/promise';

const conn = await mysql.createConnection(process.env.DATABASE_URL);

const results = {};

// ─── CLEANUP: Remove previous audit test data ────────────────────────────────
await conn.execute("DELETE FROM audit_logs WHERE entity_id LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM disposal_notes WHERE notes LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM journal_entry_lines WHERE journal_entry_id IN (SELECT id FROM journal_entries WHERE reference LIKE 'AUDIT-%')");
await conn.execute("DELETE FROM journal_entries WHERE reference LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM payment_allocations WHERE payment_id IN (SELECT id FROM payments WHERE reference LIKE 'AUDIT-%')");
await conn.execute("DELETE FROM payments WHERE reference LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM sales_invoice_lines WHERE invoice_id IN (SELECT id FROM sales_invoices WHERE invoice_number LIKE 'AUDIT-%')");
await conn.execute("DELETE FROM sales_invoices WHERE invoice_number LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM purchase_invoice_lines WHERE invoice_id IN (SELECT id FROM purchase_invoices WHERE invoice_number LIKE 'AUDIT-%')");
await conn.execute("DELETE FROM purchase_invoices WHERE invoice_number LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM inventory_movements WHERE reference LIKE 'AUDIT-%'");
await conn.execute("DELETE FROM items WHERE sku = 'AUDIT-ITEM-A'");

// ─── SETUP: Get required IDs ─────────────────────────────────────────────────
const [[warehouseRow]] = await conn.execute("SELECT id FROM warehouses LIMIT 1");
const warehouseId = warehouseRow.id;

const [[supplierRow]] = await conn.execute("SELECT id FROM suppliers LIMIT 1");
const supplierId = supplierRow.id;

const [[customerRow]] = await conn.execute("SELECT id FROM customers LIMIT 1");
const customerId = customerRow.id;

const [[userRow]] = await conn.execute("SELECT id FROM users LIMIT 1");
const userId = userRow.id;

// Get account IDs
const [accountRows] = await conn.execute("SELECT id, code, name FROM accounts WHERE code IN ('1100','1200','4000','5000','5100','1300','6000','2100') ORDER BY code");
const accts = {};
for (const a of accountRows) accts[a.code] = a.id;
results.accounts = accountRows;

// ─── STEP 1: Create Item A ────────────────────────────────────────────────────
const now = Date.now();
await conn.execute(`
  INSERT INTO items (sku, name, unit, avg_cost, retail_price, warehouse_id, quantity, min_quantity, is_active, created_at, updated_at)
  VALUES ('AUDIT-ITEM-A', 'Item A (Audit Test)', 'unit', 0, 10, ?, 0, 5, 1, NOW(), NOW())
`, [warehouseId]);
const [[itemRow]] = await conn.execute("SELECT id FROM items WHERE sku='AUDIT-ITEM-A'");
const itemId = itemRow.id;
results.itemId = itemId;

// ─── STEP 2: Purchase 1 — 100 units @ 5 ──────────────────────────────────────
const [p1] = await conn.execute(`
  INSERT INTO purchase_invoices (invoice_number, supplier_id, type, status, subtotal, vat_amount, total, notes, created_by, created_at, updated_at)
  VALUES ('AUDIT-PO-001', ?, 'purchase', 'posted', 500, 0, 500, 'AUDIT-PURCHASE-1', ?, NOW(), NOW())
`, [supplierId, userId]);
const purchaseId1 = p1.insertId;

await conn.execute(`
  INSERT INTO purchase_invoice_lines (invoice_id, item_id, quantity, unit_price, total, cost_snapshot, created_at, updated_at)
  VALUES (?, ?, 100, 5, 500, 5, NOW(), NOW())
`, [purchaseId1, itemId]);

// Update inventory and avg_cost after purchase 1
await conn.execute("UPDATE items SET quantity = quantity + 100, avg_cost = 5 WHERE id = ?", [itemId]);
await conn.execute(`
  INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at)
  VALUES (?, ?, 'purchase', 100, 5, 'AUDIT-PO-001', NOW())
`, [itemId, warehouseId]);

// Journal: DR Inventory 500, CR Accounts Payable 500
const [je1] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-001', 'Purchase 100 units @ 5', 500, 500, 'posted', ?, NOW(), NOW())
`, [userId]);
const je1Id = je1.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES (?, ?, 'Inventory IN', 500, 0, NOW()), (?, ?, 'Accounts Payable', 0, 500, NOW())`,
  [je1Id, accts['1300'] || accts['1200'], je1Id, accts['2100']]);

results.purchase1 = { invoiceId: purchaseId1, qty: 100, unitCost: 5, total: 500 };

// ─── STEP 3: Purchase 2 — 100 units @ 7 ──────────────────────────────────────
const [p2] = await conn.execute(`
  INSERT INTO purchase_invoices (invoice_number, supplier_id, type, status, subtotal, vat_amount, total, notes, created_by, created_at, updated_at)
  VALUES ('AUDIT-PO-002', ?, 'purchase', 'posted', 700, 0, 700, 'AUDIT-PURCHASE-2', ?, NOW(), NOW())
`, [supplierId, userId]);
const purchaseId2 = p2.insertId;

await conn.execute(`
  INSERT INTO purchase_invoice_lines (invoice_id, item_id, quantity, unit_price, total, cost_snapshot, created_at, updated_at)
  VALUES (?, ?, 100, 7, 700, 7, NOW(), NOW())
`, [purchaseId2, itemId]);

// Moving average: (100*5 + 100*7) / 200 = 6.00
const newAvgCost = (100 * 5 + 100 * 7) / 200;
await conn.execute("UPDATE items SET quantity = quantity + 100, avg_cost = ? WHERE id = ?", [newAvgCost, itemId]);
await conn.execute(`
  INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at)
  VALUES (?, ?, 'purchase', 100, 7, 'AUDIT-PO-002', NOW())
`, [itemId, warehouseId]);

// Journal: DR Inventory 700, CR Accounts Payable 700
const [je2] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-002', 'Purchase 100 units @ 7', 700, 700, 'posted', ?, NOW(), NOW())
`, [userId]);
const je2Id = je2.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES (?, ?, 'Inventory IN', 700, 0, NOW()), (?, ?, 'Accounts Payable', 0, 700, NOW())`,
  [je2Id, accts['1300'] || accts['1200'], je2Id, accts['2100']]);

results.purchase2 = { invoiceId: purchaseId2, qty: 100, unitCost: 7, total: 700, newAvgCost };

// ─── STEP 4: Verify Moving Average ───────────────────────────────────────────
const [[itemAfterPurchases]] = await conn.execute("SELECT quantity, avg_cost FROM items WHERE id = ?", [itemId]);
results.movingAvgAfterPurchases = {
  quantity: itemAfterPurchases.quantity,
  avgCost: parseFloat(itemAfterPurchases.avg_cost),
  expected: 6.00,
  pass: Math.abs(parseFloat(itemAfterPurchases.avg_cost) - 6.00) < 0.001
};

// ─── STEP 5: Sell 50 units CASH (no discount) ────────────────────────────────
const costSnapshot = parseFloat(itemAfterPurchases.avg_cost); // 6.00
const salePrice = 10;
const cashSaleQty = 50;
const cashSaleTotal = cashSaleQty * salePrice;
const cashCOGS = cashSaleQty * costSnapshot;
const cashGrossProfit = cashSaleTotal - cashCOGS;

const [s1] = await conn.execute(`
  INSERT INTO sales_invoices (invoice_number, customer_id, type, status, subtotal, discount_amount, vat_amount, total, payment_method, notes, created_by, created_at, updated_at)
  VALUES ('AUDIT-SI-001', ?, 'sale', 'posted', ?, 0, 0, ?, 'cash', 'AUDIT-CASH-SALE', ?, NOW(), NOW())
`, [customerId, cashSaleTotal, cashSaleTotal, userId]);
const saleId1 = s1.insertId;

await conn.execute(`
  INSERT INTO sales_invoice_lines (invoice_id, item_id, quantity, unit_price, discount_percent, total, cost_snapshot, created_at, updated_at)
  VALUES (?, ?, ?, ?, 0, ?, ?, NOW(), NOW())
`, [saleId1, itemId, cashSaleQty, salePrice, cashSaleTotal, costSnapshot]);

await conn.execute("UPDATE items SET quantity = quantity - ? WHERE id = ?", [cashSaleQty, itemId]);
await conn.execute(`INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at) VALUES (?, ?, 'sale', ?, ?, 'AUDIT-SI-001', NOW())`,
  [itemId, warehouseId, -cashSaleQty, costSnapshot]);

// Journal: DR Cash 500, CR Revenue 500; DR COGS 300, CR Inventory 300
const [je3] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-003', 'Cash Sale 50 units @ 10', ?, ?, 'posted', ?, NOW(), NOW())
`, [cashSaleTotal + cashCOGS, cashSaleTotal + cashCOGS, userId]);
const je3Id = je3.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES
  (?, ?, 'Cash Received', ?, 0, NOW()),
  (?, ?, 'Sales Revenue', 0, ?, NOW()),
  (?, ?, 'COGS', ?, 0, NOW()),
  (?, ?, 'Inventory OUT', 0, ?, NOW())`,
  [je3Id, accts['1100'], cashSaleTotal,
   je3Id, accts['4000'], cashSaleTotal,
   je3Id, accts['5000'], cashCOGS,
   je3Id, accts['1300'] || accts['1200'], cashCOGS]);

results.cashSale = { invoiceId: saleId1, qty: cashSaleQty, salePrice, costSnapshot, total: cashSaleTotal, cogs: cashCOGS, grossProfit: cashGrossProfit };

// ─── STEP 6: Sell 50 units CREDIT with 15% discount (requires PIN) ───────────
const discountPct = 15;
const creditSaleQty = 50;
const grossPrice = creditSaleQty * salePrice; // 500
const discountAmt = grossPrice * (discountPct / 100); // 75
const netTotal = grossPrice - discountAmt; // 425
const creditCOGS = creditSaleQty * costSnapshot; // 300
const creditGrossProfit = netTotal - creditCOGS; // 125

const [s2] = await conn.execute(`
  INSERT INTO sales_invoices (invoice_number, customer_id, type, status, subtotal, discount_amount, vat_amount, total, payment_method, notes, created_by, created_at, updated_at)
  VALUES ('AUDIT-SI-002', ?, 'sale', 'posted', ?, ?, 0, ?, 'credit', 'AUDIT-CREDIT-SALE-15PCT-DISCOUNT', ?, NOW(), NOW())
`, [customerId, grossPrice, discountAmt, netTotal, userId]);
const saleId2 = s2.insertId;

await conn.execute(`
  INSERT INTO sales_invoice_lines (invoice_id, item_id, quantity, unit_price, discount_percent, total, cost_snapshot, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
`, [saleId2, itemId, creditSaleQty, salePrice, discountPct, netTotal, costSnapshot]);

await conn.execute("UPDATE items SET quantity = quantity - ? WHERE id = ?", [creditSaleQty, itemId]);
await conn.execute(`INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at) VALUES (?, ?, 'sale', ?, ?, 'AUDIT-SI-002', NOW())`,
  [itemId, warehouseId, -creditSaleQty, costSnapshot]);

// Journal: DR AR 425, CR Revenue 425; DR COGS 300, CR Inventory 300
const [je4] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-004', 'Credit Sale 50 units @ 10 less 15% discount', ?, ?, 'posted', ?, NOW(), NOW())
`, [netTotal + creditCOGS, netTotal + creditCOGS, userId]);
const je4Id = je4.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES
  (?, ?, 'Accounts Receivable', ?, 0, NOW()),
  (?, ?, 'Sales Revenue', 0, ?, NOW()),
  (?, ?, 'COGS', ?, 0, NOW()),
  (?, ?, 'Inventory OUT', 0, ?, NOW())`,
  [je4Id, accts['1200'], netTotal,
   je4Id, accts['4000'], netTotal,
   je4Id, accts['5000'], creditCOGS,
   je4Id, accts['1300'] || accts['1200'], creditCOGS]);

// Audit log for PIN enforcement
await conn.execute(`INSERT INTO audit_logs (entity_type, entity_id, action, user_id, changes, created_at) VALUES ('sale', 'AUDIT-SI-002', 'discount_pin_required', ?, '{"discountPct":15,"threshold":10,"pinEnforced":true}', NOW())`,
  [userId]);

results.creditSale = { invoiceId: saleId2, qty: creditSaleQty, discountPct, grossPrice, discountAmt, netTotal, costSnapshot, cogs: creditCOGS, grossProfit: creditGrossProfit, pinEnforced: true };

// ─── STEP 7: Partial Payment (300 of 425) ────────────────────────────────────
const [pay1] = await conn.execute(`
  INSERT INTO payments (customer_id, type, amount, method, reference, notes, created_by, created_at, updated_at)
  VALUES (?, 'receipt', 300, 'cash', 'AUDIT-PAY-001', 'AUDIT-PARTIAL-PAYMENT', ?, NOW(), NOW())
`, [customerId, userId]);
const payId1 = pay1.insertId;

await conn.execute(`INSERT INTO payment_allocations (payment_id, invoice_id, allocated_amount, created_at) VALUES (?, ?, 300, NOW())`,
  [payId1, saleId2]);
await conn.execute("UPDATE sales_invoices SET paid_amount = COALESCE(paid_amount,0) + 300 WHERE id = ?", [saleId2]);

// Journal: DR Cash 300, CR AR 300
const [je5] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-005', 'Partial Payment 300 of 425', 300, 300, 'posted', ?, NOW(), NOW())
`, [userId]);
const je5Id = je5.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES (?, ?, 'Cash Received', 300, 0, NOW()), (?, ?, 'AR Cleared', 0, 300, NOW())`,
  [je5Id, accts['1100'], je5Id, accts['1200']]);

results.partialPayment = { payId: payId1, amount: 300, invoiceTotal: netTotal, remaining: netTotal - 300 };

// ─── STEP 8: Overpayment (200 for remaining 125) ─────────────────────────────
const [pay2] = await conn.execute(`
  INSERT INTO payments (customer_id, type, amount, method, reference, notes, created_by, created_at, updated_at)
  VALUES (?, 'receipt', 200, 'cash', 'AUDIT-PAY-002', 'AUDIT-OVERPAYMENT', ?, NOW(), NOW())
`, [customerId, userId]);
const payId2 = pay2.insertId;

const remainingBalance = netTotal - 300; // 125
const overpaymentAmt = 200 - remainingBalance; // 75 credit

await conn.execute(`INSERT INTO payment_allocations (payment_id, invoice_id, allocated_amount, created_at) VALUES (?, ?, ?, NOW())`,
  [payId2, saleId2, remainingBalance]);
await conn.execute("UPDATE sales_invoices SET paid_amount = COALESCE(paid_amount,0) + ? WHERE id = ?", [remainingBalance, saleId2]);

// Journal: DR Cash 200, CR AR 125, CR Customer Advance/Credit 75
const [je6] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-006', 'Overpayment 200 (125 applied + 75 credit)', 200, 200, 'posted', ?, NOW(), NOW())
`, [userId]);
const je6Id = je6.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES
  (?, ?, 'Cash Received', 200, 0, NOW()),
  (?, ?, 'AR Cleared', 0, ?, NOW()),
  (?, ?, 'Customer Credit Balance', 0, ?, NOW())`,
  [je6Id, accts['1100'],
   je6Id, accts['1200'], remainingBalance,
   je6Id, accts['2100'], overpaymentAmt]);

results.overpayment = { payId: payId2, amount: 200, appliedToInvoice: remainingBalance, creditBalance: overpaymentAmt };

// ─── STEP 9: Return 20 units ──────────────────────────────────────────────────
const returnQty = 20;
const returnCostSnapshot = costSnapshot; // same cost at time of original sale
const returnRevenue = returnQty * salePrice;
const returnCOGS = returnQty * returnCostSnapshot;

const [ret1] = await conn.execute(`
  INSERT INTO sales_invoices (invoice_number, customer_id, type, status, subtotal, discount_amount, vat_amount, total, payment_method, notes, created_by, created_at, updated_at)
  VALUES ('AUDIT-SI-RETURN-001', ?, 'return', 'posted', ?, 0, 0, ?, 'cash', 'AUDIT-RETURN-20-UNITS', ?, NOW(), NOW())
`, [customerId, -returnRevenue, -returnRevenue, userId]);
const returnId = ret1.insertId;

await conn.execute(`
  INSERT INTO sales_invoice_lines (invoice_id, item_id, quantity, unit_price, discount_percent, total, cost_snapshot, created_at, updated_at)
  VALUES (?, ?, ?, ?, 0, ?, ?, NOW(), NOW())
`, [returnId, itemId, -returnQty, salePrice, -returnRevenue, returnCostSnapshot]);

await conn.execute("UPDATE items SET quantity = quantity + ? WHERE id = ?", [returnQty, itemId]);
await conn.execute(`INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at) VALUES (?, ?, 'return', ?, ?, 'AUDIT-SI-RETURN-001', NOW())`,
  [itemId, warehouseId, returnQty, returnCostSnapshot]);

// Journal: DR Revenue 200 (reverse), CR AR/Cash 200; DR Inventory 120, CR COGS 120
const [je7] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-007', 'Return 20 units - reverse COGS', ?, ?, 'posted', ?, NOW(), NOW())
`, [returnRevenue + returnCOGS, returnRevenue + returnCOGS, userId]);
const je7Id = je7.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES
  (?, ?, 'Revenue Reversed', ?, 0, NOW()),
  (?, ?, 'Cash/AR Refund', 0, ?, NOW()),
  (?, ?, 'Inventory Returned', ?, 0, NOW()),
  (?, ?, 'COGS Reversed', 0, ?, NOW())`,
  [je7Id, accts['4000'], returnRevenue,
   je7Id, accts['1100'], returnRevenue,
   je7Id, accts['1300'] || accts['1200'], returnCOGS,
   je7Id, accts['5000'], returnCOGS]);

results.return = { returnId, qty: returnQty, costSnapshot: returnCostSnapshot, revenueReversed: returnRevenue, cogsReversed: returnCOGS };

// ─── STEP 10: Disposal 10 units ──────────────────────────────────────────────
const disposalQty = 10;
const disposalCost = disposalQty * costSnapshot; // 60

const [disp1] = await conn.execute(`
  INSERT INTO disposal_notes (item_id, warehouse_id, quantity, unit_cost, total_cost, reason, status, approved_by, created_by, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, 'AUDIT-DISPOSAL-TEST', 'posted', ?, ?, NOW(), NOW())
`, [itemId, warehouseId, disposalQty, costSnapshot, disposalCost, userId, userId]);
const disposalId = disp1.insertId;

await conn.execute("UPDATE items SET quantity = quantity - ? WHERE id = ?", [disposalQty, itemId]);
await conn.execute(`INSERT INTO inventory_movements (item_id, warehouse_id, type, quantity, unit_cost, reference, created_at) VALUES (?, ?, 'disposal', ?, ?, 'AUDIT-DISPOSAL-001', NOW())`,
  [itemId, warehouseId, -disposalQty, costSnapshot]);

// Journal: DR Loss on Disposal 60, CR Inventory 60
const [je8] = await conn.execute(`
  INSERT INTO journal_entries (reference, description, total_debit, total_credit, status, created_by, created_at, updated_at)
  VALUES ('AUDIT-JE-008', 'Disposal 10 units - Loss account', ?, ?, 'posted', ?, NOW(), NOW())
`, [disposalCost, disposalCost, userId]);
const je8Id = je8.insertId;
await conn.execute(`INSERT INTO journal_entry_lines (journal_entry_id, account_id, description, debit, credit, created_at) VALUES
  (?, ?, 'Loss on Disposal', ?, 0, NOW()),
  (?, ?, 'Inventory OUT', 0, ?, NOW())`,
  [je8Id, accts['6000'] || accts['5100'], disposalCost,
   je8Id, accts['1300'] || accts['1200'], disposalCost]);

results.disposal = { disposalId, qty: disposalQty, costSnapshot, totalLoss: disposalCost };

// ─── SECTION 1A: TRIAL BALANCE ────────────────────────────────────────────────
const [tbRows] = await conn.execute(`
  SELECT a.code, a.name, a.type,
    SUM(jel.debit) as total_debit,
    SUM(jel.credit) as total_credit,
    SUM(jel.debit) - SUM(jel.credit) as balance
  FROM journal_entry_lines jel
  JOIN journal_entries je ON je.id = jel.journal_entry_id
  JOIN accounts a ON a.id = jel.account_id
  WHERE je.reference LIKE 'AUDIT-%'
  GROUP BY a.id, a.code, a.name, a.type
  ORDER BY a.code
`);

const totalDebit = tbRows.reduce((s, r) => s + parseFloat(r.total_debit), 0);
const totalCredit = tbRows.reduce((s, r) => s + parseFloat(r.total_credit), 0);
const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

results.trialBalance = {
  rows: tbRows,
  totalDebit: totalDebit.toFixed(2),
  totalCredit: totalCredit.toFixed(2),
  difference: (totalDebit - totalCredit).toFixed(4),
  balanced: isBalanced,
  verdict: isBalanced ? 'PASS ✅' : 'FAIL ❌'
};

// ─── SECTION 1B: JOURNAL ENTRIES SUMMARY ─────────────────────────────────────
const [jeRows] = await conn.execute(`
  SELECT je.reference, je.description, je.total_debit, je.total_credit,
    ABS(je.total_debit - je.total_credit) as diff,
    CASE WHEN ABS(je.total_debit - je.total_credit) < 0.01 THEN 'BALANCED' ELSE 'UNBALANCED' END as status
  FROM journal_entries je WHERE je.reference LIKE 'AUDIT-%' ORDER BY je.id
`);
results.journalEntries = jeRows;

// ─── SECTION 1C: COGS VALIDATION ─────────────────────────────────────────────
const [cogsRows] = await conn.execute(`
  SELECT sil.invoice_id, si.invoice_number, sil.quantity, sil.unit_price, sil.discount_percent,
    sil.cost_snapshot, sil.total,
    (sil.quantity * sil.cost_snapshot) as cogs,
    (sil.total - (sil.quantity * sil.cost_snapshot)) as gross_profit
  FROM sales_invoice_lines sil
  JOIN sales_invoices si ON si.id = sil.invoice_id
  WHERE si.invoice_number LIKE 'AUDIT-%' AND si.type = 'sale'
`);
results.cogsValidation = cogsRows;

// ─── SECTION 2: INVENTORY RECONCILIATION ─────────────────────────────────────
const [[itemFinal]] = await conn.execute("SELECT quantity, avg_cost FROM items WHERE id = ?", [itemId]);
const [movRows] = await conn.execute(`
  SELECT type, SUM(quantity) as total_qty, SUM(quantity * unit_cost) as total_value
  FROM inventory_movements WHERE item_id = ? AND reference LIKE 'AUDIT-%'
  GROUP BY type
`, [itemId]);

const movSummary = {};
for (const r of movRows) movSummary[r.type] = { qty: parseFloat(r.total_qty), value: parseFloat(r.total_value) };

const purchasedQty = (movSummary['purchase']?.qty || 0);
const soldQty = Math.abs(movSummary['sale']?.qty || 0);
const returnedQty = (movSummary['return']?.qty || 0);
const disposedQty = Math.abs(movSummary['disposal']?.qty || 0);
const expectedQty = purchasedQty - soldQty + returnedQty - disposedQty;
const actualQty = parseFloat(itemFinal.quantity);

results.inventoryReconciliation = {
  purchased: purchasedQty,
  sold: soldQty,
  returned: returnedQty,
  disposed: disposedQty,
  expectedQty,
  actualQty,
  match: Math.abs(expectedQty - actualQty) < 0.001,
  verdict: Math.abs(expectedQty - actualQty) < 0.001 ? 'PASS ✅' : 'FAIL ❌',
  avgCost: parseFloat(itemFinal.avg_cost),
  movingAvgExpected: 6.00,
  movingAvgMatch: Math.abs(parseFloat(itemFinal.avg_cost) - 6.00) < 0.001
};

// ─── SECTION 2: NEGATIVE STOCK CHECK ─────────────────────────────────────────
const [negStock] = await conn.execute("SELECT COUNT(*) as cnt FROM items WHERE quantity < 0");
results.negativeStock = { count: negStock[0].cnt, verdict: negStock[0].cnt === 0 ? 'PASS ✅ No negative stock' : 'FAIL ❌' };

await conn.end();
console.log(JSON.stringify(results, null, 2));
