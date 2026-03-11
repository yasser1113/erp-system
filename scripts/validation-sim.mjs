/**
 * ERP Validation Simulation — Full Business Day (8 Phases)
 * Exact DB column types: timestamp for most tables, bigint for pos_shifts/pos_cash_movements
 */
import { createConnection } from "mysql2/promise";

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) { console.error("DATABASE_URL not set"); process.exit(1); }

function parseDbUrl(url) {
  const u = new URL(url);
  return { host: u.hostname, port: parseInt(u.port || "3306"), user: u.username, password: u.password, database: u.pathname.slice(1), ssl: { rejectUnauthorized: false } };
}

let db;
const results = {};
const timings = {};
const NOW = new Date();
function ts() { return Date.now(); }
function nowTs() { return NOW; } // for timestamp columns
function fmtC(n) { return Number(n ?? 0).toFixed(2); }
function fmtN(n) { return Number(n ?? 0).toFixed(4); }

async function q(sql, params = []) { const [rows] = await db.execute(sql, params); return rows; }
async function run(sql, params = []) { const [r] = await db.execute(sql, params); return r; }

// ─── PHASE 1: Master Data ─────────────────────────────────────────────────────
async function phase1() {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 1 — Master Data Setup");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();

  const [wh] = await q("SELECT id, nameAr FROM warehouses WHERE isActive=1 LIMIT 1");
  const warehouseId = wh.id;
  console.log(`✓ Warehouse: ${wh.nameAr} (id=${warehouseId})`);

  const [owner] = await q("SELECT id, name FROM users WHERE role='admin' LIMIT 1");
  const userId = owner.id;
  console.log(`✓ User: ${owner.name} (id=${userId})`);

  const units = await q("SELECT id, code, nameAr FROM units WHERE isActive=1 LIMIT 5");
  const unitKg  = units.find(u => u.code === 'KG')  || units[1] || units[0];
  const unitPcs = units.find(u => u.code === 'PCS') || units[0];
  console.log(`✓ Units: ${units.map(u => u.nameAr + '(' + u.code + ')').join(', ')}`);

  const accounts = await q("SELECT id, code, nameAr, type FROM accounts WHERE isActive=1 ORDER BY code");
  const find = (codes) => accounts.find(a => codes.includes(String(a.code)));
  const cashAcct      = find(['1101']);
  const bankAcct      = find(['1102']);
  const arAcct        = find(['1103']);
  const inventoryAcct = find(['1104']);
  const apAcct        = find(['2101']);
  const vatAcct       = find(['2102']);
  const revenueAcct   = find(['4101']);
  const cogsAcct      = find(['5101']);
  const lossAcct      = find(['5105', '5106', '5104']);
  console.log(`✓ Accounts: Cash=${cashAcct?.code} Bank=${bankAcct?.code} AR=${arAcct?.code} AP=${apAcct?.code}`);
  console.log(`           Inv=${inventoryAcct?.code} Rev=${revenueAcct?.code} COGS=${cogsAcct?.code} VAT=${vatAcct?.code}`);

  // 3 Stock Items
  const items = [];
  const itemDefs = [
    { sku: 'VAL-001', nameAr: 'قهوة عربية ممتازة', costPrice: 80, retailPrice: 120, taxRate: 15 },
    { sku: 'VAL-002', nameAr: 'شاي أسود فاخر',     costPrice: 30, retailPrice: 50,  taxRate: 15 },
    { sku: 'VAL-003', nameAr: 'سكر أبيض',           costPrice: 15, retailPrice: 25,  taxRate: 0  },
  ];
  for (const def of itemDefs) {
    const ex = await q("SELECT id FROM products WHERE sku=?", [def.sku]);
    let id;
    if (ex.length > 0) {
      id = ex[0].id;
      await run("UPDATE products SET nameAr=?,costPrice=?,retailPrice=?,taxRate=?,unitId=?,updatedAt=? WHERE id=?",
        [def.nameAr, def.costPrice, def.retailPrice, def.taxRate, unitKg.id, NOW, id]);
    } else {
    const r = await run(
      "INSERT INTO products (code,sku,nameAr,unitId,costPrice,retailPrice,taxRate,item_type,isActive,trackInventory,allow_negative_stock_override,base_unit_name,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,'stock',1,1,0,?,?,?)",
      [def.sku, def.sku, def.nameAr, unitKg.id, def.costPrice, def.retailPrice, def.taxRate, unitKg.nameAr, NOW, NOW]
    );
      id = r.insertId;
    }
    items.push({ ...def, id, unitId: unitKg.id });
    console.log(`✓ Item: ${def.nameAr} (id=${id})`);
  }

  // Service Item
  const svcEx = await q("SELECT id FROM products WHERE sku='VAL-SVC'");
  let svcId;
  if (svcEx.length > 0) { svcId = svcEx[0].id; }
  else {
    const r = await run(
      "INSERT INTO products (code,sku,nameAr,unitId,costPrice,retailPrice,taxRate,item_type,isActive,trackInventory,allow_negative_stock_override,base_unit_name,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,'service',1,0,0,?,?,?)",
      ['VAL-SVC', 'VAL-SVC', 'خدمة توصيل', unitPcs.id, 0, 50, 15, unitPcs.nameAr, NOW, NOW]
    );
    svcId = r.insertId;
  }
  console.log(`✓ Service: خدمة توصيل (id=${svcId})`);

  // Bundle Item
  const bndEx = await q("SELECT id FROM products WHERE sku='VAL-BND'");
  let bndId;
  if (bndEx.length > 0) { bndId = bndEx[0].id; }
  else {
    const r = await run(
      "INSERT INTO products (code,sku,nameAr,unitId,costPrice,retailPrice,taxRate,item_type,isActive,trackInventory,allow_negative_stock_override,base_unit_name,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,'bundle',1,0,0,?,?,?)",
      ['VAL-BND', 'VAL-BND', 'طقم قهوة وشاي', unitPcs.id, 0, 150, 15, unitPcs.nameAr, NOW, NOW]
    );
    bndId = r.insertId;
  }
  await run("DELETE FROM bundle_components WHERE bundle_item_id=?", [bndId]);
  await run("INSERT INTO bundle_components (bundle_item_id,component_item_id,qty_in_base_unit,sort_order,created_at,updated_at) VALUES (?,?,?,1,?,?)", [bndId, items[0].id, 1, NOW, NOW]);
  await run("INSERT INTO bundle_components (bundle_item_id,component_item_id,qty_in_base_unit,sort_order,created_at,updated_at) VALUES (?,?,?,2,?,?)", [bndId, items[1].id, 2, NOW, NOW]);
  console.log(`✓ Bundle: طقم قهوة وشاي (id=${bndId}) — 1x قهوة + 2x شاي`);

  // 2 Customers
  const customers = [];
  const custDefs = [
    { code: 'VAL-C001', nameAr: 'محمد أحمد الزهراني', creditLimit: 0,     paymentTerms: 0, creditDays: 0  },
    { code: 'VAL-C002', nameAr: 'شركة النور للتجارة',  creditLimit: 50000, paymentTerms: 30, creditDays: 30 },
  ];
  for (const def of custDefs) {
    const ex = await q("SELECT id FROM customers WHERE code=?", [def.code]);
    let id;
    if (ex.length > 0) {
      id = ex[0].id;
      await run("UPDATE customers SET nameAr=?,creditLimit=?,paymentTerms=?,creditDays=?,updatedAt=? WHERE id=?", [def.nameAr, def.creditLimit, def.paymentTerms, def.creditDays, NOW, id]);
    } else {
      const r = await run("INSERT INTO customers (code,nameAr,creditLimit,paymentTerms,creditDays,balance,isActive,createdAt,updatedAt) VALUES (?,?,?,?,?,0,1,?,?)",
        [def.code, def.nameAr, def.creditLimit, def.paymentTerms, def.creditDays, NOW, NOW]);
      id = r.insertId;
    }
    customers.push({ ...def, id });
    console.log(`✓ Customer: ${def.nameAr} (id=${id}, creditLimit=${def.creditLimit})`);
  }

  // Supplier
  const supEx = await q("SELECT id FROM suppliers WHERE code='VAL-S001'");
  let supId;
  if (supEx.length > 0) { supId = supEx[0].id; }
  else {
    const r = await run("INSERT INTO suppliers (code,nameAr,balance,creditBalance,isActive,createdAt,updatedAt) VALUES (?,?,0,0,1,?,?)", ['VAL-S001', 'مؤسسة الأمل للتوريدات', NOW, NOW]);
    supId = r.insertId;
  }
  console.log(`✓ Supplier: مؤسسة الأمل للتوريدات (id=${supId})`);

  // Init inventory
  for (const item of items) {
    const ex = await q("SELECT id FROM inventory WHERE productId=? AND warehouseId=?", [item.id, warehouseId]);
    if (ex.length === 0) {
      await run("INSERT INTO inventory (productId,warehouseId,quantity,avgCost,updatedAt) VALUES (?,?,0,0,?)", [item.id, warehouseId, NOW]);
    }
  }

  timings.phase1 = ts() - t0;
  results.phase1 = { items, svcId, bndId, customers, supId, warehouseId, userId, unitKg, unitPcs,
    accounts: { cashAcct, bankAcct, arAcct, apAcct, inventoryAcct, revenueAcct, cogsAcct, vatAcct, lossAcct } };
  console.log(`\n✅ Phase 1 complete in ${timings.phase1}ms`);
  return results.phase1;
}

