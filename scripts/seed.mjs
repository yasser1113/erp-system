import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config();

const conn = await mysql.createConnection(process.env.DATABASE_URL);

console.log("🌱 بدء إدخال البيانات التجريبية...");

try {
  // ============================================================
  // 1. إضافة منتجات أكثر
  // ============================================================
  console.log("📦 إضافة الأصناف...");
  
  const products = [
    ["P-004", "6281111111111", "لابتوب Dell Inspiron 15", "Dell Inspiron 15 Laptop", 2, 1, 2800, 3500, 3200, 2900, 15, 5, 50],
    ["P-005", "6282222222222", "هاتف Samsung Galaxy A54", "Samsung Galaxy A54", 2, 1, 1200, 1600, 1450, 1300, 15, 10, 100],
    ["P-006", "6283333333333", "طابعة HP LaserJet", "HP LaserJet Printer", 2, 1, 800, 1100, 1000, 850, 15, 3, 30],
    ["P-007", "6284444444444", "أرز بسمتي 5 كيلو", "Basmati Rice 5kg", 3, 2, 25, 38, 35, 28, 15, 50, 500],
    ["P-008", "6285555555556", "زيت زيتون 1 لتر", "Olive Oil 1L", 3, 5, 35, 55, 50, 38, 15, 30, 300],
    ["P-009", "6286666666666", "قهوة عربية 500 جرام", "Arabic Coffee 500g", 3, 1, 45, 70, 65, 50, 15, 20, 200],
    ["P-010", "6287777777777", "شاشة LG 27 بوصة", "LG 27 inch Monitor", 2, 1, 900, 1300, 1200, 950, 15, 5, 50],
    ["P-011", "6288888888888", "كيبورد لاسلكي Logitech", "Logitech Wireless Keyboard", 2, 1, 150, 250, 220, 160, 15, 10, 100],
    ["P-012", "6289999999999", "ماوس لاسلكي Logitech", "Logitech Wireless Mouse", 2, 1, 80, 150, 130, 90, 15, 10, 100],
    ["P-013", "6280000000001", "قميص رجالي قطن", "Men's Cotton Shirt", 4, 1, 60, 120, 100, 70, 15, 20, 200],
    ["P-014", "6280000000002", "بنطلون جينز", "Jeans Pants", 4, 1, 90, 180, 160, 100, 15, 15, 150],
    ["P-015", "6280000000003", "حذاء رياضي", "Sports Shoes", 4, 1, 200, 380, 350, 220, 15, 10, 100],
  ];

  for (const p of products) {
    await conn.execute(
      `INSERT IGNORE INTO products (code, barcode, nameAr, nameEn, categoryId, unitId, costPrice, retailPrice, wholesalePrice, minPrice, taxRate, minStock, maxStock, isActive, trackInventory) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
      p
    );
  }

  // ============================================================
  // 2. إضافة عملاء
  // ============================================================
  console.log("👥 إضافة العملاء...");
  
  const customers = [
    ["C-001", "شركة الأفق للتجارة", "Al-Ufuq Trading Co.", "0501234567", "info@alufuq.sa", "الرياض، حي العليا", "300123456789003", 50000, 30],
    ["C-002", "مؤسسة النجم الذهبي", "Golden Star Est.", "0551234567", "golden@star.sa", "جدة، حي الروضة", "300987654321003", 30000, 30],
    ["C-003", "شركة المستقبل للإلكترونيات", "Future Electronics Co.", "0561234567", "sales@future-elec.sa", "الدمام، حي الشاطئ", "300111222333003", 100000, 45],
    ["C-004", "متجر الرياض للتجزئة", "Riyadh Retail Store", "0571234567", null, "الرياض، حي النزهة", null, 10000, 15],
    ["C-005", "شركة الخليج للمواد الغذائية", "Gulf Food Materials Co.", "0581234567", "info@gulffood.sa", "الرياض، المنطقة الصناعية", "300444555666003", 75000, 30],
    ["C-006", "مؤسسة الأمانة للملابس", "Amanah Clothing Est.", "0591234567", null, "مكة المكرمة، حي العزيزية", null, 20000, 30],
    ["C-007", "عميل نقدي", "Cash Customer", "0500000000", null, null, null, 0, 0],
  ];

  for (const c of customers) {
    await conn.execute(
      `INSERT IGNORE INTO customers (code, nameAr, nameEn, phone, email, address, taxNumber, creditLimit, paymentTermsDays, isActive, balance) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      c
    );
  }

  // ============================================================
  // 3. إضافة موردين
  // ============================================================
  console.log("🏭 إضافة الموردين...");
  
  const suppliers = [
    ["S-001", "شركة التوريدات الوطنية", "National Supplies Co.", "0501111111", "info@national-sup.sa", "الرياض، المنطقة الصناعية", "300777888999003"],
    ["S-002", "مصنع الإلكترونيات المتقدمة", "Advanced Electronics Factory", "0502222222", "sales@aef.sa", "جدة، المنطقة الصناعية", "300111333555003"],
    ["S-003", "شركة الغذاء الطازج", "Fresh Food Co.", "0503333333", "orders@freshfood.sa", "الرياض، سوق الجملة", "300222444666003"],
    ["S-004", "مستورد الملابس العالمية", "Global Clothing Importer", "0504444444", null, "الدمام، ميناء الملك فهد", null],
  ];

  for (const s of suppliers) {
    await conn.execute(
      `INSERT IGNORE INTO suppliers (code, nameAr, nameEn, phone, email, address, taxNumber, isActive, balance) 
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      s
    );
  }

  // ============================================================
  // 4. إضافة مخزون للمستودع الرئيسي
  // ============================================================
  console.log("📊 إضافة المخزون...");
  
  const [allProducts] = await conn.execute("SELECT id FROM products");
  
  for (const prod of allProducts) {
    const qty = Math.floor(Math.random() * 200) + 50;
    await conn.execute(
      `INSERT INTO inventory (productId, warehouseId, quantity) 
       VALUES (?, 1, ?)
       ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`,
      [prod.id, qty]
    );
  }

  // ============================================================
  // 5. إضافة فواتير مبيعات
  // ============================================================
  console.log("🧾 إضافة فواتير المبيعات...");
  
  const [allCustomers] = await conn.execute("SELECT id FROM customers WHERE id <= 6");
  const [allProds] = await conn.execute("SELECT id, retailPrice, costPrice, taxRate FROM products");
  
  const salesData = [];
  const now = new Date();
  
  // إنشاء 20 فاتورة مبيعات للأشهر الثلاثة الماضية
  for (let i = 0; i < 20; i++) {
    const daysAgo = Math.floor(Math.random() * 90);
    const invoiceDate = new Date(now);
    invoiceDate.setDate(invoiceDate.getDate() - daysAgo);
    
    const customer = allCustomers[Math.floor(Math.random() * allCustomers.length)];
    const numLines = Math.floor(Math.random() * 3) + 1;
    
    let subtotal = 0;
    const lines = [];
    
    for (let j = 0; j < numLines; j++) {
      const prod = allProds[Math.floor(Math.random() * allProds.length)];
      const qty = Math.floor(Math.random() * 5) + 1;
      const unitPrice = Number(prod.retailPrice);
      const taxRate = Number(prod.taxRate);
      const lineTotal = qty * unitPrice;
      const taxAmount = lineTotal * taxRate / 100;
      subtotal += lineTotal;
      lines.push({ productId: prod.id, qty, unitPrice, costPrice: Number(prod.costPrice), taxRate, taxAmount, lineTotal });
    }
    
    const discountPercent = [0, 0, 0, 5, 10][Math.floor(Math.random() * 5)];
    const discountAmount = subtotal * discountPercent / 100;
    const taxableAmount = subtotal - discountAmount;
    const taxAmount = taxableAmount * 0.15;
    const totalAmount = taxableAmount + taxAmount;
    const paymentMethods = ["cash", "cash", "cash", "credit", "card"];
    const paymentMethod = paymentMethods[Math.floor(Math.random() * paymentMethods.length)];
    const paidAmount = paymentMethod === "credit" ? 0 : totalAmount;
    
    const invoiceNumber = `INV-${String(i + 1).padStart(5, "0")}`;
    
    const [result] = await conn.execute(
      `INSERT IGNORE INTO sales_invoices (invoiceNumber, type, customerId, warehouseId, invoiceDate, subtotal, discountAmount, discountPercent, taxAmount, totalAmount, paidAmount, remainingAmount, status, paymentMethod, createdAt, updatedAt)
       VALUES (?, 'sale', ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
// Fix: type='sale', status='paid'/'partial'/'posted', paymentMethod='cash'/'credit'/'card'
      [invoiceNumber, customer.id, invoiceDate, subtotal, discountAmount, discountPercent, taxAmount, totalAmount, paidAmount, totalAmount - paidAmount, paidAmount >= totalAmount ? 'paid' : (paidAmount > 0 ? 'partial' : 'posted'), paymentMethod === 'credit' ? 'credit' : paymentMethod, invoiceDate, invoiceDate]
    );
    
    const invoiceId = result.insertId;
    if (!invoiceId) continue; // skip if duplicate (INSERT IGNORE)
    
    for (const line of lines) {
      await conn.execute(
        `INSERT INTO sales_invoice_lines (invoiceId, productId, quantity, unitPrice, costPrice, discountPercent, discountAmount, taxRate, taxAmount, lineTotal)
         VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
        [invoiceId, line.productId, line.qty, line.unitPrice, line.costPrice, line.taxRate, line.taxAmount, line.lineTotal]
      );
    }
  }

  // ============================================================
  // 6. إضافة فواتير مشتريات
  // ============================================================
  console.log("🛒 إضافة فواتير المشتريات...");
  
  const [allSuppliers] = await conn.execute("SELECT id FROM suppliers");
  
  for (let i = 0; i < 10; i++) {
    const daysAgo = Math.floor(Math.random() * 90);
    const invoiceDate = new Date(now);
    invoiceDate.setDate(invoiceDate.getDate() - daysAgo);
    
    const supplier = allSuppliers[Math.floor(Math.random() * allSuppliers.length)];
    const numLines = Math.floor(Math.random() * 3) + 1;
    
    let subtotal = 0;
    const lines = [];
    
    for (let j = 0; j < numLines; j++) {
      const prod = allProds[Math.floor(Math.random() * allProds.length)];
      const qty = Math.floor(Math.random() * 20) + 5;
      const unitCost = Number(prod.costPrice);
      const taxRate = 15;
      const lineTotal = qty * unitCost;
      const taxAmount = lineTotal * taxRate / 100;
      subtotal += lineTotal;
      lines.push({ productId: prod.id, qty, unitCost, taxRate, taxAmount, lineTotal });
    }
    
    const taxAmount = subtotal * 0.15;
    const totalAmount = subtotal + taxAmount;
    const invoiceNumber = `PO-${String(i + 1).padStart(5, "0")}`;
    
    const [result] = await conn.execute(
      `INSERT IGNORE INTO purchase_invoices (invoiceNumber, type, supplierId, warehouseId, invoiceDate, subtotal, taxAmount, totalAmount, paidAmount, remainingAmount, status, createdAt, updatedAt)
       VALUES (?, 'purchase', ?, 1, ?, ?, ?, ?, 0, ?, 'posted', ?, ?)`,
      [invoiceNumber, supplier.id, invoiceDate, subtotal, taxAmount, totalAmount, totalAmount, invoiceDate, invoiceDate]
    );
    
    const invoiceId = result.insertId;
    if (!invoiceId) continue; // skip if duplicate (INSERT IGNORE)
    
    for (const line of lines) {
      await conn.execute(
        `INSERT INTO purchase_invoice_lines (invoiceId, productId, quantity, unitCost, taxRate, taxAmount, lineTotal)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [invoiceId, line.productId, line.qty, line.unitCost, line.taxRate, line.taxAmount, line.lineTotal]
      );
    }
  }

  // ============================================================
  // 7. إضافة مدفوعات
  // ============================================================
  console.log("💰 إضافة المدفوعات...");
  
  const [salesInvoices] = await conn.execute("SELECT id, customerId, totalAmount FROM sales_invoices WHERE status = 'paid' LIMIT 10");
  
  for (let i = 0; i < salesInvoices.length; i++) {
    const inv = salesInvoices[i];
    const paymentNumber = `REC-${String(i + 1).padStart(5, "0")}`;
    const paymentDate = new Date(now);
    paymentDate.setDate(paymentDate.getDate() - Math.floor(Math.random() * 30));
    
    await conn.execute(
      `INSERT IGNORE INTO payments (paymentNumber, type, partyType, partyId, amount, paymentMethod, paymentDate, status, createdAt)
       VALUES (?, 'customer_receipt', 'customer', ?, ?, 'cash', ?, 'posted', ?)`,
      [paymentNumber, inv.customerId, inv.totalAmount, paymentDate, paymentDate]
    );
  }

  // ============================================================
  // 8. إضافة قيود محاسبية أساسية
  // ============================================================
  console.log("📒 إضافة القيود المحاسبية...");
  
  // جلب الحسابات
  const [accounts] = await conn.execute("SELECT id, code, nameAr FROM accounts LIMIT 30");
  const accountMap = {};
  for (const acc of accounts) {
    accountMap[acc.code] = acc.id;
  }
  
  // قيد افتتاحي
  const [je1] = await conn.execute(
    `INSERT INTO journal_entries (entryNumber, entryDate, description, totalDebit, totalCredit, status, createdAt)
     VALUES ('JE-00001', ?, 'قيد افتتاحي - رأس المال', 500000, 500000, 'posted', ?)`,
    [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear(), 0, 1)]
  );
  
  // البحث عن حسابات البنك والنقدية ورأس المال
  const [bankAcc] = await conn.execute("SELECT id FROM accounts WHERE nameAr LIKE '%بنك%' LIMIT 1");
  const [cashAcc] = await conn.execute("SELECT id FROM accounts WHERE nameAr LIKE '%نقدية%' OR nameAr LIKE '%صندوق%' LIMIT 1");
  const [capitalAcc] = await conn.execute("SELECT id FROM accounts WHERE nameAr LIKE '%رأس المال%' LIMIT 1");
  
  if (bankAcc.length && capitalAcc.length) {
    await conn.execute(
      `INSERT INTO journal_entry_lines (entryId, accountId, debit, credit, description) VALUES (?, ?, 400000, 0, 'رصيد بنكي افتتاحي')`,
      [je1.insertId, bankAcc[0].id]
    );
    await conn.execute(
      `INSERT INTO journal_entry_lines (entryId, accountId, debit, credit, description) VALUES (?, ?, 100000, 0, 'رصيد نقدي افتتاحي')`,
      [je1.insertId, cashAcc.length ? cashAcc[0].id : bankAcc[0].id]
    );
    await conn.execute(
      `INSERT INTO journal_entry_lines (entryId, accountId, debit, credit, description) VALUES (?, ?, 0, 500000, 'رأس المال الافتتاحي')`,
      [je1.insertId, capitalAcc[0].id]
    );
  }

  // ============================================================
  // 9. إضافة إشعارات
  // ============================================================
  console.log("🔔 إضافة الإشعارات...");
  
  const [ownerUser] = await conn.execute("SELECT id FROM users LIMIT 1");
  if (ownerUser.length) {
    const notifications = [
      ["مرحباً بك في نظام ERP", "تم تثبيت النظام بنجاح. يمكنك الآن البدء في إدارة أعمالك.", "info"],
      ["مخزون منخفض", "بعض الأصناف وصلت إلى الحد الأدنى للمخزون. يرجى مراجعة تقرير المخزون.", "warning"],
      ["فواتير معلقة", "هناك 3 فواتير مبيعات غير مدفوعة تحتاج إلى متابعة.", "info"],
    ];
    
    for (const notif of notifications) {
      await conn.execute(
        `INSERT INTO notifications (userId, title, message, type, isRead, createdAt) VALUES (?, ?, ?, ?, 0, NOW())`,
        [ownerUser[0].id, notif[0], notif[1], notif[2]]
      );
    }
  }

  // ============================================================
  // 10. تحديث أرصدة العملاء والموردين
  // ============================================================
  console.log("💳 تحديث الأرصدة...");
  
  await conn.execute(`
    UPDATE customers c
    SET balance = (
      SELECT COALESCE(SUM(remainingAmount), 0)
      FROM sales_invoices si
      WHERE si.customerId = c.id AND si.status != 'cancelled'
    )
  `);
  
  await conn.execute(`
    UPDATE suppliers s
    SET balance = (
      SELECT COALESCE(SUM(remainingAmount), 0)
      FROM purchase_invoices pi
      WHERE pi.supplierId = s.id AND pi.status != 'cancelled'
    )
  `);

  console.log("✅ تم إدخال البيانات التجريبية بنجاح!");
  
} catch (error) {
  console.error("❌ خطأ:", error.message);
} finally {
  await conn.end();
}
