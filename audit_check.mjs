import mysql from 'mysql2/promise';
import { config } from 'dotenv';
config();

const conn = await mysql.createConnection(process.env.DATABASE_URL);

const [tables] = await conn.execute('SHOW TABLES');
const existingTables = new Set(tables.map(r => Object.values(r)[0]));

// فحص توافق الـ Routers
const routerTableMap = {
  'dashboard': ['sales_invoices','purchase_invoices','products','customers','inventory','payments'],
  'products': ['products','categories','units'],
  'inventory': ['inventory','warehouses','inventory_movements','products'],
  'customers': ['customers','sales_invoices','payments'],
  'suppliers': ['suppliers','purchase_invoices','payments'],
  'sales': ['sales_invoices','sales_invoice_lines','products','customers','inventory'],
  'purchases': ['purchase_invoices','purchase_invoice_lines','products','suppliers','inventory'],
  'payments': ['payments','customers','suppliers'],
  'accounting': ['accounts','journal_entries','journal_entry_lines'],
  'reports': ['sales_invoices','purchase_invoices','products','customers','payments'],
  'settings': ['settings','users'],
  'approvals': ['approval_requests','users'],
  'audit': ['audit_logs'],
  'salesReps': ['sales_reps','commission_records','sales_invoices'],
  'priceLists': ['price_lists','price_list_items','products'],
  'disposal': ['disposal_notes','disposal_note_lines','inventory','products'],
  'zatca': ['zatca_queue','sales_invoices'],
  'paymentAllocations': ['payment_allocations','payments','sales_invoices'],
};

console.log('=== فحص توافق الـ Routers مع قاعدة البيانات ===\n');
let routerIssues = 0;
for (const [router, tbls] of Object.entries(routerTableMap)) {
  const missing = tbls.filter(t => !existingTables.has(t));
  if (missing.length > 0) {
    console.log('❌ ' + router + ' router: جداول مفقودة: ' + missing.join(', '));
    routerIssues += missing.length;
  } else {
    console.log('✅ ' + router + ' router: جميع الجداول موجودة');
  }
}

// فحص أعمدة الجداول الحرجة
console.log('\n=== فحص أعمدة الجداول الحرجة ===\n');

const criticalColumns = {
  'sales_invoices': ['id','invoiceNumber','customerId','totalAmount','status','paidAmount','remainingAmount','createdAt'],
  'sales_invoice_lines': ['id','invoiceId','productId','quantity','unitPrice','lineTotal'],
  'purchase_invoices': ['id','invoiceNumber','supplierId','totalAmount','status'],
  'purchase_invoice_lines': ['id','invoiceId','productId','quantity','unitCost','lineTotal'],
  'products': ['id','code','nameAr','costPrice','retailPrice','unitId','categoryId'],
  'customers': ['id','code','nameAr','phone','creditLimit','balance'],
  'suppliers': ['id','code','nameAr','phone','balance'],
  'payments': ['id','type','partyType','partyId','amount','paymentMethod','status'],
  'accounts': ['id','code','nameAr','type','normalBalance','isHeader'],
  'journal_entries': ['id','entryNumber','entryDate','totalDebit','totalCredit','status'],
  'journal_entry_lines': ['id','entryId','accountId','debit','credit'],
  'inventory': ['id','productId','warehouseId','quantity','avgCost'],
  'inventory_movements': ['id','productId','warehouseId','type','quantity'],
  'approval_requests': ['id','type','status','requestedBy'],
  'audit_logs': ['id','userId','action','tableName'],
};

let columnIssues = 0;
for (const [tbl, cols] of Object.entries(criticalColumns)) {
  if (!existingTables.has(tbl)) {
    console.log('❌ ' + tbl + ': الجدول غير موجود!');
    columnIssues++;
    continue;
  }
  const [desc] = await conn.execute('DESCRIBE ' + tbl);
  const existingCols = new Set(desc.map(c => c.Field));
  const missingCols = cols.filter(c => !existingCols.has(c));
  if (missingCols.length > 0) {
    console.log('⚠️  ' + tbl + ': أعمدة مفقودة: ' + missingCols.join(', '));
    columnIssues++;
  } else {
    console.log('✅ ' + tbl + ': جميع الأعمدة موجودة');
  }
}

// فحص البيانات الأولية الحرجة
console.log('\n=== فحص البيانات الأولية ===\n');

const [wh] = await conn.execute('SELECT COUNT(*) as cnt FROM warehouses');
console.log((wh[0].cnt > 0 ? '✅' : '❌') + ' المستودعات: ' + wh[0].cnt);