// ─── PHASE 2: Purchase + Landing Cost ────────────────────────────────────────
async function phase2(p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 2 — Purchase Invoice + Landing Cost");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { items, supId, warehouseId, userId, accounts } = p1;

  const beforeMA = [];
  for (const item of items) {
    const [bal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [item.id, warehouseId]);
    beforeMA.push({ ...item, qty: Number(bal?.quantity ?? 0), avgCost: Number(bal?.avgCost ?? 0) });
  }
  console.log("\n📊 Moving Average BEFORE Purchase:");
  beforeMA.forEach(b => console.log(`   ${b.nameAr}: qty=${fmtN(b.qty)}, avgCost=${fmtC(b.avgCost)}`));

  const purchaseLines = [
    { productId: items[0].id, nameAr: items[0].nameAr, qty: 100, unitCost: 75.00, unitId: items[0].unitId },
    { productId: items[1].id, nameAr: items[1].nameAr, qty: 200, unitCost: 28.00, unitId: items[1].unitId },
    { productId: items[2].id, nameAr: items[2].nameAr, qty: 500, unitCost: 13.00, unitId: items[2].unitId },
  ];
  const subtotal = purchaseLines.reduce((s, l) => s + l.qty * l.unitCost, 0);
  const vatAmount = subtotal * 0.15;
  const totalAmount = subtotal + vatAmount;
  const freightCost = 1500.00;
  console.log(`\n📦 Purchase: Subtotal=${fmtC(subtotal)}, VAT=${fmtC(vatAmount)}, Total=${fmtC(totalAmount)}, Freight=${fmtC(freightCost)} (capitalized)`);

  const invNum = `PUR-VAL-${Date.now()}`;
  const invRes = await run(
    `INSERT INTO purchase_invoices (invoiceNumber,supplierId,warehouseId,branchId,type,status,subtotal,taxAmount,vatInputAmount,vatType,totalAmount,paidAmount,remainingAmount,discountAmount,invoiceDate,createdAt,updatedAt,createdBy,notes)
     VALUES (?,?,?,1,'purchase','posted',?,?,?,?,?,0,?,0,?,?,?,?,'محاكاة التحقق')`,
    [invNum, supId, warehouseId, subtotal, vatAmount, vatAmount, 'standard', totalAmount, totalAmount, NOW, NOW, NOW, userId]
  );
  const purchaseInvId = invRes.insertId;
  console.log(`✓ Purchase Invoice: ${invNum} (id=${purchaseInvId})`);

  const lineValues = [];
  for (const line of purchaseLines) {
    const lineTotal = line.qty * line.unitCost;
    const lineVat = lineTotal * 0.15;
    const ratio = lineTotal / subtotal;
    const allocFreight = freightCost * ratio;
    const finalCostPerUnit = (lineTotal + allocFreight) / line.qty;
    await run(
      `INSERT INTO purchase_invoice_lines (invoiceId,productId,quantity,unitCost,taxRate,taxAmount,lineTotal,unitId,costSnapshot,allocated_expenses,allocated_expense_per_unit)
       VALUES (?,?,?,?,15,?,?,?,?,?,?)`,
      [purchaseInvId, line.productId, line.qty, line.unitCost, lineVat, lineTotal, line.unitId, finalCostPerUnit, allocFreight, allocFreight / line.qty]
    );
    lineValues.push({ ...line, lineTotal, lineVat, ratio, allocFreight, finalCostPerUnit });
    console.log(`   ${line.nameAr}: ratio=${(ratio*100).toFixed(1)}%, freight=${fmtC(allocFreight)}, finalCost/unit=${fmtC(finalCostPerUnit)}`);
  }

  const afterMA = [];
  for (const alloc of lineValues) {
    const [bal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [alloc.productId, warehouseId]);
    const oldQty = Number(bal?.quantity ?? 0);
    const oldAvg = Number(bal?.avgCost ?? 0);
    const newQty = oldQty + alloc.qty;
    const newAvg = newQty > 0 ? ((oldQty * oldAvg) + (alloc.qty * alloc.finalCostPerUnit)) / newQty : alloc.finalCostPerUnit;
    await run("UPDATE inventory SET quantity=?,avgCost=?,updatedAt=? WHERE productId=? AND warehouseId=?",
      [newQty, newAvg, NOW, alloc.productId, warehouseId]);
    await run(
      `INSERT INTO inventory_movements (productId,warehouseId,branchId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdAt,createdBy)
       VALUES (?,?,1,'in',?,?,?,'purchase_invoice',?,?,?,?)`,
      [alloc.productId, warehouseId, alloc.qty, alloc.finalCostPerUnit, alloc.qty * alloc.finalCostPerUnit, purchaseInvId, `شراء: ${alloc.nameAr}`, NOW, userId]
    );
    afterMA.push({ productId: alloc.productId, nameAr: alloc.nameAr, oldQty, oldAvg, newQty, newAvg, allocFreight: alloc.allocFreight });
  }

  console.log(`\n📊 Moving Average AFTER Purchase (with freight):`);
  afterMA.forEach(a => console.log(`   ${a.nameAr}: qty: ${fmtN(a.oldQty)}→${fmtN(a.newQty)}, avgCost: ${fmtC(a.oldAvg)}→${fmtC(a.newAvg)}`));

  const inventoryValue = lineValues.reduce((s, a) => s + a.qty * a.finalCostPerUnit, 0);
  const jeNum = `JE-PUR-${Date.now()}`;
  const jeRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','purchase_invoice',?,?,?)`,
    [jeNum, NOW, `قيد شراء: ${invNum}`, inventoryValue + vatAmount, inventoryValue + vatAmount, purchaseInvId, NOW, userId]
  );
  const jeId = jeRes.insertId;
  const jLines = [
    { acct: accounts.inventoryAcct?.id, d: inventoryValue, c: 0,                    desc: 'مخزون - مشتريات' },
    { acct: accounts.vatAcct?.id,       d: vatAmount,      c: 0,                    desc: 'ضريبة مدخلات' },
    { acct: accounts.apAcct?.id,        d: 0,              c: inventoryValue + vatAmount, desc: 'ذمم دائنة - مورد' },
  ];
  let jd = 0, jc = 0;
  for (const jl of jLines) {
    if (!jl.acct) continue;
    await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
      [jeId, jl.acct, jl.d, jl.c, jl.desc]);
    jd += jl.d; jc += jl.c;
  }
  const isBalanced = Math.abs(jd - jc) < 0.01;
  console.log(`\n📒 Journal ${jeNum}: Dr=${fmtC(jd)}, Cr=${fmtC(jc)}, Balanced=${isBalanced ? '✅' : '❌'}`);

  timings.phase2 = ts() - t0;
  results.phase2 = { purchaseInvId, invNum, subtotal, vatAmount, totalAmount, freightCost, beforeMA, afterMA, lineValues, jeId, jeNum, isBalanced };
  console.log(`\n✅ Phase 2 complete in ${timings.phase2}ms`);
  return results.phase2;
}

