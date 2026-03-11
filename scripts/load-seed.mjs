/**
 * Enterprise Load Test — Phase 1: Bulk Data Seed
 * Inserts: 100 customers, 500 products, 500 sales invoices,
 *          2000 inventory movements, 500 journal entries, 200 payments
 */
import mysql from 'mysql2/promise';
import { randomInt, randomBytes } from 'crypto';

const DB_URL = process.env.DATABASE_URL;
const WAREHOUSE_ID = 1;
const CAT_IDS = [1, 2, 3, 4];
const UNIT_IDS = [1, 2, 3, 4, 5];
// Account IDs
const ACC_CASH = 3;       // 1101 الصندوق
const ACC_BANK = 4;       // 1102 البنك
const ACC_AR = 5;         // 1103 ذمم مدينة
const ACC_INV = 6;        // 1104 المخزون
const ACC_REVENUE = 20;   // 4101 إيرادات المبيعات
const ACC_COGS = 23;      // 5101 تكلفة البضاعة المباعة
const ACC_AP = 13;        // 2101 ذمم دائنة موردين
const ACC_VAT = 14;       // 2102 ضريبة القيمة المضافة

const ARABIC_NAMES = [
  'أحمد','محمد','علي','خالد','سعد','فيصل','عبدالله','عمر','يوسف','إبراهيم',
  'نورة','سارة','ريم','هند','لمى','منى','دينا','رنا','سلمى','أميرة',
  'عبدالرحمن','عبدالعزيز','سلطان','تركي','بندر','ماجد','وليد','راشد','ناصر','جاسم'
];
const CITIES = ['الرياض','جدة','مكة','المدينة','الدمام','الخبر','أبها','تبوك','حائل','نجران'];
const PRODUCT_NAMES = [
  'لابتوب','جوال','تلفاز','ثلاجة','غسالة','مكيف','طابعة','شاشة','لوحة مفاتيح','فأرة',
  'سماعات','كاميرا','راوتر','شاحن','بطارية','قميص','بنطلون','حذاء','حقيبة','ساعة',
  'أرز','سكر','زيت','دقيق','شاي','قهوة','عصير','مياه','حليب','جبن',
  'دفتر','قلم','مقص','مسطرة','ممحاة','كتاب','ملف','طابعة ليزر','حبر','ورق',
  'كرسي','مكتب','خزانة','رف','سرير','مرتبة','وسادة','ستارة','سجادة','مرآة'
];

function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function pick(arr) { return arr[rand(0, arr.length - 1)]; }
function randFloat(min, max, dec=2) { return parseFloat((Math.random() * (max - min) + min).toFixed(dec)); }
function randDate(daysBack=365) {
  const d = new Date();
  d.setDate(d.getDate() - rand(0, daysBack));
  return d.toISOString().slice(0, 19).replace('T', ' ');
}
function padNum(n, len=6) { return String(n).padStart(len, '0'); }