const [acc] = await conn.execute('SELECT COUNT(*) as cnt FROM accounts');
console.log((acc[0].cnt > 0 ? '✅' : '❌') + ' شجرة الحسابات: ' + acc[0].cnt);

const [st] = await conn.execute('SELECT COUNT(*) as cnt FROM settings');
console.log((st[0].cnt > 0 ? '✅' : '❌') + ' إعدادات النظام: ' + st[0].cnt);

const [prod] = await conn.execute('SELECT COUNT(*) as cnt FROM products');
console.log((prod[0].cnt > 0 ? '✅' : '⚠️ ') + ' الأصناف: ' + prod[0].cnt);

const [cust] = await conn.execute('SELECT COUNT(*) as cnt FROM customers');
console.log((cust[0].cnt > 0 ? '✅' : '⚠️ ') + ' العملاء: ' + cust[0].cnt);

// فحص العلاقات الحرجة
console.log('\n=== فحص سلامة العلاقات ===\n');

// فواتير بدون عميل
const [orphanInv] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM sales_invoices si LEFT JOIN customers c ON si.customerId = c.id WHERE c.id IS NULL AND si.customerId IS NOT NULL'
);
console.log((orphanInv[0].cnt === 0 ? '✅' : '❌') + ' فواتير مبيعات بدون عميل: ' + orphanInv[0].cnt);

// بنود فواتير بدون صنف
const [orphanLines] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM sales_invoice_lines sil LEFT JOIN products p ON sil.productId = p.id WHERE p.id IS NULL'
);
console.log((orphanLines[0].cnt === 0 ? '✅' : '❌') + ' بنود فواتير بدون صنف: ' + orphanLines[0].cnt);

// حركات مخزون بدون صنف
const [orphanMov] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM inventory_movements im LEFT JOIN products p ON im.productId = p.id WHERE p.id IS NULL'
);
console.log((orphanMov[0].cnt === 0 ? '✅' : '❌') + ' حركات مخزون بدون صنف: ' + orphanMov[0].cnt);

// قيود محاسبية غير متوازنة
const [unbal] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM (SELECT entryId, SUM(debit) as d, SUM(credit) as cr FROM journal_entry_lines GROUP BY entryId HAVING ABS(d - cr) > 0.01) x'
);
console.log((unbal[0].cnt === 0 ? '✅' : '❌') + ' قيود محاسبية غير متوازنة: ' + unbal[0].cnt);

// مخزون سالب
const [negStock] = await conn.execute('SELECT COUNT(*) as cnt FROM inventory WHERE quantity < 0');
console.log((negStock[0].cnt === 0 ? '✅' : '⚠️ ') + ' أصناف بمخزون سالب: ' + negStock[0].cnt);

// فحص إعدادات النظام
console.log('\n=== إعدادات النظام ===\n');
const [settingsRows] = await conn.execute(
  "SELECT `key`, `value` FROM settings WHERE `key` IN ('company_name','vat_number','default_warehouse','fiscal_year_start','currency')"
);
for (const s of settingsRows) {
  console.log('  ' + s.key + ': ' + s.value);
}

// فحص شجرة الحسابات
console.log('\n=== شجرة الحسابات ===\n');
const [accTypes] = await conn.execute(
  "SELECT type, COUNT(*) as cnt FROM accounts GROUP BY type ORDER BY type"
);
for (const a of accTypes) {
  console.log('  ' + a.type + ': ' + a.cnt + ' حساب');
}

// فحص الأصناف بدون وحدة قياس
const [noUnit] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM products WHERE unitId IS NULL OR unitId NOT IN (SELECT id FROM units)'
);
console.log('\n' + (noUnit[0].cnt === 0 ? '✅' : '⚠️ ') + ' أصناف بدون وحدة قياس: ' + noUnit[0].cnt);

// فحص الأصناف بدون تصنيف
const [noCat] = await conn.execute(
  'SELECT COUNT(*) as cnt FROM products WHERE categoryId IS NULL OR categoryId NOT IN (SELECT id FROM categories)'
);
console.log((noCat[0].cnt === 0 ? '✅' : '⚠️ ') + ' أصناف بدون تصنيف: ' + noCat[0].cnt);

console.log('\n=== ملخص المراجعة ===');
console.log('مشاكل الـ Routers: ' + routerIssues);
console.log('مشاكل الأعمدة: ' + columnIssues);
console.log('إجمالي المشاكل: ' + (routerIssues + columnIssues));

await conn.end();