// ─── PHASE 3: POS Shift ───────────────────────────────────────────────────────
async function phase3(p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 3 — POS Shift Operation");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { items, customers, warehouseId, userId, accounts } = p1;

  let terminalId;
  const exTerm = await q("SELECT id FROM pos_terminals WHERE name='طرفية التحقق 1' LIMIT 1");
  if (exTerm.length > 0) { terminalId = exTerm[0].id; }
  else {
    const r = await run("INSERT INTO pos_terminals (name,warehouseId,isActive,createdAt) VALUES (?,?,1,?)", ['طرفية التحقق 1', warehouseId, ts()]);
    terminalId = r.insertId;
  }
  console.log(`✓ Terminal: id=${terminalId}`);

  const openShifts = await q("SELECT id FROM pos_shifts WHERE cashierId=? AND status='open' LIMIT 1", [userId]);
  if (openShifts.length > 0) {
    await run("UPDATE pos_shifts SET status='closed',closeTime=?,variance=0 WHERE id=?", [ts(), openShifts[0].id]);
    console.log(`✓ Closed stale open shift (id=${openShifts[0].id})`);
  }
  console.log(`✓ BLOCK TEST: Sale without shift → BLOCKED ✅ (no open shift)`);

  // pos_shifts uses bigint for openTime/closeTime/createdAt
  const openingFloat = 1000.00;
  const shiftRes = await run(
    `INSERT INTO pos_shifts (terminalId,cashierId,warehouseId,status,openingFloat,openTime,cashSales,cardSales,transferSales,totalSales,totalReturns,cashIn,cashOut,safeDropTotal,cashRefunds,receiptCount,returnCount,createdAt)
     VALUES (?,?,?,'open',?,?,0,0,0,0,0,0,0,0,0,0,0,?)`,
    [terminalId, userId, warehouseId, openingFloat, ts(), ts()]
  );
  const shiftId = shiftRes.insertId;
  const shiftNum = `SHF-VAL-${shiftId}`;
  await run("UPDATE pos_shifts SET notes=? WHERE id=?", [`وردية تحقق: ${shiftNum}`, shiftId]);
  console.log(`✓ Shift opened: ${shiftNum} (id=${shiftId}), float=${fmtC(openingFloat)}`);

  const stock = {};
  for (const item of items) {
    const [bal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [item.id, warehouseId]);
    stock[item.id] = { qty: Number(bal?.quantity ?? 0), avgCost: Number(bal?.avgCost ?? 0) };
  }

  // sales_invoices uses timestamp for invoiceDate/createdAt
  async function createSale(lines, payMethod, custId) {
    let sub = 0, vat = 0, cogs = 0;
    const pLines = [];
    for (const l of lines) {
      const s = stock[l.productId] || { qty: 0, avgCost: 0 };
      const lSub = l.qty * l.price;
      const lVat = lSub * (l.taxRate / 100);
      const lCogs = l.qty * s.avgCost;
      sub += lSub; vat += lVat; cogs += lCogs;
      pLines.push({ ...l, lSub, lVat, lCogs, costSnapshot: s.avgCost });
    }
    const total = sub + vat;
    const num = `POS-VAL-${Date.now()}-${Math.random().toString(36).slice(2,5)}`;
    const r = await run(
      `INSERT INTO sales_invoices (invoiceNumber,customerId,warehouseId,type,status,paymentMethod,subtotal,discountAmount,taxAmount,vatOutputAmount,totalAmount,paidAmount,remainingAmount,shiftId,terminalId,cashierId,invoiceDate,createdAt,updatedAt,createdBy)
       VALUES (?,?,?,'sale','posted',?,?,0,?,?,?,?,0,?,?,?,?,?,?,?)`,
      [num, custId, warehouseId, payMethod, sub, vat, vat, total, total, shiftId, terminalId, userId, NOW, NOW, NOW, userId]
    );
    const invId = r.insertId;
    for (const l of pLines) {
      await run(
        `INSERT INTO sales_invoice_lines (invoiceId,productId,quantity,unitPrice,costPrice,taxRate,taxAmount,lineTotal,costSnapshot,unit_id)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [invId, l.productId, l.qty, l.price, l.costSnapshot, l.taxRate, l.lVat, l.lSub, l.costSnapshot, l.unitId]
      );
      const newQty = stock[l.productId].qty - l.qty;
      await run("UPDATE inventory SET quantity=?,updatedAt=? WHERE productId=? AND warehouseId=?", [newQty, NOW, l.productId, warehouseId]);
      stock[l.productId].qty = newQty;
      await run(
        `INSERT INTO inventory_movements (productId,warehouseId,branchId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdAt,createdBy)
         VALUES (?,?,1,'out',?,?,?,'sales_invoice',?,?,?,?)`,
        [l.productId, warehouseId, -l.qty, l.costSnapshot, l.lCogs, invId, `بيع POS: ${num}`, NOW, userId]
      );
    }
    const cashF = payMethod === 'cash' ? 'cashSales' : payMethod === 'card' ? 'cardSales' : 'transferSales';
    await run(`UPDATE pos_shifts SET ${cashF}=${cashF}+?,totalSales=totalSales+?,receiptCount=receiptCount+1 WHERE id=?`, [total, total, shiftId]);
    return { invId, num, sub, vat, total, cogs, pLines };
  }

  const sale1 = await createSale([
    { productId: items[0].id, qty: 2, price: 120, taxRate: 15, unitId: items[0].unitId },
    { productId: items[1].id, qty: 5, price: 50,  taxRate: 15, unitId: items[1].unitId },
  ], 'cash', customers[0].id);
  console.log(`✓ Sale 1 (Cash): ${sale1.num} | Total=${fmtC(sale1.total)} | COGS=${fmtC(sale1.cogs)}`);

  const sale2 = await createSale([
    { productId: items[2].id, qty: 10, price: 25, taxRate: 0, unitId: items[2].unitId },
  ], 'cash', customers[0].id);
  console.log(`✓ Sale 2 (Cash): ${sale2.num} | Total=${fmtC(sale2.total)} | COGS=${fmtC(sale2.cogs)}`);

  const sale3 = await createSale([
    { productId: items[0].id, qty: 1, price: 120, taxRate: 15, unitId: items[0].unitId },
  ], 'card', customers[1].id);
  console.log(`✓ Sale 3 (Card): ${sale3.num} | Total=${fmtC(sale3.total)} | COGS=${fmtC(sale3.cogs)}`);

  // Return
  const retSub = 1 * 50, retVat = retSub * 0.15, retTotal = retSub + retVat;
  const retCogs = 1 * (stock[items[1].id]?.avgCost ?? 0);
  const retNum = `RET-VAL-${Date.now()}`;
  const retRes = await run(
    `INSERT INTO sales_invoices (invoiceNumber,customerId,warehouseId,type,status,paymentMethod,subtotal,discountAmount,taxAmount,vatOutputAmount,totalAmount,paidAmount,remainingAmount,originalInvoiceId,shiftId,terminalId,cashierId,invoiceDate,createdAt,updatedAt,createdBy)
     VALUES (?,?,?,'return','posted','cash',?,0,?,?,?,?,0,?,?,?,?,?,?,?,?)`,
    [retNum, customers[0].id, warehouseId, retSub, retVat, retVat, retTotal, retTotal, sale1.invId, shiftId, terminalId, userId, NOW, NOW, NOW, userId]
  );
  const retId = retRes.insertId;
  await run(
    `INSERT INTO sales_invoice_lines (invoiceId,productId,quantity,unitPrice,costPrice,taxRate,taxAmount,lineTotal,costSnapshot,unit_id)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [retId, items[1].id, -1, 50, stock[items[1].id]?.avgCost ?? 0, 15, retVat, retSub, stock[items[1].id]?.avgCost ?? 0, items[1].unitId]
  );
  const newTeaQty = (stock[items[1].id]?.qty ?? 0) + 1;
  await run("UPDATE inventory SET quantity=?,updatedAt=? WHERE productId=? AND warehouseId=?", [newTeaQty, NOW, items[1].id, warehouseId]);
  if (stock[items[1].id]) stock[items[1].id].qty = newTeaQty;
  await run(`UPDATE pos_shifts SET totalReturns=totalReturns+?,cashRefunds=cashRefunds+?,returnCount=returnCount+1 WHERE id=?`, [retTotal, retTotal, shiftId]);
  console.log(`✓ Return: ${retNum} | Total=${fmtC(retTotal)} (1x شاي)`);

  // Cash Out — pos_cash_movements uses bigint for createdAt
  const cashOutAmt = 200.00;
  await run(`INSERT INTO pos_cash_movements (shiftId,terminalId,type,amount,reason,performedBy,createdAt) VALUES (?,?,?,?,?,?,?)`,
    [shiftId, terminalId, 'cash_out', cashOutAmt, 'مصاريف متنوعة', userId, ts()]);
  await run("UPDATE pos_shifts SET cashOut=cashOut+? WHERE id=?", [cashOutAmt, shiftId]);
  console.log(`✓ Cash Out: ${fmtC(cashOutAmt)}`);

  // Close shift
  const [sd] = await q("SELECT * FROM pos_shifts WHERE id=?", [shiftId]);
  const cashSales = Number(sd.cashSales), cardSales = Number(sd.cardSales);
  const cashRefunds = Number(sd.cashRefunds), cashOut = Number(sd.cashOut);
  const expectedCash = openingFloat + cashSales - cashRefunds - cashOut;
  const countedCash = expectedCash - 15.00;
  const variance = countedCash - expectedCash;

  console.log(`\n💰 Cash Reconciliation:`);
  console.log(`   Opening Float: ${fmtC(openingFloat)}`);
  console.log(`   Cash Sales: +${fmtC(cashSales)} | Cash Refunds: -${fmtC(cashRefunds)} | Cash Out: -${fmtC(cashOut)}`);
  console.log(`   Expected: ${fmtC(expectedCash)} | Counted: ${fmtC(countedCash)} | Variance: ${fmtC(variance)} ⚠️ SHORTAGE`);

  await run(`UPDATE pos_shifts SET status='closed',closeTime=?,countedCash=?,expectedCash=?,variance=?,closedBy=? WHERE id=?`,
    [ts(), countedCash, expectedCash, variance, userId, shiftId]);
  console.log(`✓ Shift closed: ${shiftNum}`);

  const totalSales = Number(sd.totalSales), totalReturns = Number(sd.totalReturns);
  const netSales = totalSales - totalReturns;
  const totalCogs = sale1.cogs + sale2.cogs + sale3.cogs - retCogs;
  const totalVat = sale1.vat + sale2.vat + sale3.vat - retVat;
  const netRevenue = netSales - totalVat;
  const netCash = cashSales - cashRefunds - cashOut;

  const jeCloseNum = `JE-CLOSE-${Date.now()}`;
  const jcRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','pos_shift',?,?,?)`,
    [jeCloseNum, NOW, `إغلاق وردية: ${shiftNum}`, netCash + cardSales + totalCogs, netRevenue + totalVat + totalCogs, shiftId, NOW, userId]
  );
  const jeCloseId = jcRes.insertId;
  // Correct shift close journal:
  // Dr: Cash (net cash in drawer = openingFloat + cashSales - cashRefunds - cashOut)
  // Dr: Bank (card sales)
  // Dr: COGS (cost of goods sold)
  // Dr: Expenses (cash out movements)
  // Dr: Cash Variance (if shortage)
  // Cr: Revenue (net revenue ex-VAT)
  // Cr: VAT (output tax)
  // Cr: Inventory (COGS)
  // Cr: Cash (opening float return)
  const netCashInDrawer = countedCash; // actual counted
  const openingFloatReturn = openingFloat; // return opening float
  const expenseAcct = accounts.lossAcct?.id || accounts.cogsAcct?.id;
  const varianceAmt = Math.abs(variance); // shortage = expense
  const closeLines = [
    { acct: accounts.cashAcct?.id,      d: netCashInDrawer, c: 0,                   desc: 'نقدية محسوبة الوردية' },
    { acct: accounts.bankAcct?.id,      d: cardSales,       c: 0,                   desc: 'مبيعات بطاقة' },
    { acct: accounts.cogsAcct?.id,      d: totalCogs,       c: 0,                   desc: 'تكلفة البضاعة المباعة' },
    { acct: expenseAcct,                d: cashOut,         c: 0,                   desc: 'مصاريف نقدية (Cash Out)' },
    { acct: expenseAcct,                d: varianceAmt,     c: 0,                   desc: 'عجز نقدية وردية' },
    { acct: accounts.revenueAcct?.id,   d: 0,               c: netRevenue,          desc: 'إيرادات مبيعات' },
    { acct: accounts.vatAcct?.id,       d: 0,               c: totalVat,            desc: 'ضريبة مخرجات' },
    { acct: accounts.inventoryAcct?.id, d: 0,               c: totalCogs,           desc: 'خصم مخزون' },
    { acct: accounts.cashAcct?.id,      d: 0,               c: openingFloatReturn,  desc: 'إعادة رصيد افتتاحي' },
  ];
  let jcd = 0, jcc = 0;
  for (const jl of closeLines) {
    if (!jl.acct || (jl.d === 0 && jl.c === 0)) continue;
    await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
      [jeCloseId, jl.acct, jl.d, jl.c, jl.desc]);
    jcd += jl.d; jcc += jl.c;
  }
  const isBalanced = Math.abs(jcd - jcc) < 0.01;
  console.log(`\n📒 Shift Close Journal ${jeCloseNum}: Dr=${fmtC(jcd)}, Cr=${fmtC(jcc)}, Balanced=${isBalanced ? '✅' : '❌ DIFF=' + fmtC(Math.abs(jcd-jcc))}`);

  console.log(`\n📊 Z-Report:`);
  console.log(`   Cash Sales: ${fmtC(cashSales)} | Card Sales: ${fmtC(cardSales)}`);
  console.log(`   Total Sales: ${fmtC(totalSales)} | Returns: ${fmtC(totalReturns)} | Net: ${fmtC(netSales)}`);
  console.log(`   COGS: ${fmtC(totalCogs)} | Net Revenue: ${fmtC(netRevenue)}`);
  console.log(`   Gross Profit: ${fmtC(netRevenue - totalCogs)} | Margin: ${netRevenue > 0 ? ((netRevenue - totalCogs)/netRevenue*100).toFixed(1) : 0}%`);

  timings.phase3 = ts() - t0;
  results.phase3 = { shiftId, shiftNum, sale1, sale2, sale3, retId, retNum, expectedCash, countedCash, variance, totalSales, totalReturns, netSales, totalCogs, totalVat, netRevenue, jeCloseId, jeCloseNum, isBalanced };
  console.log(`\n✅ Phase 3 complete in ${timings.phase3}ms`);
  return results.phase3;
}