async function main() {
  const conn = await mysql.createPool({
    uri: DB_URL,
    connectionLimit: 10,
    waitForConnections: true
  });

  console.log('=== Phase 1: Bulk Data Seed ===');
  const startAll = Date.now();

  // ── 1. Customers (100) ──────────────────────────────────────────────────────
  console.log('\n[1/6] Inserting 100 customers...');
  const t1 = Date.now();
  const custValues = [];
  const seedTs = Date.now();
  for (let i = 1; i <= 100; i++) {
    const name = `${pick(ARABIC_NAMES)} ${pick(ARABIC_NAMES)}`;
    const city = pick(CITIES);
    const code = `CL-${String(seedTs).slice(-6)}-${padNum(i,3)}`;
    const credit = pick([5000, 10000, 20000, 50000, 100000]);
    const terms = pick([0, 30, 60, 90]);
    custValues.push(`(${mysql.escape(code)}, ${mysql.escape(name)}, NULL, '05${padNum(rand(10000000,99999999),8)}', NULL, NULL, ${mysql.escape(city + '، المملكة العربية السعودية')}, NULL, ${credit}, ${terms}, 0, 1, NOW(), NOW(), ${terms})`);
  }
  await conn.query(`INSERT INTO customers (code,nameAr,nameEn,phone,phone2,email,address,taxNumber,creditLimit,paymentTerms,balance,isActive,createdAt,updatedAt,paymentTermsDays) VALUES ${custValues.join(',')}`);
  const [custRows] = await conn.query('SELECT id FROM customers ORDER BY id DESC LIMIT 100');
  const custIds = custRows.map(r => r.id);
  console.log(`  ✓ 100 customers inserted in ${Date.now()-t1}ms`);

  // ── 2. Products (500) ──────────────────────────────────────────────────────
  console.log('\n[2/6] Inserting 500 products...');
  const t2 = Date.now();
  const seedTs2 = Date.now();
  const prodValues = [];
  for (let i = 1; i <= 500; i++) {
    const baseName = pick(PRODUCT_NAMES);
    const nameAr = `${baseName} ${i}`;
    const code = `PL-${String(seedTs2).slice(-6)}-${padNum(i,3)}`;
    const barcode = `6${padNum(rand(100000000000, 999999999999), 12)}`;
    const catId = pick(CAT_IDS);
    const unitId = pick(UNIT_IDS);
    const cost = randFloat(10, 500);
    const retail = parseFloat((cost * randFloat(1.15, 1.5)).toFixed(2));
    const wholesale = parseFloat((cost * randFloat(1.08, 1.2)).toFixed(2));
    const minPrice = parseFloat((cost * 1.02).toFixed(2));
    const taxRate = pick([0, 15]);
    const minStock = rand(5, 20);
    prodValues.push(`(${mysql.escape(code)}, ${mysql.escape(barcode)}, ${mysql.escape(nameAr)}, NULL, ${catId}, ${unitId}, ${cost}, ${retail}, ${wholesale}, ${minPrice}, ${taxRate}, ${minStock}, ${minStock*10}, NULL, 1, 1, NOW(), NOW())`);
  }
  // Insert in batches of 100
  for (let b = 0; b < 5; b++) {
    const batch = prodValues.slice(b*100, (b+1)*100);
    await conn.query(`INSERT INTO products (code,barcode,nameAr,nameEn,categoryId,unitId,costPrice,retailPrice,wholesalePrice,minPrice,taxRate,minStock,maxStock,description,isActive,trackInventory,createdAt,updatedAt) VALUES ${batch.join(',')}`);
  }
  const [prodRows] = await conn.query('SELECT id,costPrice,retailPrice,taxRate FROM products ORDER BY id DESC LIMIT 500');
  const products = prodRows.map(r => ({ id: r.id, cost: parseFloat(r.costPrice), retail: parseFloat(r.retailPrice), tax: r.taxRate }));
  console.log(`  ✓ 500 products inserted in ${Date.now()-t2}ms`);

  // Initialize inventory for new products
  const invValues = products.map(p => `(${p.id}, ${WAREHOUSE_ID}, ${rand(50, 500)}, ${p.cost}, NOW())`);
  for (let b = 0; b < 5; b++) {
    const batch = invValues.slice(b*100, (b+1)*100);
    await conn.query(`INSERT INTO inventory (productId,warehouseId,quantity,avgCost,updatedAt) VALUES ${batch.join(',')} ON DUPLICATE KEY UPDATE quantity=VALUES(quantity), avgCost=VALUES(avgCost)`);
  }
  console.log(`  ✓ Inventory initialized for 500 products`);

  // ── 3. Sales Invoices (500) ──────────────────────────────────────────────────
  console.log('\n[3/6] Inserting 500 sales invoices...');
  const t3 = Date.now();
  const [maxInvRow] = await conn.query('SELECT MAX(id) as maxId FROM sales_invoices');
  let invCounter = (maxInvRow[0].maxId || 0) + 1;

  const invoiceIds = [];
  const invoiceBatch = [];
  const lineBatch = [];

  for (let i = 0; i < 500; i++) {
    const custId = pick(custIds);
    const invDate = randDate(365);
    const invNum = `INV-LOAD-${padNum(invCounter++)}`;
    const status = pick(['posted','posted','posted','paid','paid','partial']);
    const payMethod = pick(['cash','credit','card','bank','cheque']);
    const numLines = rand(1, 5);
    
    let subtotal = 0, taxTotal = 0;
    const lines = [];
    for (let l = 0; l < numLines; l++) {
      const prod = pick(products);
      const qty = rand(1, 10);
      const price = prod.retail;
      const discPct = pick([0, 0, 0, 5, 10]);
      const discAmt = parseFloat((price * qty * discPct / 100).toFixed(2));
      const lineBase = parseFloat((price * qty - discAmt).toFixed(2));
      const taxAmt = parseFloat((lineBase * prod.tax / 100).toFixed(2));
      const lineTotal = parseFloat((lineBase + taxAmt).toFixed(2));
      subtotal += lineBase;
      taxTotal += taxAmt;
      lines.push({ prodId: prod.id, qty, price, cost: prod.cost, discPct, discAmt, taxRate: prod.tax, taxAmt, lineTotal });
    }
    subtotal = parseFloat(subtotal.toFixed(2));
    taxTotal = parseFloat(taxTotal.toFixed(2));
    const total = parseFloat((subtotal + taxTotal).toFixed(2));
    const paid = status === 'paid' ? total : status === 'partial' ? parseFloat((total * randFloat(0.3, 0.7)).toFixed(2)) : 0;
    const remaining = parseFloat((total - paid).toFixed(2));

    invoiceBatch.push(`(${mysql.escape(invNum)}, 'sale', ${custId}, ${WAREHOUSE_ID}, NULL, ${mysql.escape(invDate)}, NULL, ${subtotal}, 0, 0, ${taxTotal}, ${total}, ${paid}, ${remaining}, ${mysql.escape(status)}, ${mysql.escape(payMethod)}, NULL, NULL, NULL, 1, 1, ${mysql.escape(invDate)}, NOW(), NOW(), ${subtotal * 0.3}, ${taxTotal}, NULL)`);
    invoiceIds.push({ invNum, lines, total, paid, status, invDate, custId });
  }

  // Insert invoices in batches of 100
  for (let b = 0; b < 5; b++) {
    const batch = invoiceBatch.slice(b*100, (b+1)*100);
    await conn.query(`INSERT INTO sales_invoices (invoiceNumber,type,customerId,warehouseId,salesRepId,invoiceDate,dueDate,subtotal,discountAmount,discountPercent,taxAmount,totalAmount,paidAmount,remainingAmount,status,paymentMethod,notes,originalInvoiceId,returnReason,createdBy,postedBy,postedAt,createdAt,updatedAt,grossProfitSnapshot,vatTotal,departmentTagId) VALUES ${batch.join(',')}`);
  }

  // Get inserted invoice IDs
  const [siRows] = await conn.query(`SELECT id,invoiceNumber FROM sales_invoices WHERE invoiceNumber LIKE 'INV-LOAD-%' ORDER BY id`);
  const siMap = {};
  siRows.forEach(r => { siMap[r.invoiceNumber] = r.id; });

  // Insert lines
  for (let i = 0; i < invoiceIds.length; i++) {
    const { invNum, lines } = invoiceIds[i];
    const siId = siMap[invNum];
    if (!siId) continue;
    for (const l of lines) {
      lineBatch.push(`(${siId}, ${l.prodId}, ${l.qty}, ${l.price}, ${l.cost}, ${l.discPct}, ${l.discAmt}, ${l.taxRate}, ${l.taxAmt}, ${l.lineTotal}, NULL, ${l.cost})`);
    }
  }
  // Insert lines in batches of 200
  for (let b = 0; b * 200 < lineBatch.length; b++) {
    const batch = lineBatch.slice(b*200, (b+1)*200);
    if (batch.length > 0)
      await conn.query(`INSERT INTO sales_invoice_lines (invoiceId,productId,quantity,unitPrice,costPrice,discountPercent,discountAmount,taxRate,taxAmount,lineTotal,notes,costSnapshot) VALUES ${batch.join(',')}`);
  }
  console.log(`  ✓ 500 invoices + ${lineBatch.length} lines inserted in ${Date.now()-t3}ms`);

  // ── 4. Inventory Movements (2000) ──────────────────────────────────────────
  console.log('\n[4/6] Inserting 2000 inventory movements...');
  const t4 = Date.now();
  const movTypes = ['in','out','transfer','adjustment','return','disposal'];
  const movBatch = [];
  for (let i = 0; i < 2000; i++) {
    const prod = pick(products);
    const type = pick(movTypes);
    const qty = type.includes('out') || type === 'sale' || type === 'disposal' ? -rand(1,10) : rand(1,20);
    const unitCost = prod.cost;
    const totalCost = parseFloat((Math.abs(qty) * unitCost).toFixed(2));
    const movDate = randDate(365);
    movBatch.push(`(${prod.id}, ${WAREHOUSE_ID}, ${mysql.escape(type)}, ${qty}, ${unitCost}, ${totalCost}, ${mysql.escape(type.toUpperCase())}, NULL, NULL, 1, ${mysql.escape(movDate)})`);
  }
  for (let b = 0; b * 200 < movBatch.length; b++) {
    const batch = movBatch.slice(b*200, (b+1)*200);
    await conn.query(`INSERT INTO inventory_movements (productId,warehouseId,type,quantity,unitCost,totalCost,referenceType,referenceId,notes,createdBy,createdAt) VALUES ${batch.join(',')}`);
  }
  console.log(`  ✓ 2000 inventory movements inserted in ${Date.now()-t4}ms`);

  // ── 5. Journal Entries (500) ──────────────────────────────────────────────
  console.log('\n[5/6] Inserting 500 journal entries...');
  const t5 = Date.now();
  const [maxJERow] = await conn.query('SELECT MAX(id) as maxId FROM journal_entries');
  let jeCounter = (maxJERow[0].maxId || 0) + 1;

  const jeBatch = [];
  const jelBatch = [];
  for (let i = 0; i < 500; i++) {
    const jeNum = `JE-LOAD-${padNum(jeCounter++)}`;
    const jeDate = randDate(365);
    const amount = randFloat(100, 50000);
    const debitAcc = pick([ACC_AR, ACC_CASH, ACC_BANK, ACC_INV, ACC_COGS]);
    const creditAcc = pick([ACC_REVENUE, ACC_AP, ACC_VAT, ACC_CASH, ACC_BANK]);
    jeBatch.push(`(${mysql.escape(jeNum)}, ${mysql.escape(jeDate)}, ${mysql.escape('قيد محاسبي تلقائي - اختبار الحمل')}, 'manual', NULL, ${amount}, ${amount}, 'posted', 0, 1, 1, ${mysql.escape(jeDate)}, NOW())`);
    jelBatch.push({ jeNum, debitAcc, creditAcc, amount });
  }
  for (let b = 0; b * 100 < jeBatch.length; b++) {
    const batch = jeBatch.slice(b*100, (b+1)*100);
    await conn.query(`INSERT INTO journal_entries (entryNumber,entryDate,description,referenceType,referenceId,totalDebit,totalCredit,status,isAutomatic,createdBy,postedBy,postedAt,createdAt) VALUES ${batch.join(',')}`);
  }
  // Get JE IDs
  const [jeRows] = await conn.query(`SELECT id,entryNumber FROM journal_entries WHERE entryNumber LIKE 'JE-LOAD-%' ORDER BY id`);
  const jeMap = {};
  jeRows.forEach(r => { jeMap[r.entryNumber] = r.id; });

  const jelInsert = [];
  for (const j of jelBatch) {
    const jeId = jeMap[j.jeNum];
    if (!jeId) continue;
    jelInsert.push(`(${jeId}, ${j.debitAcc}, 'قيد مدين', ${j.amount}, 0, NULL, NULL, 1)`);
    jelInsert.push(`(${jeId}, ${j.creditAcc}, 'قيد دائن', 0, ${j.amount}, NULL, NULL, 2)`);
  }
  for (let b = 0; b * 200 < jelInsert.length; b++) {
    const batch = jelInsert.slice(b*200, (b+1)*200);
    if (batch.length > 0)
      await conn.query(`INSERT INTO journal_entry_lines (entryId,accountId,description,debit,credit,partyType,partyId,sortOrder) VALUES ${batch.join(',')}`);
  }
  console.log(`  ✓ 500 journal entries + ${jelInsert.length} lines inserted in ${Date.now()-t5}ms`);

  // ── 6. Payments (200) ──────────────────────────────────────────────────────
  console.log('\n[6/6] Inserting 200 payments...');
  const t6 = Date.now();
  const [maxPayRow] = await conn.query('SELECT MAX(id) as maxId FROM payments');
  let payCounter = (maxPayRow[0].maxId || 0) + 1;

  const payBatch = [];
  for (let i = 0; i < 200; i++) {
    const payNum = `PAY-LOAD-${padNum(payCounter++)}`;
    const payDate = randDate(365);
    const custId = pick(custIds);
    const amount = randFloat(500, 30000);
    const method = pick(['cash','bank','card','cheque','transfer']);
    const accId = method === 'cash' ? ACC_CASH : ACC_BANK;
    payBatch.push(`(${mysql.escape(payNum)}, 'customer_receipt', 'customer', ${custId}, ${amount}, ${mysql.escape(method)}, ${mysql.escape(payDate)}, NULL, NULL, NULL, NULL, NULL, 'posted', ${accId}, 1, ${mysql.escape(payDate)}, NOW())`);
  }
  for (let b = 0; b * 100 < payBatch.length; b++) {
    const batch = payBatch.slice(b*100, (b+1)*100);
    await conn.query(`INSERT INTO payments (paymentNumber,type,partyType,partyId,amount,paymentMethod,paymentDate,referenceNumber,bankName,chequeNumber,chequeDate,notes,status,accountId,createdBy,postedAt,createdAt) VALUES ${batch.join(',')}`);
  }
  console.log(`  ✓ 200 payments inserted in ${Date.now()-t6}ms`);

  // ── Final Summary ──────────────────────────────────────────────────────────
  const totalTime = Date.now() - startAll;
  console.log('\n=== SEED COMPLETE ===');
  
  const tables = ['customers','products','sales_invoices','sales_invoice_lines','inventory_movements','journal_entries','journal_entry_lines','payments'];
  for (const t of tables) {
    const [[r]] = await conn.query('SELECT COUNT(*) as cnt FROM ' + t);
    console.log(`  ${t}: ${r.cnt} rows`);
  }
  
  // Trial balance check
  const [[tb]] = await conn.query('SELECT SUM(debit) as D, SUM(credit) as C, ABS(SUM(debit)-SUM(credit)) as diff FROM journal_entry_lines');
  console.log(`\n  Trial Balance: Debit=${parseFloat(tb.D).toFixed(2)}, Credit=${parseFloat(tb.C).toFixed(2)}, Diff=${parseFloat(tb.diff).toFixed(4)}`);
  console.log(`\n  Total time: ${totalTime}ms`);

  await conn.end();
}

main().catch(e => { console.error('SEED ERROR:', e.message); process.exit(1); });