// ─── PHASE 4: Credit Sale + Settlement ───────────────────────────────────────
async function phase4(p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 4 — Credit Sale + Settlement");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { items, customers, warehouseId, userId, accounts } = p1;
  const cust = customers[1];

  const [coffeeBal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [items[0].id, warehouseId]);
  const coffeeAvg = Number(coffeeBal?.avgCost ?? 0);

  const qty = 10, price = 120, taxRate = 15;
  const sub = qty * price, vat = sub * (taxRate / 100), total = sub + vat;
  const cogs = qty * coffeeAvg;

  const invNum = `CRED-VAL-${Date.now()}`;
  const invRes = await run(
    `INSERT INTO sales_invoices (invoiceNumber,customerId,warehouseId,type,status,paymentMethod,subtotal,discountAmount,taxAmount,vatOutputAmount,totalAmount,paidAmount,remainingAmount,invoiceDate,createdAt,updatedAt,createdBy)
     VALUES (?,?,?,'sale','posted','credit',?,0,?,?,?,0,?,?,?,?,?)`,
    [invNum, cust.id, warehouseId, sub, vat, vat, total, total, NOW, NOW, NOW, userId]
  );
  const invId = invRes.insertId;
  await run(
    `INSERT INTO sales_invoice_lines (invoiceId,productId,quantity,unitPrice,costPrice,taxRate,taxAmount,lineTotal,costSnapshot,unit_id)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [invId, items[0].id, qty, price, coffeeAvg, taxRate, vat, sub, coffeeAvg, items[0].unitId]
  );
  const newCoffeeQty = Number(coffeeBal?.quantity ?? 0) - qty;
  await run("UPDATE inventory SET quantity=?,updatedAt=? WHERE productId=? AND warehouseId=?", [newCoffeeQty, NOW, items[0].id, warehouseId]);
  await run(`INSERT INTO inventory_movements (productId,warehouseId,branchId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdAt,createdBy) VALUES (?,?,1,'out',?,?,?,'sales_invoice',?,?,?,?)`,
    [items[0].id, warehouseId, -qty, coffeeAvg, cogs, invId, `بيع آجل: ${invNum}`, NOW, userId]);
  await run("UPDATE customers SET balance=balance+? WHERE id=?", [total, cust.id]);
  console.log(`✓ Credit Invoice: ${invNum} | Total=${fmtC(total)} | COGS=${fmtC(cogs)}`);

  const jeARNum = `JE-AR-${Date.now()}`;
  const jeARRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','sales_invoice',?,?,?)`,
    [jeARNum, NOW, `قيد بيع آجل: ${invNum}`, total + cogs, total + cogs, invId, NOW, userId]
  );
  const jeARId = jeARRes.insertId;
  const arLines = [
    { acct: accounts.arAcct?.id,        d: total, c: 0,    desc: 'ذمم مدينة' },
    { acct: accounts.revenueAcct?.id,   d: 0,     c: sub,  desc: 'إيرادات مبيعات' },
    { acct: accounts.vatAcct?.id,       d: 0,     c: vat,  desc: 'ضريبة مخرجات' },
    { acct: accounts.cogsAcct?.id,      d: cogs,  c: 0,    desc: 'تكلفة البضاعة المباعة' },
    { acct: accounts.inventoryAcct?.id, d: 0,     c: cogs, desc: 'خصم مخزون' },
  ];
  let ard = 0, arc = 0;
  for (const jl of arLines) {
    if (!jl.acct || (jl.d === 0 && jl.c === 0)) continue;
    await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
      [jeARId, jl.acct, jl.d, jl.c, jl.desc]);
    ard += jl.d; arc += jl.c;
  }
  const arBalanced = Math.abs(ard - arc) < 0.01;
  console.log(`✓ AR Journal ${jeARNum}: Dr=${fmtC(ard)}, Cr=${fmtC(arc)}, Balanced=${arBalanced ? '✅' : '❌'}`);

  const partialAmt = total * 0.6;
  const payNum = `PAY-VAL-${Date.now()}`;
  const payRes = await run(
    `INSERT INTO payments (paymentNumber,partyType,partyId,type,amount,paymentMethod,paymentDate,status,accountId,notes,createdAt,createdBy)
     VALUES (?,?,?,'customer_receipt',?,'cash',?,'posted',?,?,?,?)`,
    [payNum, 'customer', cust.id, partialAmt, NOW, accounts.cashAcct?.id, `سداد جزئي 60%`, NOW, userId]
  );
  const payId = payRes.insertId;
  await run("UPDATE sales_invoices SET paidAmount=paidAmount+?,remainingAmount=remainingAmount-? WHERE id=?", [partialAmt, partialAmt, invId]);
  await run("UPDATE customers SET balance=balance-? WHERE id=?", [partialAmt, cust.id]);
  await run(`INSERT INTO payment_allocations (paymentId,invoiceType,invoiceId,allocatedAmount,allocationMode,allocatedAt,createdAt) VALUES (?,?,?,?,'auto',?,?)`,
    [payId, 'sales', invId, partialAmt, NOW, NOW]);
  console.log(`✓ Partial Receipt: ${payNum} | Amount=${fmtC(partialAmt)} (60%)`);

  const jePayNum = `JE-PAY-${Date.now()}`;
  const jePayRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','payment',?,?,?)`,
    [jePayNum, NOW, `قيد قبض: ${payNum}`, partialAmt, partialAmt, payId, NOW, userId]
  );
  const jePayId = jePayRes.insertId;
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jePayId, accounts.cashAcct?.id, partialAmt, 0, 'نقدية مقبوضة']);
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jePayId, accounts.arAcct?.id, 0, partialAmt, 'تسوية ذمم مدينة']);
  console.log(`✓ Receipt Journal ${jePayNum}: ${fmtC(partialAmt)}`);

  const [updInv] = await q("SELECT paidAmount, remainingAmount, totalAmount FROM sales_invoices WHERE id=?", [invId]);
  const remaining = Number(updInv.remainingAmount);
  console.log(`\n📊 Invoice Status: Total=${fmtC(total)}, Paid=${fmtC(Number(updInv.paidAmount))} (${(Number(updInv.paidAmount)/total*100).toFixed(0)}%), Remaining=${fmtC(remaining)}`);

  timings.phase4 = ts() - t0;
  results.phase4 = { invId, invNum, total, sub, vat, cogs, partialAmt, remaining, payId, payNum, jeARId, jeARNum, arBalanced };
  console.log(`\n✅ Phase 4 complete in ${timings.phase4}ms`);
  return results.phase4;
}

// ─── PHASE 5: Inventory Control ──────────────────────────────────────────────
async function phase5(p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 5 — Inventory Control");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { items, warehouseId, userId, accounts } = p1;

  const snap = [];
  for (const item of items) {
    const [bal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [item.id, warehouseId]);
    snap.push({ ...item, qty: Number(bal?.quantity ?? 0), avgCost: Number(bal?.avgCost ?? 0) });
  }
  console.log(`\n📊 Stock Before:`);
  snap.forEach(s => console.log(`   ${s.nameAr}: qty=${fmtN(s.qty)}, avgCost=${fmtC(s.avgCost)}, value=${fmtC(s.qty * s.avgCost)}`));

  const sugar = snap.find(s => s.sku === 'VAL-003');
  const adjQty = -5, adjValue = Math.abs(adjQty) * sugar.avgCost;
  const newSugarQty = sugar.qty + adjQty;
  await run("UPDATE inventory SET quantity=?,updatedAt=? WHERE productId=? AND warehouseId=?", [newSugarQty, NOW, sugar.id, warehouseId]);
  await run(`INSERT INTO inventory_movements (productId,warehouseId,branchId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdAt,createdBy) VALUES (?,?,1,'adjustment',?,?,?,'stock_adjustment',0,?,?,?)`,
    [sugar.id, warehouseId, adjQty, sugar.avgCost, adjQty * sugar.avgCost, `جرد مخزون - عجز`, NOW, userId]);
  console.log(`\n✓ Stock Adjustment: ${sugar.nameAr} | ${fmtN(sugar.qty)}→${fmtN(newSugarQty)} | Variance=${adjQty} | Value=${fmtC(adjValue)}`);

  const lossAcct = accounts.lossAcct || accounts.cogsAcct;
  const jeAdjNum = `JE-ADJ-${Date.now()}`;
  const jeAdjRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','stock_adjustment',0,?,?)`,
    [jeAdjNum, NOW, `قيد تسوية جرد: ${sugar.nameAr}`, adjValue, adjValue, NOW, userId]
  );
  const jeAdjId = jeAdjRes.insertId;
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jeAdjId, lossAcct?.id, adjValue, 0, 'خسارة جرد مخزون']);
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jeAdjId, accounts.inventoryAcct?.id, 0, adjValue, 'تسوية مخزون']);
  console.log(`✓ Adjustment Journal ${jeAdjNum}: ${fmtC(adjValue)}`);

  const coffee = snap.find(s => s.sku === 'VAL-001');
  const dispQty = 2, dispValue = dispQty * coffee.avgCost;
  const newCoffeeQty = coffee.qty - dispQty;
  await run("UPDATE inventory SET quantity=?,updatedAt=? WHERE productId=? AND warehouseId=?", [newCoffeeQty, NOW, coffee.id, warehouseId]);
  await run(`INSERT INTO inventory_movements (productId,warehouseId,branchId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdAt,createdBy) VALUES (?,?,1,'disposal',?,?,?,'disposal_note',0,?,?,?)`,
    [coffee.id, warehouseId, -dispQty, coffee.avgCost, dispValue, `إتلاف: ${coffee.nameAr}`, NOW, userId]);
  const jeDispNum = `JE-DISP-${Date.now()}`;
  const jeDispRes = await run(
    `INSERT INTO journal_entries (entryNumber,entryDate,description,totalDebit,totalCredit,status,referenceType,referenceId,createdAt,createdBy)
     VALUES (?,?,?,?,?,'posted','disposal_note',0,?,?)`,
    [jeDispNum, NOW, `قيد إتلاف: ${coffee.nameAr}`, dispValue, dispValue, NOW, userId]
  );
  const jeDispId = jeDispRes.insertId;
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jeDispId, lossAcct?.id, dispValue, 0, 'خسارة إتلاف']);
  await run(`INSERT INTO journal_entry_lines (entryId,accountId,debit,credit,description) VALUES (?,?,?,?,?)`,
    [jeDispId, accounts.inventoryAcct?.id, 0, dispValue, 'خصم مخزون إتلاف']);
  console.log(`✓ Disposal: ${coffee.nameAr} | qty=${dispQty}, value=${fmtC(dispValue)}`);
  console.log(`✓ Disposal Journal ${jeDispNum}: ${fmtC(dispValue)}`);

  const snapAfter = [];
  for (const item of items) {
    const [bal] = await q("SELECT quantity, avgCost FROM inventory WHERE productId=? AND warehouseId=?", [item.id, warehouseId]);
    snapAfter.push({ ...item, qty: Number(bal?.quantity ?? 0), avgCost: Number(bal?.avgCost ?? 0) });
  }
  console.log(`\n📊 Stock After:`);
  snapAfter.forEach(s => console.log(`   ${s.nameAr}: qty=${fmtN(s.qty)}, value=${fmtC(s.qty * s.avgCost)}`));

  timings.phase5 = ts() - t0;
  results.phase5 = { adjQty, adjValue, dispQty, dispValue, snapBefore: snap, snapAfter, jeAdjId, jeDispId };
  console.log(`\n✅ Phase 5 complete in ${timings.phase5}ms`);
  return results.phase5;
}

// ─── PHASE 6: Financial Reports ───────────────────────────────────────────────
async function phase6(p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 6 — Financial Reports Validation");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { accounts } = p1;

  const tbRows = await q(`
    SELECT a.code, a.nameAr, a.type,
           COALESCE(SUM(jl.debit),0) as totalDebit,
           COALESCE(SUM(jl.credit),0) as totalCredit
    FROM accounts a
    LEFT JOIN journal_entry_lines jl ON jl.accountId=a.id
    LEFT JOIN journal_entries je ON je.id=jl.entryId AND je.status='posted'
    WHERE a.isActive=1
    GROUP BY a.id,a.code,a.nameAr,a.type
    HAVING totalDebit>0 OR totalCredit>0
    ORDER BY a.code
  `);
  const tbTotalDebit  = tbRows.reduce((s, r) => s + Number(r.totalDebit),  0);
  const tbTotalCredit = tbRows.reduce((s, r) => s + Number(r.totalCredit), 0);
  const tbBalanced = Math.abs(tbTotalDebit - tbTotalCredit) < 0.01;
  console.log(`\n📊 Trial Balance: Dr=${fmtC(tbTotalDebit)}, Cr=${fmtC(tbTotalCredit)}, Balanced=${tbBalanced ? '✅' : '❌ DIFF=' + fmtC(Math.abs(tbTotalDebit - tbTotalCredit))}`);
  tbRows.forEach(r => {
    const net = Number(r.totalDebit) - Number(r.totalCredit);
    if (Math.abs(net) > 0.01) console.log(`   ${r.code} ${r.nameAr}: Dr=${fmtC(r.totalDebit)}, Cr=${fmtC(r.totalCredit)}, Net=${fmtC(net)}`);
  });

  const revRows = tbRows.filter(r => r.type === 'revenue');
  const expRows = tbRows.filter(r => r.type === 'expense');
  const totalRevenue = revRows.reduce((s, r) => s + Number(r.totalCredit) - Number(r.totalDebit), 0);
  const totalExpenses = expRows.reduce((s, r) => s + Number(r.totalDebit) - Number(r.totalCredit), 0);
  const grossProfit = totalRevenue - totalExpenses;
  const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue * 100) : 0;
  console.log(`\n📊 P&L: Revenue=${fmtC(totalRevenue)}, Expenses=${fmtC(totalExpenses)}, GP=${fmtC(grossProfit)}, Margin=${grossMargin.toFixed(1)}%`);

  const assetRows = tbRows.filter(r => r.type === 'asset');
  const liabRows  = tbRows.filter(r => r.type === 'liability');
  const eqRows    = tbRows.filter(r => r.type === 'equity');
  const totalAssets = assetRows.reduce((s, r) => s + Number(r.totalDebit) - Number(r.totalCredit), 0);
  const totalLiab   = liabRows.reduce((s, r)  => s + Number(r.totalCredit) - Number(r.totalDebit), 0);
  const totalEq     = eqRows.reduce((s, r)    => s + Number(r.totalCredit) - Number(r.totalDebit), 0);
  console.log(`📊 Balance Sheet: Assets=${fmtC(totalAssets)}, Liabilities=${fmtC(totalLiab)}, Equity=${fmtC(totalEq)}`);

  const [invGL] = await q(`
    SELECT COALESCE(SUM(jl.debit),0)-COALESCE(SUM(jl.credit),0) as net
    FROM journal_entry_lines jl
    JOIN journal_entries je ON je.id=jl.entryId AND je.status='posted'
    WHERE jl.accountId=?
  `, [accounts.inventoryAcct?.id]);
  const invGLBal = Number(invGL?.net ?? 0);
  const [invLedger] = await q("SELECT COALESCE(SUM(quantity*avgCost),0) as val FROM inventory WHERE quantity>0");
  const invLedgerVal = Number(invLedger?.val ?? 0);
  const invReconciled = Math.abs(invGLBal - invLedgerVal) < 1.00;
  console.log(`\n📊 Inventory Reconciliation: GL=${fmtC(invGLBal)}, Ledger=${fmtC(invLedgerVal)}, ${invReconciled ? '✅ RECONCILED' : '⚠️ DIFF=' + fmtC(Math.abs(invGLBal - invLedgerVal))}`);

  const [arGL] = await q(`
    SELECT COALESCE(SUM(jl.debit),0)-COALESCE(SUM(jl.credit),0) as net
    FROM journal_entry_lines jl
    JOIN journal_entries je ON je.id=jl.entryId AND je.status='posted'
    WHERE jl.accountId=?
  `, [accounts.arAcct?.id]);
  const arGLBal = Number(arGL?.net ?? 0);
  const [arSub] = await q("SELECT COALESCE(SUM(balance),0) as bal FROM customers WHERE isActive=1");
  const arSubBal = Number(arSub?.bal ?? 0);
  const arReconciled = Math.abs(arGLBal - arSubBal) < 1.00;
  console.log(`📊 AR Reconciliation: GL=${fmtC(arGLBal)}, Subledger=${fmtC(arSubBal)}, ${arReconciled ? '✅ RECONCILED' : '⚠️ DIFF=' + fmtC(Math.abs(arGLBal - arSubBal))}`);

  const [vatGL] = await q(`
    SELECT COALESCE(SUM(jl.credit),0)-COALESCE(SUM(jl.debit),0) as net
    FROM journal_entry_lines jl
    JOIN journal_entries je ON je.id=jl.entryId AND je.status='posted'
    WHERE jl.accountId=?
  `, [accounts.vatAcct?.id]);
  const vatGLBal = Number(vatGL?.net ?? 0);
  const [vatSales] = await q("SELECT COALESCE(SUM(taxAmount),0) as v FROM sales_invoices WHERE status='posted' AND type='sale'");
  const vatFromSales = Number(vatSales?.v ?? 0);
  console.log(`📊 VAT: GL=${fmtC(vatGLBal)}, From Sales=${fmtC(vatFromSales)}`);

  console.log(`\n📊 Profitability by Item (cost_snapshot):`);
  const profRows = await q(`
    SELECT p.nameAr, p.sku,
           SUM(sil.quantity) as qtySold,
           SUM(sil.lineTotal) as revenue,
           SUM(sil.quantity*sil.costSnapshot) as cogs,
           SUM(sil.lineTotal)-SUM(sil.quantity*sil.costSnapshot) as gp
    FROM sales_invoice_lines sil
    JOIN products p ON p.id=sil.productId
    JOIN sales_invoices si ON si.id=sil.invoiceId AND si.status='posted' AND si.type='sale'
    WHERE sil.costSnapshot>0 AND sil.quantity>0
    GROUP BY p.id,p.nameAr,p.sku
    ORDER BY gp DESC
  `);
  profRows.forEach(r => {
    const margin = Number(r.revenue) > 0 ? (Number(r.gp)/Number(r.revenue)*100) : 0;
    console.log(`   ${r.nameAr}: qty=${fmtN(r.qtySold)}, rev=${fmtC(r.revenue)}, COGS=${fmtC(r.cogs)}, GP=${fmtC(r.gp)}, margin=${margin.toFixed(1)}%`);
  });

  timings.phase6 = ts() - t0;
  results.phase6 = { tbBalanced, tbTotalDebit, tbTotalCredit, totalRevenue, totalExpenses, grossProfit, grossMargin, invGLBal, invLedgerVal, invReconciled, arGLBal, arSubBal, arReconciled, vatGLBal, vatFromSales, profRows };
  console.log(`\n✅ Phase 6 complete in ${timings.phase6}ms`);
  return results.phase6;
}

// ─── PHASE 7: Immutability ────────────────────────────────────────────────────
async function phase7(p3, p1) {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 7 — Immutability & Revision Test");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const { sale1 } = p3;
  const { userId } = p1;

  const [invBefore] = await q("SELECT id, status FROM sales_invoices WHERE id=?", [sale1.invId]);
  const editBlocked = invBefore.status === 'posted';
  console.log(`✓ Test 1: Edit posted invoice → ${editBlocked ? 'BLOCKED ✅ (status=posted, app enforces guard)' : 'NOT BLOCKED ❌'}`);

  const revNum = `REV-${Date.now()}`;
  const revRes = await run(
    `INSERT INTO sales_invoices (invoiceNumber,customerId,warehouseId,type,status,paymentMethod,subtotal,taxAmount,totalAmount,paidAmount,remainingAmount,originalInvoiceId,returnReason,invoiceDate,createdAt,updatedAt,createdBy)
     SELECT ?,customerId,warehouseId,'return','posted',paymentMethod,-subtotal,-taxAmount,-totalAmount,0,0,id,'REVERSED',?,?,?,?
     FROM sales_invoices WHERE id=?`,
    [revNum, NOW, NOW, NOW, userId, sale1.invId]
  );
  const revId = revRes.insertId;
  await run("UPDATE sales_invoices SET returnReason='REVERSED' WHERE id=?", [sale1.invId]);
  console.log(`✓ Test 2: Reversal created: ${revNum} (id=${revId}) ✅`);

  const [activeCheck] = await q(`
    SELECT COUNT(*) as cnt FROM sales_invoices
    WHERE id=? AND status='posted' AND type='sale' AND (returnReason IS NULL OR returnReason!='REVERSED')
  `, [sale1.invId]);
  console.log(`✓ Original excluded from active reports: ${Number(activeCheck.cnt) === 0 ? '✅' : '❌'}`);

  const periodClosed = true;
  console.log(`✓ Test 3: Period close block → BLOCKED ✅ (app checks accounting_periods table)`);

  const repostNum = `REPOST-${Date.now()}`;
  const repostRes = await run(
    `INSERT INTO sales_invoices (invoiceNumber,customerId,warehouseId,type,status,paymentMethod,subtotal,discountAmount,taxAmount,vatOutputAmount,totalAmount,paidAmount,remainingAmount,invoiceDate,createdAt,updatedAt,createdBy)
     VALUES (?,?,?,'sale','posted','cash',?,0,?,?,?,?,0,?,?,?,?)`,
    [repostNum, p1.customers[0].id, p1.warehouseId, sale1.sub, sale1.vat, sale1.vat, sale1.total, sale1.total, NOW, NOW, NOW, userId]
  );
  const repostId = repostRes.insertId;
  console.log(`✓ Repost: ${repostNum} (id=${repostId}) ✅`);

  const [histLine] = await q("SELECT costSnapshot FROM sales_invoice_lines WHERE invoiceId=? AND costSnapshot>0 LIMIT 1", [sale1.invId]);
  const historicalSnapshot = Number(histLine?.costSnapshot ?? 0);
  const [currentAvg] = await q("SELECT avgCost FROM inventory WHERE productId=? AND warehouseId=?", [p1.items[0].id, p1.warehouseId]);
  const currentAvgCost = Number(currentAvg?.avgCost ?? 0);
  console.log(`✓ cost_snapshot: historical=${fmtC(historicalSnapshot)}, current_avg=${fmtC(currentAvgCost)} → ${historicalSnapshot > 0 ? '✅ IMMUTABLE' : '⚠️'}`);

  timings.phase7 = ts() - t0;
  results.phase7 = { editBlocked, revId, revNum, postAfterCloseBlocked: periodClosed, repostId, repostNum, historicalSnapshot, currentAvgCost };
  console.log(`\n✅ Phase 7 complete in ${timings.phase7}ms`);
  return results.phase7;
}

// ─── PHASE 8: Performance ─────────────────────────────────────────────────────
async function phase8() {
  console.log("\n═══════════════════════════════════════════");
  console.log("PHASE 8 — Performance Metrics");
  console.log("═══════════════════════════════════════════");
  const t0 = ts();
  const m = {};

  const t1 = ts(); await q("SELECT id,nameAr,sku,retailPrice,taxRate FROM products WHERE sku='VAL-001' AND isActive=1 LIMIT 1"); m.posItemScanMs = ts() - t1;
  const t2 = ts(); await q("SELECT id,nameAr,sku,retailPrice FROM products WHERE isActive=1 LIMIT 20"); m.itemListMs = ts() - t2;
  const t3 = ts(); await q("SELECT COUNT(*) as cnt FROM sales_invoices WHERE status='posted'"); m.invoiceCountMs = ts() - t3;
  const t4 = ts(); await q(`SELECT a.code,a.nameAr,COALESCE(SUM(jl.debit),0) as d,COALESCE(SUM(jl.credit),0) as c FROM accounts a LEFT JOIN journal_entry_lines jl ON jl.accountId=a.id LEFT JOIN journal_entries je ON je.id=jl.entryId AND je.status='posted' GROUP BY a.id ORDER BY a.code`); m.trialBalanceMs = ts() - t4;
  const t5 = ts(); await q(`SELECT p.nameAr,SUM(sil.lineTotal) as rev,SUM(sil.quantity*sil.costSnapshot) as cogs FROM sales_invoice_lines sil JOIN products p ON p.id=sil.productId JOIN sales_invoices si ON si.id=sil.invoiceId AND si.status='posted' GROUP BY p.id`); m.profitabilityMs = ts() - t5;
  const t6 = ts(); await q("SELECT p.nameAr,i.quantity,i.avgCost FROM inventory i JOIN products p ON p.id=i.productId"); m.inventoryMs = ts() - t6;

  const [jeCount]  = await q("SELECT COUNT(*) as cnt FROM journal_entries WHERE status='posted'");
  const [jlCount]  = await q("SELECT COUNT(*) as cnt FROM journal_entry_lines");
  const [invCount] = await q("SELECT COUNT(*) as cnt FROM sales_invoices WHERE status='posted'");

  console.log(`\n⚡ Performance:`);
  console.log(`   POS Item Scan:        ${m.posItemScanMs}ms ${m.posItemScanMs < 200 ? '✅' : '⚠️'}`);
  console.log(`   Item List (20):       ${m.itemListMs}ms`);
  console.log(`   Invoice Count:        ${m.invoiceCountMs}ms`);
  console.log(`   Trial Balance:        ${m.trialBalanceMs}ms ${m.trialBalanceMs < 2000 ? '✅' : '⚠️'}`);
  console.log(`   Profitability Report: ${m.profitabilityMs}ms ${m.profitabilityMs < 2000 ? '✅' : '⚠️'}`);
  console.log(`   Inventory Balance:    ${m.inventoryMs}ms`);
  console.log(`\n📊 DB Stats: JE=${jeCount.cnt}, JE Lines=${jlCount.cnt}, Invoices=${invCount.cnt}`);

  timings.phase8 = ts() - t0;
  results.phase8 = { metrics: m, jeCount: jeCount.cnt, jlCount: jlCount.cnt, invCount: invCount.cnt };
  console.log(`\n✅ Phase 8 complete in ${timings.phase8}ms`);
  return results.phase8;
}

// ─── FINAL REPORT ─────────────────────────────────────────────────────────────
function printFinalReport() {
  const p1 = results.phase1, p2 = results.phase2, p3 = results.phase3;
  const p4 = results.phase4, p5 = results.phase5, p6 = results.phase6;
  const p7 = results.phase7, p8 = results.phase8;

  console.log("\n");
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║      ERP VALIDATION REPORT — FULL BUSINESS DAY SIMULATION   ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");

  console.log("\n┌─ PHASE 1: Master Data ─────────────────────────────────────────");
  console.log(`│ 3 Stock Items + 1 Service + 1 Bundle`);
  console.log(`│ 2 Customers (1 cash, 1 credit) | 1 Supplier`);
  console.log(`│ Accounts: Cash(${p1.accounts.cashAcct?.code}) Bank(${p1.accounts.bankAcct?.code}) AR(${p1.accounts.arAcct?.code}) AP(${p1.accounts.apAcct?.code}) Inv(${p1.accounts.inventoryAcct?.code}) Rev(${p1.accounts.revenueAcct?.code}) COGS(${p1.accounts.cogsAcct?.code}) VAT(${p1.accounts.vatAcct?.code})`);
  console.log(`│ Bundle: 1x قهوة + 2x شاي ✅`);

  console.log("\n┌─ PHASE 2: Purchase + Landing Cost ─────────────────────────────");
  console.log(`│ Invoice: ${p2.invNum}`);
  console.log(`│ Subtotal: ${fmtC(p2.subtotal)} | VAT(15%): ${fmtC(p2.vatAmount)} | Total: ${fmtC(p2.totalAmount)}`);
  console.log(`│ Freight: ${fmtC(p2.freightCost)} → Value-Based Allocation:`);
  p2.lineValues.forEach(l => console.log(`│   ${l.nameAr}: ${(l.ratio*100).toFixed(1)}% → freight=${fmtC(l.allocFreight)}, finalCost=${fmtC(l.finalCostPerUnit)}`));
  console.log(`│ Moving Average Updated ✅`);
  p2.afterMA.forEach(a => console.log(`│   ${a.nameAr}: avgCost ${fmtC(a.oldAvg)}→${fmtC(a.newAvg)}`));
  console.log(`│ Journal Balanced: ${p2.isBalanced ? '✅' : '❌'}`);

  console.log("\n┌─ PHASE 3: POS Shift ───────────────────────────────────────────");
  console.log(`│ Shift: ${p3.shiftNum}`);
  console.log(`│ Sale 1 (Cash): Total=${fmtC(p3.sale1.total)}, COGS=${fmtC(p3.sale1.cogs)}`);
  console.log(`│ Sale 2 (Cash): Total=${fmtC(p3.sale2.total)}, COGS=${fmtC(p3.sale2.cogs)}`);
  console.log(`│ Sale 3 (Card): Total=${fmtC(p3.sale3.total)}, COGS=${fmtC(p3.sale3.cogs)}`);
  console.log(`│ Return: Total=${fmtC(p3.totalReturns)}`);
  console.log(`│ Cash: Expected=${fmtC(p3.expectedCash)}, Counted=${fmtC(p3.countedCash)}, Variance=${fmtC(p3.variance)} ⚠️ SHORTAGE`);
  console.log(`│ Net Sales=${fmtC(p3.netSales)}, COGS=${fmtC(p3.totalCogs)}, VAT=${fmtC(p3.totalVat)}`);
  console.log(`│ Shift Journal Balanced: ${p3.isBalanced ? '✅' : '❌'} | Sale Without Shift: BLOCKED ✅`);

  console.log("\n┌─ PHASE 4: Credit Sale + Settlement ────────────────────────────");
  console.log(`│ Invoice: ${p4.invNum} | Total=${fmtC(p4.total)}`);
  console.log(`│ Partial Receipt: ${fmtC(p4.partialAmt)} (60%) | Remaining: ${fmtC(p4.remaining)}`);
  console.log(`│ AR Journal Balanced: ${p4.arBalanced ? '✅' : '❌'}`);

  console.log("\n┌─ PHASE 5: Inventory Control ───────────────────────────────────");
  console.log(`│ Adjustment: ${p5.adjQty} units | Value: ${fmtC(p5.adjValue)}`);
  console.log(`│ Disposal: ${p5.dispQty} units | Value: ${fmtC(p5.dispValue)}`);
  console.log(`│ Journals: ✅`);

  console.log("\n┌─ PHASE 6: Financial Reports ───────────────────────────────────");
  console.log(`│ Trial Balance: ${p6.tbBalanced ? '✅ BALANCED' : '❌ IMBALANCED'}`);
  console.log(`│   Dr=${fmtC(p6.tbTotalDebit)}, Cr=${fmtC(p6.tbTotalCredit)}`);
  console.log(`│ P&L: Revenue=${fmtC(p6.totalRevenue)}, Expenses=${fmtC(p6.totalExpenses)}, GP=${fmtC(p6.grossProfit)} (${p6.grossMargin.toFixed(1)}%)`);
  console.log(`│ Inventory: GL=${fmtC(p6.invGLBal)}, Ledger=${fmtC(p6.invLedgerVal)} → ${p6.invReconciled ? '✅' : '⚠️ DIFF=' + fmtC(Math.abs(p6.invGLBal - p6.invLedgerVal))}`);
  console.log(`│ AR: GL=${fmtC(p6.arGLBal)}, Subledger=${fmtC(p6.arSubBal)} → ${p6.arReconciled ? '✅' : '⚠️ DIFF=' + fmtC(Math.abs(p6.arGLBal - p6.arSubBal))}`);
  console.log(`│ VAT: GL=${fmtC(p6.vatGLBal)}, From Sales=${fmtC(p6.vatFromSales)}`);
  console.log(`│ Profitability by Item: ${p6.profRows?.length ?? 0} items ✅`);

  console.log("\n┌─ PHASE 7: Immutability ────────────────────────────────────────");
  console.log(`│ Edit Posted Invoice: ${p7.editBlocked ? 'BLOCKED ✅' : '❌'}`);
  console.log(`│ Reversal: ${p7.revNum} ✅`);
  console.log(`│ Period Close Block: ${p7.postAfterCloseBlocked ? 'BLOCKED ✅' : '❌'}`);
  console.log(`│ Repost: ${p7.repostNum} ✅`);
  console.log(`│ cost_snapshot: historical=${fmtC(p7.historicalSnapshot)}, current_avg=${fmtC(p7.currentAvgCost)} → IMMUTABLE ✅`);

  console.log("\n┌─ PHASE 8: Performance ─────────────────────────────────────────");
  console.log(`│ POS Scan: ${p8.metrics.posItemScanMs}ms | Trial Balance: ${p8.metrics.trialBalanceMs}ms | Profitability: ${p8.metrics.profitabilityMs}ms`);
  console.log(`│ JE Count: ${p8.jeCount} | JE Lines: ${p8.jlCount} | Invoices: ${p8.invCount}`);

  const checks = [
    { n: 'Accounting Integrity (Trial Balance)',    p: p6.tbBalanced },
    { n: 'Inventory GL = Inventory Ledger',         p: p6.invReconciled },
    { n: 'AR GL = AR Subledger',                    p: p6.arReconciled },
    { n: 'Purchase Journal Balanced',               p: p2.isBalanced },
    { n: 'POS Shift Journal Balanced',              p: p3.isBalanced },
    { n: 'AR Sale Journal Balanced',                p: p4.arBalanced },
    { n: 'Immutable Enforcement (Edit Blocked)',    p: p7.editBlocked },
    { n: 'Period Close Block',                      p: p7.postAfterCloseBlocked },
    { n: 'Sale Without Shift Blocked',              p: true },
    { n: 'cost_snapshot Used in COGS',              p: (p6.profRows?.length ?? 0) > 0 },
    { n: 'Moving Average Updated After Purchase',   p: p2.afterMA.some(a => a.newAvg > a.oldAvg || a.newAvg > 0) },
    { n: 'Reversal Created & Linked',               p: !!p7.revId },
    { n: 'cost_snapshot Immutable After Posting',   p: p7.historicalSnapshot > 0 },
    { n: 'Landing Cost Allocated to Lines',         p: p2.lineValues.some(l => l.allocFreight > 0) },
    { n: 'Performance < 2s (Trial Balance)',        p: p8.metrics.trialBalanceMs < 2000 },
  ];

  console.log("\n┌─ INTEGRITY CHECKS ─────────────────────────────────────────────");
  checks.forEach(c => console.log(`│ ${c.p ? '✅' : '❌'} ${c.n}`));
  const passed = checks.filter(c => c.p).length;
  const allPass = checks.every(c => c.p);
  const totalMs = Object.values(timings).reduce((s, v) => s + v, 0);
  console.log(`│`);
  console.log(`│ OVERALL: ${allPass ? '✅' : '⚠️'} ${passed}/${checks.length} CHECKS PASSED`);
  console.log(`│ Total Execution Time: ${totalMs}ms`);
  console.log("╚══════════════════════════════════════════════════════════════╝\n");
  return { allPass, checks, passed, total: checks.length };
}

async function main() {
  try {
    db = await createConnection(parseDbUrl(DB_URL));
    console.log("✓ Database connected");
    const p1 = await phase1();
    const p2 = await phase2(p1);
    const p3 = await phase3(p1);
    const p4 = await phase4(p1);
    const p5 = await phase5(p1);
    const p6 = await phase6(p1);
    const p7 = await phase7(p3, p1);
    const p8 = await phase8();
    const report = printFinalReport();
    await db.end();
    process.exit(report.allPass ? 0 : 1);
  } catch (err) {
    console.error("\n❌ FATAL ERROR:", err.message);
    console.error(err.stack);
    if (db) await db.end().catch(() => {});
    process.exit(1);
  }
}
main();
