# نظام ERP المحاسبي المتكامل - قائمة المهام

## قاعدة البيانات
- [x] إنشاء جداول قاعدة البيانات الشاملة (الأصناف، المستودعات، العملاء، الموردين، الفواتير، المحاسبة)
- [x] إنشاء جداول الصلاحيات والأدوار (RBAC)
- [x] إنشاء جداول سجل التدقيق (Audit Trail)
- [x] إنشاء جداول سير العمل والموافقات
- [x] إدراج البيانات الأولية (مستودع، وحدات، شجرة حسابات، إعدادات)
- [x] إدراج بيانات تجريبية (عملاء، موردون، منتجات)

## الواجهة الأساسية
- [x] تهيئة RTL كامل وتنسيق عربي (خط Cairo)
- [x] تصميم الشريط الجانبي الرئيسي بجميع الوحدات
- [x] بناء لوحة التحكم الرئيسية مع KPIs
- [x] نظام المصادقة مع الأدوار (Admin, User)

## إدارة الأصناف والمخزون
- [x] صفحة إدارة الأصناف (إضافة/تعديل/حذف) مع الباركود
- [x] إدارة المستودعات المتعددة
- [x] تتبع حركات المخزون
- [x] تنبيهات نفاذ المخزون والحد الأدنى

## المبيعات ونقطة البيع
- [x] شاشة POS مع بحث ذكي بالباركود والاسم
- [x] إنشاء فواتير المبيعات
- [x] إدارة المرتجعات
- [x] نظام الخصومات

## العملاء والموردين والمدفوعات
- [x] إدارة العملاء مع حدود الائتمان
- [x] إدارة الموردين
- [x] نظام المدفوعات المتعدد (نقدي، آجل، شيكات، تحويلات)
- [x] تتبع الفواتير المستحقة
- [x] سجل المعاملات لكل عميل/مورد

## المحاسبة
- [x] شجرة الحسابات المحاسبية
- [x] القيود اليومية
- [x] دفتر الأستاذ العام
- [x] ميزان المراجعة
- [x] قائمة الدخل
- [x] الميزانية العمومية

## التقارير ولوحة BI
- [x] لوحة BI الديناميكية مع KPIs
- [x] رسوم بيانية تفاعلية (مبيعات، مخزون، ربحية)
- [x] تقارير الربحية (بالصنف/العميل)

## الحوكمة والصلاحيات
- [x] نظام RBAC الكامل مع أدوار دقيقة
- [x] سير العمل والموافقات للعمليات الحساسة
- [x] سجل التدقيق الكامل
- [x] إدارة الإعدادات

## الاختبارات
- [x] اختبارات auth.logout
- [x] اختبارات auth.me
- [x] اختبارات هيكل الـ routers (12 اختبار)
- [x] جميع الاختبارات تمر بنجاح 100%

## نظام Go-Live الإنتاجي
- [x] جداول قاعدة البيانات: go_live_config, opening_balance_entries, period_locks
- [x] goLive router: 12 إجراء كامل
- [x] GoLive.tsx: Wizard بـ 4 خطوات
- [x] إصلاح القيد غير المتوازن SHF-VAL-7 (GL diff = 0.0000)
- [x] اختبارات Vitest: 899/899 ناجح (+23 اختبار Go-Live)

## تحسينات مستقبلية
- [ ] تكامل ZATCA للفوترة الإلكترونية
- [x] تصدير Excel/PDF للتقارير
- [ ] نظام الإشعارات الفوري (WebSocket)
- [ ] تعدد العملات
- [ ] إدارة الموظفين والرواتب
- [ ] وحدة الأصول الثابتة

## ترقية Enterprise Tier-1 (مرحلة 2)

### قاعدة البيانات
- [x] إضافة جدول sales_reps (مندوبو المبيعات)
- [x] إضافة جدول department_tags (أقسام/وسوم)
- [x] إضافة جدول price_lists (قوائم الأسعار)
- [x] إضافة جدول price_list_items (أسعار الأصناف لكل قائمة)
- [x] إضافة جدول payment_allocations (تخصيص المدفوعات FIFO)
- [x] إضافة جدول commission_records (سجل العمولات)
- [x] إضافة جدول disposal_notes (مذكرات الإتلاف)
- [x] إضافة جدول zatca_queue (طابور ZATCA)
- [x] إضافة جدول sales_summary_daily (ملخص يومي للـ BI)
- [x] إضافة جدول department_summary (ملخص الأقسام)
- [x] تحديث جدول customers: إضافة default_sales_rep_id, price_list_id, tax_number
- [x] تحديث جدول sales_invoices: إضافة sales_rep_id, gross_profit_snapshot, vat_total
- [x] تحديث جدول sales_lines: إضافة department_tag_id, cost_snapshot

### وحدات جديدة
- [x] صفحة مندوبي المبيعات والعمولات
- [x] صفحة قوائم الأسعار المتعددة
- [x] صفحة مذكرات الإتلاف
- [x] تكامل ZATCA QR Code في الفواتير (طابور الإرسال)
- [x] تخصيص المدفوعات FIFO
- [x] تحديث ERPLayout بالروابط الجديدة
- [x] اختبارات Vitest: 12/12 تمر بنجاح
- [ ] PIN المشرف للخصومات الكبيرة (مستقبلي)
- [ ] تقارير الأقسام والمندوبين التفصيلية (مستقبلي)

## مراجعة سلامة النظام (النسخة النهائية)

- [x] فحص 18 router مقابل قاعدة البيانات: صفر مشاكل
- [x] فحص 15 جدول حرج (أعمدة): صفر مشاكل
- [x] فحص سلامة العلاقات (Referential Integrity): صفر سجلات يتيمة
- [x] فحص القيود المحاسبية (توازن المدين/الدائن): صفر قيود غير متوازنة
- [x] فحص المخزون السالب: صفر أصناف
- [x] إصلاح خطأ @import CSS في index.css (كان يمنع تحميل الموقع)
- [x] إصلاح تناقض salePrice → retailPrice في priceLists router
- [x] إدخال 21 إعداد نظام أولي (كانت فارغة)
- [x] TypeScript: صفر أخطاء (tsc --noEmit نظيف)
- [x] اختبارات Vitest النهائية: 12/12 نجاح 100%

## فصل نقطة البيع POS في قسم مستقل

- [x] بناء صفحة تقارير POS المستقلة (POSReports.tsx)
- [x] بناء router تقارير POS في الخادم
- [x] تحديث ERPLayout: فصل POS في قسم مستقل بأيقونة خاصة
- [x] إزالة POS من قسم المبيعات في الشريط الجانبي
- [x] تحديث App.tsx بمسار تقارير POS

## تحديثات الجلسة الحالية
- [x] إصلاح خطأ قاعدة البيانات في OAuth: إضافة عمود isActive وتحديث role enum
- [x] إضافة logging تفصيلي لـ OAuth callback لتشخيص الأخطاء
- [x] إصلاح خطأ JSX في App.tsx (السطر 36)
- [x] إنشاء صفحة إدارة المستخدمين والصلاحيات (UserManagement.tsx)
- [x] إضافة router إدارة المستخدمين (users.ts)
- [x] إضافة رابط إدارة المستخدمين في الشريط الجانبي
- [x] إضافة تصدير Excel وطباعة في ميزان المراجعة وقائمة الدخل
- [x] إضافة تصدير Excel وطباعة في تقارير POS (أفضل الأصناف)
- [x] إدخال بيانات تجريبية شاملة: 15 صنف، 7 عملاء، 4 موردين، 20 فاتورة مبيعات، 10 فواتير مشتريات، 10 مدفوعات

## خطة الإصلاح الإجباري (Remediation Plan)

### P0 — حرجة (تمنع الإنتاج)
- [x] P0-1: محرك القيود المحاسبية التلقائية — إنشاء journal entries عند البيع والقبض والمرتجع والإتلاف والتسوية
- [x] P0-1: التحقق من Debit = Credit قبل الترحيل
- [x] P0-2: تسجيل inventory_movements تلقائياً عند كل عملية بيع/شراء/مرتجع/إتلاف/تسوية
- [x] P0-2: تنظيف البيانات الفاسدة (orphan records في sales_invoice_lines وpurchase_invoice_lines)
- [x] P0-3: تطبيق Supervisor PIN للخصم >10% وبيع أقل من التكلفة وتجاوز الائتمان والمرتجع بدون فاتورة
- [x] P0-3: نظام Audit Log يسجل Before/After + userId + timestamp + entityType + action
- [x] P0-4: محرك FIFO للمدفوعات — توزيع تلقائي على أقدم الفواتير
- [x] P0-4: معالجة الدفع الزائد كرصيد دائن للعميل

### P1 — عالية الأولوية
- [x] P1-1: إضافة 28 فهرس أساسي على قاعدة البيانات
- [x] P1-2: صفحة كارت الصنف (StockCard.tsx) (Stock Movement / Item Card التفصيلي)
- [x] P1-2: صفحة سجل المراجعة (AuditLog.tsx) (Allocation Report)
- [ ] P1-2: نظام تنبيهات (انخفاض المخزون / هامش منخفض / تجاوز ائتمان)
- [ ] P1-2: Forecast بسيط معتمد على البيانات التاريخية
- [ ] P1-3: ZATCA Retry تلقائي (background job)

## Immutable Accounting Enforcement (Enterprise Tier-1)

- [x] Schema: إضافة أعمدة reversalOf و reversedBy و reversedAt و isReversed لجداول المستندات المالية
- [x] Schema: إضافة عمود isProtected لجدول audit_logs
- [x] DB Triggers: BEFORE UPDATE trigger لـ sales_invoices (منع تعديل المرحَّلة) — Application-Level Guard
- [x] DB Triggers: BEFORE DELETE trigger لـ sales_invoices (منع حذف المرحَّلة) — Application-Level Guard
- [x] DB Triggers: BEFORE UPDATE trigger لـ purchase_invoices — Application-Level Guard
- [x] DB Triggers: BEFORE DELETE trigger لـ purchase_invoices — Application-Level Guard
- [x] DB Triggers: BEFORE UPDATE trigger لـ payments — Application-Level Guard
- [x] DB Triggers: BEFORE DELETE trigger لـ payments — Application-Level Guard
- [x] DB Triggers: BEFORE UPDATE trigger لـ journal_entries — Application-Level Guard
- [x] DB Triggers: BEFORE DELETE trigger لـ journal_entries — Application-Level Guard
- [x] DB Triggers: BEFORE DELETE trigger لـ audit_logs (حماية السجل التدقيقي) — Append-Only
- [x] DB Triggers: BEFORE UPDATE trigger لـ sales_invoice_lines (حماية costPrice)
- [x] Reversal Engine: دالة reverseSalesInvoice في reversal-engine.ts
- [x] Reversal Engine: دالة reversePurchaseInvoice في reversal-engine.ts
- [x] Reversal Engine: دالة reversePayment في reversal-engine.ts
- [x] Reversal Engine: دالة reverseJournalEntry في reversal-engine.ts
- [x] Router: إضافة reversalsRouter بكل procedures الإلغاء
- [x] Acceptance Test: محاولة UPDATE على مستند مرحَّل → FAIL ✅
- [x] Acceptance Test: محاولة DELETE على مستند مرحَّل → FAIL ✅
- [x] Acceptance Test: Reversal → PASS + ميزان مراجعة متوازن ✅
- [x] تقرير الإثبات النهائي بأدلة SQL — 22/22 اختبار ناجح

## Enterprise Performance Upgrade

- [ ] قياس RTT الحالي وتوثيق قيود البيئة (TiDB Serverless region)
- [ ] إضافة in-process cache (node-cache) كبديل Redis للبيئة الحالية
- [ ] بناء summary tables: monthly_sales_summary, product_profit_summary, inventory_summary
- [ ] تحسين dashboard router: Promise.all + single-query KPIs
- [ ] تحسين sales report: إزالة N+1، merge joins
- [ ] تحسين profit by item: استخدام summary table
- [ ] تحسين item search: فهرس مركب + query optimization
- [ ] تحسين invoice posting: batch operations
- [ ] قياس الأداء بعد التحسين (p95 latency)
- [ ] تقرير الأداء النهائي مع before/after metrics

## UX/Workflow Improvement Sprint

- [ ] Global Smart Search component (multi-token, barcode, debounce 150ms)
- [ ] SmartSearch integration in Sales Invoice (items + customers)
- [ ] SmartSearch integration in Purchase Invoice (items + suppliers)
- [ ] SmartSearch integration in POS (items + barcode)
- [x] Keyboard shortcuts hook (F2/F3/F4/F6/F7/Ctrl+Enter/Esc)
- [x] Keyboard shortcuts integration in Sales/Purchase/POS screens
- [ ] Quick Add Customer modal (inline, auto-select after create)
- [ ] Quick Add Supplier modal (inline, auto-select after create)
- [ ] Quick Add Unit modal (inline, auto-select after create)
- [ ] POS: fast barcode scan + fallback name search + unit switch + stock display
- [ ] Payment screen: outstanding balance + unpaid invoices + FIFO allocate
- [ ] Reports drill-down: click row → source documents
- [ ] Validation: block invalid posting with clear messages + supervisor PIN at UI
- [ ] UI speed: debounce, lazy loading, local cache for static lookups
- [ ] UAT Checklist document

## Item Master Enterprise Final Spec
- [ ] Schema: product_units جدول مع unit_name, conversion_ratio_to_base (INTEGER > 0), barcode (UNIQUE), is_base_unit, default_sales_unit, default_purchase_unit
- [ ] Schema: إضافة sku UNIQUE constraint على products
- [ ] Schema: إضافة item_type enum (stock/service) على products
- [ ] Schema: إضافة is_active flag على products
- [ ] DB: UNIQUE constraint على product_units.barcode
- [ ] DB: CHECK constraint على conversion_ratio_to_base > 0
- [ ] Server: products.getUnits procedure
- [ ] Server: products.addUnit procedure مع validation
- [ ] Server: products.updateUnit procedure مع حماية بعد الاستخدام
- [ ] Server: products.deleteUnit procedure مع حماية
- [ ] Server: products.create مع base unit إلزامي
- [ ] Server: products.update مع حماية SKU وbase unit
- [ ] Server: products.delete → deactivation فقط
- [ ] Server: products.getMovingAverage procedure
- [ ] Server: products.getStockByWarehouse procedure
- [ ] UI: Item Master شاشة Enterprise مع Multi-UOM table
- [ ] UI: SmartSearch في شاشة الأصناف
- [ ] UI: Quick Add Supplier button داخل نموذج الصنف
- [ ] UI: Keyboard workflow (Enter, Ctrl+S, F2, F7)
- [ ] UI: Moving Average Cost و Warehouse Stock (read-only)
- [ ] Tests: UOM conversion correctness
- [ ] Tests: Constraint protection proofs

## Bundle/Offer + Service Items (Final Spec)
- [x] Schema: تحديث item_type enum ليشمل BUNDLE وSERVICE
- [x] Schema: إنشاء جدول bundle_components (bundle_item_id, component_item_id, qty_in_base_unit)
- [x] Schema: إضافة pricing_mode لـ products (fixed/manual)
- [x] Bundle Engine: تفجير Bundle إلى مكونات عند الترحيل
- [x] Bundle Engine: خصم المخزون من المكونات فقط (ليس من Bundle نفسه)
- [x] Bundle Engine: cost_snapshot لكل مكون بناءً على moving average
- [x] Bundle Engine: COGS = مجموع تكاليف المكونات
- [x] Bundle Engine: منع الترحيل إذا مخزون مكون غير كافٍ (مع override بـ Supervisor PIN)
- [x] Service Item: منع تأثير stock_ledger للخدمات
- [x] Service Item: pricing_mode (fixed/manual) في سطر الفاتورة
- [x] Item Master UI: BUNDLE tab لإدارة المكونات
- [x] Item Master UI: SERVICE tab لإعداد pricing mode
- [x] Sales Router: دعم Bundle في سطر الفاتورة (سطر واحد للعميل)
- [x] Reports: Bundle يظهر كصنف مباع (سطر واحد)
- [x] Reports: تقرير تفصيل Bundle الداخلي للمراجعين
- [x] Test: إنشاء Bundle + بيع + فاتورة سطر واحد + خصم مكونات + ميزان مراجعة (54/54 ✅)

## ERP Enterprise Tier-1 Final Spec

### Sales Invoice Screen (B2B/B2C)
- [x] Schema: إضافة invoiceType (B2B/B2C) لـ sales_invoices
- [x] Schema: إضافة unitId لـ sales_invoice_lines
- [x] Server: sales.getLastSellingPrice (آخر سعر بيع لصنف/عميل)
- [x] Server: sales.create يدعم invoiceType + unitId
- [x] UI: شاشة إنشاء فاتورة مبيعات كاملة (SalesCreate.tsx)
- [x] UI: Header: Customer SmartSearch + Quick Add + B2B/B2C + Cash/Credit + Due Date + Warehouse + SalesRep + DeptTag
- [x] UI: Lines: SmartSearch (barcode/SKU/name) + Unit Selector + Stock Display + Last Price + Discount PIN + Below-cost PIN
- [x] UI: Bundle/Service/Stock في سطور الفاتورة
- [x] UI: Keyboard Workflow (F2/F3/F4/F6/F7/Ctrl+Enter/Esc)
- [x] UI: Draft/Post status + Immutable after posting

### POS Full-Screen Enhancement
- [x] POS: Bundle support (سطر واحد + تفجير داخلي)
- [x] POS: Unit selector per line
- [x] POS: Show warehouse stock per item
- [x] POS: Multi-payment (Cash + Card + Transfer)
- [x] POS: Change calculation display
- [x] POS: Thermal receipt print (window.print)
- [x] POS: ZATCA QR in receipt

### Reports Integration
- [x] Reports: Bundle يظهر كصنف مباع (سطر واحد) في تقرير المبيعات
- [x] Reports: تقرير Bundle Breakdown للمراجعين
- [x] Reports: Profit report يستخدم cost_snapshot
- [x] Reports: Drill-down من التقرير إلى الفاتورة

### Tests & Deliverables
- [x] Test: 54/54 ✅ اختبارات شاملة (Bundle + Service + Immutable + UOM + Item Master)
- [x] Test: إنشاء Bundle وبيعه — فاتورة سطر واحد + خصم مكونات
- [x] Test: محاولة تعديل فاتورة مرحّلة — محجوبة ✅
- [x] Test: نقص مخزون Bundle — مكتشف ✅
- [x] Test: خدمة لا تؤثر على المخزون ✅

## Accounts Receivable Enterprise Module

### Schema Migration
- [ ] customers: إضافة blockCustomer, allowCreditSales, creditDays, showLastPrice, creditBalance, departmentId
- [ ] payments: إضافة multiPayments JSON, creditBalance (رصيد دائن متبقي)
- [ ] payment_allocations: إضافة allocationMode (auto/manual), allocatedBy

### Backend
- [ ] customers.update: دعم الحقول الجديدة + audit log لتغيير creditLimit
- [ ] customers.delete: منع الحذف إذا وجدت معاملات
- [ ] customers.getStatement: running balance + drill-down + date filter
- [ ] customers.getAgingReport: 0-30/31-60/61-90/90+ بناءً على dueDate أو invoiceDate
- [ ] payments.create: دعم multi-payment (cash+bank) + creditBalance overpayment
- [ ] payments.create: blockCustomer check + creditLimit check + supervisor PIN
- [ ] FIFO Engine: overpayment → creditBalance على العميل
- [ ] FIFO Engine: منع over-allocation
- [ ] Journal Entries: Dr AR / Cr Revenue / Cr VAT عند البيع الآجل
- [ ] Journal Entries: Dr Cash/Bank / Cr AR عند القبض
- [ ] Security: منع تعديل/حذف سند القبض المرحَّل

### Frontend
- [ ] Customers.tsx: تحديث نموذج العميل بالحقول الجديدة (blockCustomer, allowCreditSales, creditDays, showLastPrice)
- [ ] CustomerStatement.tsx: كشف حساب كامل مع running balance + drill-down + تصدير PDF/Excel
- [ ] ReceiptVoucher.tsx: شاشة سند قبض كاملة (multi-payment + unpaid invoices + FIFO/manual allocation)
- [ ] AgingReport.tsx: تقرير الأعمار مع drill-down

### Tests
- [ ] Test: 3 فواتير آجلة + 2 مدفوعات + دفعة جزئية + دفعة زائدة
- [ ] Test: FIFO allocation صحيح
- [ ] Test: overpayment → creditBalance
- [ ] Test: منع تعديل سند قبض مرحَّل
- [ ] Test: ميزان مراجعة متوازن بعد كل العمليات

## Purchase & AP Module — Enterprise Implementation
- [ ] Schema: إضافة creditDays, allowCreditPurchases, blockSupplier, glAccountId, creditBalance لـ suppliers
- [ ] Schema: إضافة paymentMethod, additionalExpenses, originalInvoiceId, returnReason, postedBy, discountPercent لـ purchase_invoices
- [ ] Schema: إضافة discountPercent, discountAmount, unitId, unitName, unitConversionRatio, costSnapshot لـ purchase_invoice_lines
- [ ] Backend: Suppliers Router — CRUD + Statement + Audit + blockSupplier + creditBalance
- [ ] Backend: Purchases Router — Invoice + Return + Moving Average + Journal Entries + Immutability
- [ ] Backend: Supplier Payments Router — FIFO + Overpayment + AP Aging (dynamic buckets)
- [ ] Frontend: Suppliers.tsx — محدَّث مع كل الحقول الجديدة
- [ ] Frontend: PurchaseCreate.tsx — شاشة إنشاء فاتورة مشتريات كاملة
- [ ] Frontend: SupplierPaymentVoucher.tsx — سند دفع مورد مع FIFO
- [ ] Frontend: AP Aging Report — ديناميكي مثل AR
- [ ] Vitest: Moving Average + Journal Entries + FIFO + Trial Balance + Immutability

## Accounting Core Enterprise (Final Unified Spec)
- [ ] Schema: إضافة isControlAccount, isProtected في accounts
- [ ] Schema: إنشاء جدول cost_centers
- [ ] Schema: إنشاء جدول accounting_periods (monthly close + year-end)
- [ ] Schema: إضافة costCenterId في journal_entry_lines
- [ ] Schema: إضافة VAT_NET وROUNDING وSERVICE_REVENUE في COA seed
- [ ] Backend: COA Router (حماية + تعطيل + Control Account guard)
- [ ] Backend: Period Control Router (إغلاق شهري + year-end closing)
- [ ] Backend: Cost Center Router (CRUD + reports)
- [ ] Backend: تحديث Journal Engine (Period Check + Control Account Guard + Rounding + VAT Engine)
- [ ] Backend: VAT Summary Report procedure
- [ ] Backend: Balance Sheet procedure
- [ ] Backend: General Ledger procedure
- [ ] Backend: Control Account Reconciliation procedure
- [ ] Frontend: COA UI (شجرة + حماية + تعطيل)
- [ ] Frontend: Period Control UI (إغلاق شهري + year-end)
- [ ] Frontend: Cost Centers UI
- [ ] Frontend: VAT Summary Report
- [ ] Frontend: Balance Sheet
- [ ] Frontend: General Ledger
- [ ] Vitest: 9 سيناريوهات كاملة (Cash/Credit/Service/Bundle/Purchase/Disposal/Payments/Overpayment)

## Advanced Profitability Engine (ERP Enterprise)

- [x] Schema: إنشاء جدول profit_line_facts (حقائق الربحية على مستوى السطر)
- [x] Schema: إنشاء جدول profit_item_summary (ملخص ربحية الأصناف)
- [x] Schema: إنشاء جدول profit_customer_summary (ملخص ربحية العملاء)
- [x] Schema: إنشاء جدول profit_salesrep_summary (ملخص ربحية المندوبين)
- [x] Schema: إنشاء جدول profit_costcenter_summary (ملخص مراكز التكلفة)
- [x] Backend: profitability-engine.ts (محرك حساب الربح من cost_snapshot)
- [x] Backend: recordProfitFacts() — تسجيل حقائق الربحية عند الترحيل
- [x] Backend: rebuildAllProfitFacts() — إعادة بناء كامل
- [x] Backend: getProfitByItem() — تقرير الربحية بالصنف
- [x] Backend: getProfitByCustomer() — تقرير الربحية بالعميل
- [x] Backend: getProfitBySalesRep() — تقرير الربحية بالمندوب
- [x] Backend: getProfitByCostCenter() — تقرير الربحية بمركز التكلفة
- [x] Backend: getProfitByDepartment() — تقرير الربحية بالقسم
- [x] Backend: getProfitByPeriod() — تقرير الربحية بالفترة (يومي/شهري)
- [x] Backend: reconcileWithGL() — مطابقة مع دفتر الأستاذ
- [x] Backend: profitabilityRouter مع 10 procedures
- [x] Backend: تكامل مع sales.ts (استدعاء recordProfitFacts عند الترحيل)
- [x] Frontend: Profitability.tsx — لوحة تقارير الربحية الكاملة
- [x] Frontend: KPI Cards (إيرادات/COGS/ربح/هامش)
- [x] Frontend: فلاتر متعددة الأبعاد (تاريخ/عميل/مندوب/مستودع/نوع بيع)
- [x] Frontend: 6 تبويبات (صنف/عميل/مندوب/مركز تكلفة/قسم/فترة)
- [x] Frontend: GL Reconciliation panel
- [x] Frontend: إضافة رابط "تقارير الربحية" في ERPLayout sidebar
- [x] Vitest: 36/36 اختبار ✅ (حسابات أساسية + 3 أصناف + Bundle + Service + Return + GL + أداء + فلاتر + سلامة)

## Advanced Profitability Engine (Enterprise Final Spec)

- [x] Schema: جدول profit_line_facts (حقائق الربحية على مستوى السطر)
- [x] Schema: جدول profit_by_item_summary (ملخص الربحية بالصنف)
- [x] Schema: جدول profit_by_customer_summary (ملخص الربحية بالعميل)
- [x] Schema: جدول profit_by_rep_summary (ملخص الربحية بالمندوب)
- [x] Schema: جدول profit_by_costcenter_summary (ملخص الربحية بمركز التكلفة)
- [x] Engine: profitability-engine.ts — حساب من cost_snapshot المجمَّد حصراً
- [x] Engine: دعم Bundle (COGS من مكونات مفجَّرة)
- [x] Engine: دعم Service (COGS = 0، هامش 100%)
- [x] Engine: دعم المرتجعات (sign = -1، عكس الإيراد والتكلفة)
- [x] Engine: تحديث جداول الملخص عند الترحيل (O(1) performance)
- [x] Router: profitability.ts — 5 تقارير (صنف/عميل/مندوب/مركز/فترة)
- [x] Router: فلاتر متعددة الأبعاد (تاريخ/مستودع/عميل/صنف/مندوب/مركز/قسم/نوع بيع)
- [x] Frontend: Profitability.tsx — لوحة تحكم الربحية بتبويبات
- [x] Frontend: إضافة رابط تقارير الربحية في ERPLayout
- [x] Tests: 55/55 اختبار ✅ (11 سيناريو + إثبات GL + ميزان مراجعة + RBAC + أداء)

## Enterprise Validation Suite (11 Scenarios)

- [x] Scenario 1: حساب ربح صنف أساسي (cost_snapshot مجمَّد)
- [x] Scenario 2: صنف مع خصم + ضريبة
- [x] Scenario 3: Bundle (مكونات مفجَّرة)
- [x] Scenario 4: خدمة (COGS = 0، هامش 100%)
- [x] Scenario 5: مرتجع مبيعات (عكس الإيراد والتكلفة)
- [x] Scenario 6: إشعار دائن (عكس جزئي)
- [x] Scenario 7: مرتجع مشتريات (عكس المخزون والذمم)
- [x] Scenario 8: إثبات مطابقة GL (إيراد + COGS + ضريبة)
- [x] Scenario 9: ميزان مراجعة (مدين = دائن)
- [x] Scenario 10: سلامة البيانات (قيود غير متوازنة + مخزون سالب + سجلات يتيمة + عدم قابلية التعديل)
- [x] Scenario 11: مصفوفة RBAC (5 أدوار × 7 صلاحيات × 3 وحدات)
- [x] Performance Benchmark: 47x أسرع (Summary Table vs Raw Scan)
- [x] Full Reconciliation Proof: AR + Inventory + VAT + Profit vs GL

## Returns & Credit Notes Engine

- [x] Schema: جدول warehouse_transfers (نقل بين مستودعات)
- [x] Schema: جدول stock_count_sessions (جلسات الجرد)
- [x] Schema: جدول stock_count_items (أصناف الجرد)
- [x] Schema: جدول credit_notes (الإشعارات الدائنة)
- [x] Schema: جدول role_permissions (صلاحيات الأدوار)
- [x] Schema: جدول system_settings_v2 (إعدادات النظام المتقدمة)
- [x] Schema: جدول alert_rules (قواعد التنبيهات)
- [x] Schema: جدول alert_log (سجل التنبيهات)
- [x] Engine: returns-engine.ts — محرك المرتجعات الكامل
- [x] Engine: inventory-advanced.ts — نقل + جرد + تسوية + كارت صنف
- [x] Router: expenses-advanced.ts — وحدة المصروفات مع ترحيل القيود
- [x] Router: rbac-alerts.ts — RBAC + مركز الإعدادات + محرك التنبيهات
- [x] Engine: reconciliation-engine.ts — مطابقة تلقائية (AR/AP/Inventory/VAT/Profit vs GL)
- [x] Router: reconciliation.ts — تقارير المطابقة وسلامة البيانات
- [x] Frontend: Reconciliation.tsx — شاشة المطابقة وسلامة البيانات
- [x] Frontend: ExpensesAdvanced.tsx — شاشة إدارة المصروفات
- [x] Frontend: AlertsCenter.tsx — مركز التنبيهات والإعدادات
- [x] ERPLayout: إضافة روابط الصفحات الجديدة
- [x] App.tsx: تسجيل routes الجديدة
- [x] Tests: 281/281 اختبار ✅ (جميع الاختبارات تمر بنجاح)

## Multi-Branch Ready Architecture

- [ ] Schema: إنشاء جدول branches (id, name, address, taxNumber, isDefault, isActive)
- [ ] Schema: إضافة branch_id (NOT NULL, FK) لـ sales_invoices
- [ ] Schema: إضافة branch_id لـ purchase_invoices
- [ ] Schema: إضافة branch_id لـ payments
- [ ] Schema: إضافة branch_id لـ journal_entries
- [ ] Schema: إضافة branch_id لـ journal_entry_lines
- [ ] Schema: إضافة branch_id لـ expenses
- [ ] Schema: إضافة branch_id لـ warehouse_transfers
- [ ] Schema: إضافة branch_id لـ inventory_movements
- [ ] Schema: إضافة branch_id لـ disposal_notes
- [ ] Schema: إضافة branch_id لـ credit_notes
- [ ] Schema: إضافة branchId لـ warehouses (كل مستودع ينتمي لفرع)
- [ ] Schema: إضافة defaultBranchId لـ users
- [ ] DB: إدراج الفرع الافتراضي (الفرع الرئيسي)
- [ ] DB: تحديث جميع السجلات الحالية بـ branch_id = 1
- [ ] System Setting: enable_multi_branch_ui = false (افتراضي)
- [ ] Backend: getDefaultBranch() helper في db.ts
- [ ] Backend: auto-populate branch_id في جميع الـ routers
- [ ] Backend: branch filtering في تقارير المبيعات/المشتريات/المحاسبة
- [ ] Backend: branches router (CRUD + getDefault)
- [ ] Vitest: إثبات branch_id مُعبَّأ تلقائياً
- [ ] Vitest: إثبات فلترة الفروع تعمل
- [ ] Vitest: إثبات توازن المحاسبة مع branch_id

## Multi-Branch Ready Architecture

### Schema
- [x] إنشاء جدول branches (id, code, nameAr, nameEn, address, phone, taxNumber, isDefault, isActive)
- [x] إضافة branchId لـ sales_invoices
- [x] إضافة branchId لـ purchase_invoices
- [x] إضافة branchId لـ payments
- [x] إضافة branchId لـ journal_entries
- [x] إضافة branchId لـ journal_entry_lines
- [x] إضافة branchId لـ expenses
- [x] إضافة branchId لـ warehouse_transfers
- [x] إضافة branchId لـ inventory_movements
- [x] إضافة branchId لـ disposal_notes
- [x] إضافة branchId لـ credit_notes
- [x] إضافة branchId لـ warehouses
- [x] إضافة defaultBranchId لـ users
- [x] إضافة إعداد enable_multi_branch_ui = false في settings

### Backend
- [x] branchesRouter: CRUD + getDefault + setDefault + getMultiBranchSetting + setMultiBranchSetting
- [x] branchesRouter: getBranchSalesSummary (فلترة بالفرع)
- [x] branchesRouter: getBranchGLSummary (GL per branch)
- [x] branchesRouter: getBranchComparison (مقارنة الفروع)
- [x] accounting-engine.ts: إضافة branchId في createJournalEntry + journal_entry_lines
- [x] getDefaultBranchId() helper مع cache
- [x] isMultiBranchEnabled() helper

### Tests
- [x] 46/46 اختبار ✅ (Schema + Data + Backfill + Settings + Warehouse + GL Balance + FK Integrity + Consolidation)
- [x] إثبات: جميع السجلات الحالية تحمل branchId = 1
- [x] إثبات: GL متوازن على مستوى الفرع والنظام الكلي
- [x] إثبات: لا توجد سجلات يتيمة (FK integrity)

## VAT & ZATCA Preparation (مكتمل)
- [x] VAT Engine: 4 أنواع (Standard/Zero/Exempt/Out-of-scope) + حساب per line
- [x] Schema: uuid, invoiceHash, previousHash, qrCode على sales_invoices + purchase_invoices
- [x] zatca_queue: status (not_submitted/pending/cleared/reported/rejected)
- [x] QR Code: KSA TLV encoding (5 tags إلزامية + hash)
- [x] Hash Chain: SHA-256 + GENESIS_HASH + stampInvoice
- [x] GL Integration: VAT Output (Cr 2102) + VAT Input (Dr 2101)
- [x] VAT Reports: ملخص + تفصيلي + مطابقة GL
- [x] ZATCA Queue Router + إعدادات (enable_zatca_api = false)
- [x] Frontend: VAT & ZATCA Dashboard (4 تبويبات)
- [x] Vitest: 31/31 اختبار (B2B + B2C + Zero + Exempt + Mixed + QR + Hash + Chain + Reconciliation)

## Global Keyboard Shortcut Registry
- [ ] بناء shortcutRegistry.ts (9 اختصارات مركزية)
- [ ] بناء useKeyboardShortcuts hook مركزي
- [ ] KeyboardShortcutsHelp component (Ctrl+? لعرض المساعدة)
- [ ] تكامل في SalesCreate.tsx
- [ ] تكامل في POS.tsx
- [ ] تكامل في Purchases.tsx / PurchaseCreate.tsx
- [ ] تكامل في Accounting.tsx
- [ ] تكامل في Inventory.tsx
- [ ] Vitest: إثبات الاتساق عبر الشاشات الأربع
- [ ] توثيق Registry كامل

## Global Keyboard Shortcut Registry (مكتمل)

- [x] إنشاء shortcutRegistry.ts مع 9 اختصارات ثابتة غير قابلة للتجاوز
- [x] إعادة كتابة useKeyboardShortcuts hook المركزي (يدعم جميع الأسماء الجديدة)
- [x] إنشاء KeyboardShortcutsHelp component مع جدول الاختصارات
- [x] تكامل الاختصارات في SalesCreate (9 اختصارات: F2/Ctrl+S/Ctrl+Enter/Ctrl+P/Ctrl+E/Esc/F8/Ctrl+Shift+D)
- [x] تكامل الاختصارات في Purchases (4 اختصارات: Ctrl+S/Ctrl+Enter/Ctrl+P/Esc)
- [x] تكامل الاختصارات في Products/Inventory (5 اختصارات: F2/Ctrl+S/Ctrl+Enter/Ctrl+P/Esc)
- [x] تكامل الاختصارات في Accounting (4 اختصارات: Ctrl+S/Ctrl+Enter/Ctrl+P/Esc)
- [x] Vitest: 28/28 اختبار ✅ (Registry + Permissions + Cross-Screen Consistency + Event Normalization)

## Global Command Palette (Ctrl+K)

- [ ] Backend: commandPalette router مع Role-Aware Search API
- [ ] Backend: Indexed queries للعملاء والموردين والأصناف والفواتير
- [ ] Frontend: CommandPalette component (نافذة منبثقة)
- [ ] Frontend: Multi-token unordered search
- [ ] Frontend: Keyboard navigation (Arrow + Enter + Esc)
- [ ] Frontend: Role-aware filtering (Cashier vs Manager)
- [ ] Frontend: تكامل Ctrl+K في ERPLayout
- [ ] Vitest: أداء <200ms + Cashier vs Manager + Permission Guard

## Global Command Palette (Ctrl+K) — مكتمل
- [x] Global Command Palette (Ctrl+K) مع Role-Aware Filtering
- [x] 20 أمر مسجّل (شاشات + تقارير + إجراءات)
- [x] Multi-token unordered search (عربي + إنجليزي)
- [x] Keyboard navigation (Arrow + Enter + Esc)
- [x] Role filtering (7 أدوار: cashier/sales/accountant/manager/admin/warehouse/user)
- [x] Permission guard (لا bypass للصلاحيات)
- [x] Dynamic search: عملاء + أصناف + فواتير (Backend API)
- [x] زر Ctrl+K في Header مع shortcut hint
- [x] 53 اختبار ✅ (Performance <200ms + Cashier vs Manager + Permission Guard)

## Sales Invoice Final Operational Spec
- [ ] Minimal Easy Mode Layout (Header single row + Item Grid 80% + Bottom Summary Bar)
- [ ] F-Key Operational System (F1-F10 + Esc + Shift+Delete + Ctrl+K)
- [ ] Customer Detail Side Panel (balance + credit + aging + last price)
- [ ] Edit Posted Invoice with Reversal Logic (period check + VAT check)
- [ ] Duplicate item → separate lines (no auto-merge)
- [ ] Auto-focus Quantity after item select
- [ ] Enter after Quantity → new line
- [ ] Warehouse stock display per line
- [ ] F10 Post (no confirmation popup)
- [ ] Permission Guards (discount PIN + below-cost + negative stock)
- [ ] Performance: load < 1s, search < 200ms
- [ ] Vitest: F-Key + Duplicate Lines + Posting + Reversal + Permissions

## Sales Invoice Final Operational Spec (مكتمل)
- [x] F-Key Registry v2.0 (F1-F10 + Esc + Shift+Delete + Ctrl+K)
- [x] useKeyboardShortcuts hook v2.0 مع دعم F1-F10 الجديدة
- [x] SalesCreate.tsx - Minimal Easy Mode Layout
- [x] Customer Detail Panel (Balance + Credit + Aging + Last Prices)
- [x] Edit Posted Invoice with Reversal Logic + Period/VAT Check
- [x] Backend: getCustomerDetails + editPosted + checkPeriod procedures
- [x] Permission Guards (PIN + Credit Limit + Negative Stock + Role)
- [x] Vitest: 58 اختبار (F-Keys + Duplicate Lines + Posting + Reversal + Performance)

## Item Master Enterprise Final Spec (قيد التنفيذ)
- [ ] Schema: product_units جدول مع unit_name, conversion_factor_to_base, barcode UNIQUE, is_default_selling
- [ ] Schema: إضافة vatType, allowBelowCost, maxDiscountPercent, inventoryAccountId, cogsAccountId, revenueAccountId لـ products
- [ ] Schema: إضافة hasPostedTransaction flag على products (guard)
- [ ] Backend: products.getUnits + addUnit + updateUnit + deleteUnit (مع حماية بعد الترحيل)
- [ ] Backend: products.create مع base unit إلزامي
- [ ] Backend: products.update مع حماية item_code + item_type + costing_method بعد الترحيل
- [ ] Backend: products.delete → deactivation فقط (soft delete محظور)
- [ ] Backend: products.checkPostedTransactions guard
- [ ] Frontend: ItemMaster.tsx - شاشة Enterprise (5 تبويبات)
- [ ] Frontend: Tab 1 - Basic Info (item_code + name_ar/en + item_type + category + warehouse + is_active)
- [ ] Frontend: Tab 2 - Multi-UOM Grid (unit_name + conversion_factor + barcode + is_default_selling)
- [ ] Frontend: Tab 3 - Pricing (retail + wholesale + last_purchase + allow_below_cost + max_discount)
- [ ] Frontend: Tab 4 - VAT Configuration (STANDARD_15 / ZERO_RATED / EXEMPT / OUT_OF_SCOPE)
- [ ] Frontend: Tab 5 - Inventory & Accounting (accounts + min_stock + allow_negative_override)
- [ ] Frontend: Bundle Components Grid (component_item_id + quantity_in_base_unit)
- [ ] Frontend: F-Key System (F1/F2/F3/F4/F6/F10/Esc)
- [ ] Vitest: Multi-UOM + Barcode Unique + Bundle COGS + Guard بعد الترحيل

## Item Master Enterprise — تبويبات VAT Config وAccounting Mapping (المرحلة الحالية)
- [x] Schema: إضافة 9 حقول جديدة لـ products (vatType, allowBelowCost, maxDiscountPercent, allowNegativeStockOverride, inventoryAccountId, cogsAccountId, revenueAccountId, hasPostedTransaction)
- [x] Schema: تغيير conversion_ratio إلى DECIMAL لدعم الكسور (0.5, 0.333)
- [x] Backend: 3 procedures جديدة (updateEnterpriseFields, getLockedFields, checkFieldProtection)
- [x] Frontend: تبويب VAT Config (نوع الضريبة، allowBelowCost، maxDiscountPercent، allowNegativeStockOverride)
- [x] Frontend: تبويب Accounting Mapping (inventoryAccountId، cogsAccountId، revenueAccountId)
- [x] Frontend: حماية الحقول بعد الترحيل (hasPostedTransaction) — قفل الكود والنوع والتصنيف والحسابات
- [x] Frontend: رسالة تحذير واضحة عند وجود حقول مقفلة
- [x] Sales Router: تحقق allowBelowCost على مستوى الصنف (BELOW_COST_NOT_ALLOWED)
- [x] Sales Router: تحقق maxDiscountPercent على مستوى الصنف (MAX_DISCOUNT_EXCEEDED)
- [x] Tests: 41 اختبار جديد في item-master-enterprise.test.ts (538/538 إجمالي ✅)

## شاشة المشتريات Enterprise (المرحلة الحالية)
- [ ] Schema: إضافة purchase_expense_lines (مصاريف إضافية متعددة بأنواعها)
- [ ] Schema: إضافة vatType per line في purchase_invoice_lines
- [ ] Schema: إضافة reversalOf وreversedBy وreversedAt وisReversed لـ purchase_invoices
- [ ] Schema: إضافة expenseAllocationMethod لـ purchase_invoices (by_value/by_qty)
- [ ] Backend: saveDraft procedure (حفظ مسودة بدون ترحيل)
- [ ] Backend: postInvoice procedure (ترحيل مسودة مع Moving Average وVAT وتخصيص المصاريف)
- [ ] Backend: updateDraft procedure (تعديل مسودة)
- [ ] Backend: reverseAndRepost procedure (عكس وإعادة ترحيل)
- [ ] Backend: getSupplierDetails procedure (رصيد AP، شروط الائتمان، aging، آخر أسعار)
- [ ] Backend: Moving Average يأخذ المصاريف الإضافية في الحسبان
- [ ] Backend: Journal Entry يشمل Dr Inventory + Dr VAT Input + Cr Cash/AP + Dr Expenses
- [ ] Frontend: PurchaseInvoice.tsx — شاشة كاملة بـ Header + Grid + Summary
- [ ] Frontend: Header (Supplier F6، Cash/Credit، Warehouse، Date، DueDate)
- [ ] Frontend: Item Grid (Search، Item، Unit F7، Qty، UnitCost، Discount، VAT، LineTotal)
- [ ] Frontend: Bottom Summary (Subtotal، VAT Input، Expenses، Net Payable)
- [ ] Frontend: Expenses Drawer (F5) مع تخصيص بالقيمة أو الكمية
- [ ] Frontend: Supplier Details Panel (AP balance، aging، آخر أسعار)
- [ ] Frontend: F-Keys (F1 New، F2 Save Draft، F3 Edit، F4 Print، F5 Expenses، F10 Post)
- [ ] Frontend: Grid F-Keys (F6 Search، F7 Change Unit، F8 Item Card، F9 Line Discount)
- [ ] Frontend: تحذير عند تعديل فاتورة مرحَّلة (Reverse + Repost)
- [ ] Tests: Moving Average مع مصاريف إضافية
- [ ] Tests: VAT Input reconciliation
- [ ] Tests: Expenses allocation by value vs by qty
- [ ] Tests: Reversal + Repost integrity

## شاشة المشتريات Enterprise — مكتملة ✅

- [x] Schema: إضافة جدول purchase_expense_lines (مصاريف إضافية متعددة)
- [x] Schema: إضافة vatType per line في purchase_invoice_lines
- [x] Schema: إضافة reversalOf وisReversed وreversedBy وreversedAt في purchase_invoices
- [x] Schema: إضافة expenseAllocationMethod وsupplierInvoiceNumber وpostedBy وpostedAt وallocatedExpenses
- [x] Backend: saveDraft procedure (حفظ مسودة مع التحقق من المورد)
- [x] Backend: updateDraft procedure (تحديث مسودة مع حماية المرحَّلة)
- [x] Backend: postInvoice procedure (Moving Average + VAT + Expenses Allocation)
- [x] Backend: reverseAndRepost procedure (عكس + إعادة ترحيل مع Audit Trail)
- [x] Backend: getSupplierDetails procedure (AP Balance + Aging + Recent Prices)
- [x] UI: PurchaseInvoice.tsx — Header Row (Supplier + Payment + Warehouse + Dates)
- [x] UI: Item Grid (Search + Unit + Qty + Cost + Discount + VAT Type + Total)
- [x] UI: F-Key Toolbar (F1 جديد, F2 حفظ, F5 مصاريف, F10 ترحيل)
- [x] UI: Expenses Drawer (مصاريف إضافية + طريقة التوزيع)
- [x] UI: Supplier Details Panel (AP Balance + Aging + Recent Prices)
- [x] UI: Bottom Summary Bar (Subtotal + VAT + Expenses + Net Payable)
- [x] UI: Reverse & Repost Dialog مع تحذير واضح
- [x] Tests: 45 اختبار جديد (Moving Average + VAT + Expenses + Reversal + Supplier Validation)
- [x] Tests: 583/583 إجمالي ✅

## Landing Cost Engine — Enterprise Implementation

- [ ] Schema: إضافة capitalize وaccountId لـ purchase_expense_lines
- [ ] Schema: إضافة allocationMode (auto/manual) لـ purchase_invoices
- [ ] Schema: إضافة allocatedExpenseAmount وallocatedExpensePerUnit لـ purchase_invoice_lines
- [ ] Backend: landing-cost-engine.ts (Auto + Manual allocation + Moving Average)
- [ ] Backend: تحديث postInvoice ليستخدم Landing Cost Engine
- [ ] Backend: تحديث reverseAndRepost ليستخدم Landing Cost Engine
- [ ] Backend: Accounting Posting (Capitalized → Dr Inventory / Non-Capitalized → Dr Expense)
- [ ] Backend: التحقق من توازن التخصيص اليدوي قبل الترحيل
- [ ] UI: تحديث Expenses Drawer بحقول capitalize وaccountId
- [ ] UI: Manual Allocation Grid (Line | Item | LineTotal | AllocatedAmount | AllocatedPct)
- [ ] UI: زر "إعادة الحساب التلقائي" للتبديل من Manual إلى Auto
- [ ] UI: تحذير عدم التوازن قبل الترحيل
- [ ] Tests: 3 أصناف + شحن مرسملة + Auto allocation
- [ ] Tests: Manual override allocation
- [ ] Tests: Moving Average مع Landing Cost
- [ ] Tests: Journal entries متوازنة (Capitalized + Non-Capitalized)
- [ ] Tests: Reversal + Repost

## Landing Cost Engine — Enterprise Mode

### Schema
- [x] إضافة capitalize وaccountId لـ purchase_expense_lines
- [x] إضافة allocatedExpenseAmount وallocatedExpensePerUnit لـ purchase_invoice_lines
- [x] إضافة allocationMode لـ purchase_invoices

### Backend
- [x] landing-cost-engine.ts: autoAllocateByValue (توزيع تلقائي بالقيمة)
- [x] landing-cost-engine.ts: manualAllocate (توزيع يدوي مع تحقق التوازن)
- [x] landing-cost-engine.ts: computeAllocation (auto/manual موحّد)
- [x] landing-cost-engine.ts: validateManualAllocation (تحقق الميزان)
- [x] landing-cost-engine.ts: calcAllocationPercentages
- [x] landing-cost-engine.ts: updateMovingAverage (تحديث المتوسط المتحرك)
- [x] landing-cost-engine.ts: reverseMovingAverage (عكس المتوسط)
- [x] landing-cost-engine.ts: postLandingCostJournalEntry (قيود محاسبية)
- [x] landing-cost-engine.ts: postPurchaseWithLandingCost (ترحيل شامل)
- [x] purchases router: postInvoice يستخدم Landing Cost Engine

### Frontend
- [x] Expense Panel: Capitalize Toggle (مخزون / مصروف) لكل سطر
- [x] Allocation Mode Toggle: تلقائي / يدوي
- [x] Manual Allocation Grid: مبلغ + نسبة % قابلة للتعديل
- [x] Balance Indicator: متوازن ✓ / فرق: X SAR
- [x] "إعادة حساب تلقائي" button
- [x] Expense Summary: مرسمل / غير مرسمل / VAT المصاريف

### Tests
- [x] 45 اختبار Landing Cost Engine: 45/45 ✅
- [x] إجمالي الاختبارات: 628/628 ✅
- [x] TypeScript: 0 أخطاء

## Inventory Control Enterprise Module

### Schema
- [ ] جدول warehouse_transfers (تحويلات المستودعات)
- [ ] جدول warehouse_transfer_lines (سطور التحويل)
- [ ] جدول stock_count_sessions (جلسات الجرد)
- [ ] جدول stock_count_lines (سطور الجرد)
- [ ] جدول inventory_adjustments (تسويات المخزون)
- [ ] جدول inventory_adjustment_lines (سطور التسوية)
- [ ] حسابات: Inventory Gain (4102) وShrinkage Loss (5106)

### Backend
- [ ] inventory.createTransfer procedure
- [ ] inventory.postTransfer procedure (stock ledger + cost_snapshot)
- [ ] inventory.createStockCount procedure
- [ ] inventory.updateStockCountLine procedure
- [ ] inventory.postStockCount procedure (journals: Gain/Shrinkage)
- [ ] inventory.createAdjustment procedure
- [ ] inventory.postAdjustment procedure (journals)
- [ ] inventory.getItemCard procedure (Running Balance + Drill-down)
- [ ] inventory.reverseTransfer procedure
- [ ] inventory.reverseStockCount procedure
- [ ] inventory.reverseAdjustment procedure

### Frontend
- [ ] WarehouseTransfer.tsx (F1/F2/F10/Esc + Item Grid + Status)
- [ ] StockCount.tsx (Draft/Counting/Posted + Physical Qty input + Difference)
- [ ] InventoryAdjustment.tsx (Add/Issue/Disposal + Reason + Item Grid)
- [ ] ItemCard.tsx (Running Balance + Drill-down + Filters)
- [ ] تحديث ERPLayout بالروابط الجديدة

### Tests
- [ ] Transfer between warehouses proof
- [ ] Stock count with increase & decrease journals
- [ ] Manual add adjustment
- [ ] Disposal adjustment
- [ ] Item card running balance
- [ ] Inventory GL reconciliation

## Inventory Control Enterprise — مكتمل ✅
- [x] جداول: warehouse_transfers + warehouse_transfer_lines + stock_count_sessions + stock_count_lines + inventory_adjustments + inventory_adjustment_lines
- [x] حسابات: Inventory Gain (4102) + Shrinkage Loss (5106)
- [x] inventoryControl Router: createTransfer + postTransfer + reverseTransfer + createCountSession + postCountSession + createAdjustment + postAdjustment + getItemCard + getInventoryGLReconciliation
- [x] WarehouseTransfer.tsx: Header + Lines Grid + F-Keys + Validation
- [x] StockCount.tsx: Session Header + Count Lines + Variance Grid + Post
- [x] InventoryAdjustment.tsx: Header + Lines Grid + Type (add/issue/disposal) + Post
- [x] ItemMovementCard.tsx: Product Selector + Date Range + Running Balance Table + Summary Cards
- [x] Inventory.tsx: أزرار تحويل + جرد + تسوية + بطاقة صنف
- [x] اختبارات: 667/667 ✅ (39 اختبار جديد لـ Inventory Control)

## Inventory Control — Single Warehouse UI + Multi-Warehouse Backend Ready
- [ ] إضافة إعداد enable_multi_warehouse_ui (default OFF) في system_settings
- [ ] inventory router: getSettings procedure يُرجع enable_multi_warehouse_ui وعدد المستودعات النشطة
- [ ] Inventory.tsx: إخفاء زر "تحويل مستودعات" إذا enable_multi_warehouse_ui=OFF وعدد المستودعات=1
- [ ] StockCount.tsx: إخفاء Warehouse Selector إذا Single Warehouse Mode
- [ ] InventoryAdjustment.tsx: إخفاء Warehouse Selector إذا Single Warehouse Mode
- [ ] ItemMovementCard.tsx: إخفاء Warehouse Selector إذا Single Warehouse Mode
- [ ] WarehouseTransfer.tsx: إضافة guard يمنع الوصول إذا Single Warehouse Mode
- [ ] اختبارات إثبات: Stock Count + Journals + Add/Issue/Disposal + Item Card + Transfer Toggle

## Inventory Control — Single/Multi Warehouse (مكتمل)

- [x] إعداد enable_multi_warehouse_ui في settings (default OFF)
- [x] procedure getWarehouseMode في inventoryControl router
- [x] إخفاء Transfer UI في Inventory.tsx بشرط (showTransferUI)
- [x] إخفاء Warehouse Selector في StockCount.tsx بشرط
- [x] إخفاء Warehouse Selector في InventoryAdjustment.tsx بشرط
- [x] إخفاء Warehouse Selector في ItemMovementCard.tsx بشرط
- [x] Auto-select default warehouse في Single Warehouse Mode
- [x] اختبارات Stock Count + Journals (Gain/Loss)
- [x] اختبارات Add/Issue/Disposal + Journals
- [x] اختبارات Item Card Running Balance
- [x] اختبارات Transfer No P&L
- [x] اختبارات Warehouse Mode Toggle (Single/Multi)
- [x] اختبارات GL Reconciliation
- [x] 704/704 اختبار ✅

## AR/AP Enterprise Module (مكتمل) ✔️

- [x] AgingReport.tsx: إضافة Tab للـ AP Aging (الموردين)
- [x] CustomerStatement.tsx: واجهة مستقلة مع Running Balance + Drill-down
- [x] SupplierStatement.tsx: واجهة مستقلة مع Running Balance
- [x] ReceiptVoucher.tsx: إضافة Reversal button + AlertDialog
- [x] App.tsx: إضافة مسارات /customer-statement و/supplier-statement
- [x] اختبارات FIFO Settlement (6 اختبارات)
- [x] اختبارات Invoice Status Tracking (5 اختبارات)
- [x] اختبارات Aging Report (7 اختبارات)
- [x] اختبارات Customer Statement (5 اختبارات)
- [x] اختبارات Journal Entry Validation (6 اختبارات)
- [x] اختبارات Reversal Logic (4 اختبارات)
- [x] اختبارات GL Reconciliation (4 اختبارات)
- [x] اختبارات Credit Balance Handling (4 اختبارات)
- [x] اختبارات Supplier Payment AP (3 اختبارات)

## AR/AP Enterprise Module (مطلوب تنفيذه)

### Schema
- [ ] payments: إضافة applyToInvoices, reversalOf, reversedBy, reversedAt, isReversed
- [ ] جدول receipt_allocations (receipt_id, invoice_id, applied_amount, created_at)
- [ ] جدول payment_allocations_ap (payment_id, purchase_invoice_id, applied_amount)
- [ ] sales_invoices: إضافة paidAmount, outstandingBalance, status (open/partial/paid)
- [ ] purchase_invoices: إضافة paidAmount, outstandingBalance, status (open/partial/paid)

### Backend
- [ ] AR Router: createReceipt + postReceipt + allocateToInvoices + autoAllocateFIFO
- [ ] AR Router: reverseReceipt + getCustomerStatement + getARAgingReport
- [ ] AP Router: createPayment + postPayment + allocateToInvoices + autoAllocateFIFO
- [ ] AP Router: reversePayment + getSupplierStatement + getAPAgingReport
- [ ] Journal Entries: Dr Cash/Bank / Cr AR (قبض) + Dr AP / Cr Cash/Bank (صرف)
- [ ] FIFO Engine: توزيع تلقائي على أقدم الفواتير أولاً
- [ ] Immutability: منع تعديل/حذف سند مرحَّل

### Frontend
- [ ] ReceiptVoucher.tsx: سند قبض مع Open Invoices Grid + Auto Allocate
- [ ] PaymentVoucher.tsx: سند صرف مع Open Invoices Grid + Auto Allocate
- [ ] CustomerStatement.tsx: كشف حساب عميل مع Running Balance
- [ ] SupplierStatement.tsx: كشف حساب مورد مع Running Balance
- [ ] AgingReport.tsx: تقرير أعمار AR+AP مع Drill-down

### Tests
- [ ] Test: 3 فواتير + قبض جزئي + FIFO allocation
- [ ] Test: Invoice status changes (Open → Partial → Paid)
- [ ] Test: Aging buckets صحيحة
- [ ] Test: GL Reconciliation (AR control account)
- [ ] Test: Reversal + تصحيح الأرصدة

## Financial Reports Enterprise Pack

### Backend Enhancements
- [ ] accounting.getTrialBalance: إضافة Opening Balance + Period Debit/Credit + Closing Balance
- [ ] accounting.getLedger: إضافة Opening Balance + Drill-down إلى المستند الأصلي (sourceType + sourceId)
- [ ] accounting.getIncomeStatement: إضافة COGS منفصل + Gross Profit + مقارنة بالفترة السابقة
- [ ] accounting.getJournalEntries: إضافة فلترة بنوع المستند (docType) والمستخدم (postedBy)
- [ ] accounting.getCashBook: procedure جديدة لدفتر النقدية/البنك مع Running Balance
- [ ] accounting.getDetailedTrialBalance: procedure للـ Detailed mode (account + journal lines)

### Frontend Pages
- [ ] TrialBalance.tsx: صفحة مستقلة مع Summary/Detailed modes + Opening/Period/Closing
- [ ] GeneralLedger.tsx: صفحة مستقلة مع Account Selector + Opening Balance + Drill-down
- [ ] JournalReport.tsx: صفحة مستقلة مع فلترة بنوع المستند والمستخدم + Drill-down
- [ ] FinancialStatements.tsx: صفحة موحَّدة (P&L + Balance Sheet) مع مقارنة بالفترة السابقة
- [ ] CashBook.tsx: صفحة دفتر النقدية/البنك مع Running Balance + Drill-down
- [ ] تحديث Reconciliation.tsx: إضافة Drill-down لكل مطابقة + تفاصيل الفروقات

### Tests
- [ ] اختبارات Trial Balance (Opening + Period + Closing + Balance Check)
- [ ] اختبارات P&L Reconciliation (Revenue - COGS - Expenses = Net Profit)
- [ ] اختبارات Balance Sheet (Assets = Liabilities + Equity)
- [ ] اختبارات AR/AP/Inventory/VAT Reconciliation
- [ ] اختبارات Drill-down Integrity (no orphan records)

## مجموعة التقارير المالية Enterprise (الجلسة الحالية)

- [x] صفحة ميزان المراجعة المتقدمة (TrialBalance.tsx) مع رصيد افتتاحي + حركة + ختامي + تصدير Excel/طباعة
- [x] صفحة الأستاذ العام (GeneralLedger.tsx) مع رصيد افتتاحي + رصيد جاري + Drill-down + ربط بالمستندات
- [x] صفحة تقرير اليومية (JournalReport.tsx) مع فلترة متقدمة + Drill-down + pagination
- [x] صفحة دفتر النقدية والبنك (CashBook.tsx) مع رصيد افتتاحي + مقبوضات/مدفوعات + ربط بالمستندات
- [x] صفحة التقارير المالية (FinancialReports.tsx) مع قائمة الدخل (COGS منفصل) + الميزانية العمومية + فترة مقارنة
- [x] تحديث ERPLayout: إضافة 5 روابط جديدة في قسم المحاسبة
- [x] تحديث App.tsx: إضافة 5 مسارات جديدة
- [x] اختبارات Vitest للتقارير المالية (financial-reports.test.ts): 765/765 نجاح

## ERP Advanced Profitability Engine – Enterprise Analytics Mode

### الخادم (Server)
- [x] إضافة getTopBottom: Top 10 items/customers بالربح، Lowest Margin، Negative Profit، Below Cost
- [x] إضافة getDrilldownCustomerInvoices: Customer → Invoices list مع KPIs
- [x] إضافة getDrilldownInvoiceLines: Invoice → Lines مع cost_snapshot كامل + audit
- [x] إضافة getDrilldownItemInvoices: Item → Invoices list
- [x] إضافة getDiscountImpact: تحليل تأثير الخصومات على الهامش
- [x] إضافة getProofReport: تقرير إثبات cost_snapshot مع isConsistent flag
- [x] تحسين getByPeriod: إضافة Growth % مقارنة بالفترة السابقة

### الواجهة (UI)
- [x] إعادة بناء Profitability.tsx كصفحة Enterprise متكاملة مع 10 تبويبات
- [x] تبويب ربحية الأصناف: جدول متقدم مع Drill-down + فلاتر كاملة
- [x] تبويب ربحية العملاء: جدول مع Drill-down هرمي (Customer→Invoices→Lines)
- [x] تبويب ربحية المندوبين: جدول مع تجميع بالفترة
- [x] تبويب ربحية الأقسام: مع تمييز "غير محدد"
- [x] تبويب تحليل الفترات: رسم بياني + جدول + Growth %
- [x] تبويب Top/Bottom: Top 10 + Lowest Margin + Negative Profit + Below Cost
- [x] تبويب تأثير الخصومات: تحليل Discount Impact على الهامش
- [x] تبويب تدقيق التكلفة: Proof Report مع isConsistent flag
- [x] تبويب مطابقة GL: GL Reconciliation
- [x] Drill-down هرمي: Item→Invoices، Customer→Invoices→Lines→CostSnapshot
- [x] رسم بياني للاتجاه الزمني في تبويب الفترات

### الاختبارات
- [x] اختبارات getTopBottom (Vitest: 798/798 ✅)
- [x] اختبارات Margin Calculation
- [x] اختبارات getDiscountImpact
- [x] اختبار إثبات: reversed invoices مستبعدة
- [x] اختبار إثبات: cost_snapshot لا يتغير بعد الترحيل
- [x] اختبارات Period Grouping (daily/monthly/quarterly/yearly)
- [x] اختبارات Landing Cost Impact
- [x] اختبارات GL Reconciliation Logic

## POS Enterprise Hardened Spec

### Schema (جداول جديدة)
- [ ] pos_terminals: id, name, branchId, warehouseId, isActive
- [ ] pos_shifts: id, terminalId, cashierId, openTime, closeTime, openingFloat, expectedCash, countedCash, variance, status (open/closed), cashSales, cardSales, cashIn, cashOut, cashRefunds
- [ ] pos_cash_movements: id, shiftId, type (cash_in/cash_out/safe_drop), amount, reason, performedBy, managerApproved, createdAt
- [ ] تحديث sales_invoices: إضافة shiftId, terminalId, cashierId

### Backend (إجراءات الخادم)
- [ ] pos.openShift: فتح وردية جديدة (يمنع إذا وجدت وردية مفتوحة)
- [ ] pos.closeShift: إغلاق الوردية مع حساب الفروقات + قيد محاسبي
- [ ] pos.getActiveShift: جلب الوردية المفتوحة للكاشير/الطرفية
- [ ] pos.cashMovement: Cash In / Cash Out / Safe Drop مع Audit
- [ ] pos.getShiftSummary: ملخص الوردية الحالية
- [ ] تحديث pos.createReceipt: التحقق من وجود وردية مفتوحة + ربط shiftId
- [ ] pos.getTerminals: قائمة الطرفيات
- [ ] تقارير: getShiftReport, getZReport, getCashierPerformance, getPaymentBreakdown, getReturnsReport, getCashMovementsLog, getPOSvsGLReconciliation

### Frontend
- [ ] ShiftManager component: فتح/إغلاق الوردية مع عرض ملخص
- [ ] CashMovementModal: Cash In/Out/Safe Drop مع سبب وكمية
- [ ] تحديث POS.tsx: منع البيع بدون وردية مفتوحة
- [ ] تحديث POS.tsx: عرض معلومات الوردية الحالية في الهيدر
- [ ] تحديث POS.tsx: زر Cash In/Out/Safe Drop
- [ ] CloseShiftModal: إدخال counted_cash + عرض الفروقات
- [ ] صفحة تقارير POS Enterprise: Z-Report, Shift Report, GL Reconciliation

### اختبارات
- [ ] Test: فتح وردية → بيع → إغلاق مع فروقات
- [ ] Test: منع البيع بدون وردية
- [ ] Test: Cash In/Out يظهر في تسوية الوردية
- [ ] Test: قيود محاسبية متوازنة بعد إغلاق الوردية

## POS Enterprise Hardened System (Feb 22, 2026)

- [x] جداول قاعدة البيانات: pos_terminals, pos_shifts, pos_cash_movements
- [x] إضافة shiftId/terminalId/cashierId إلى sales_invoices
- [x] posShift router: 12 إجراء (openShift, closeShift, cashMovement, getZReport, getShiftReport, getShiftSummary, getCashierPerformance, getPOSvsGLReconciliation, getCashMovementsLog, getPaymentBreakdown, getTerminals, createTerminal)
- [x] POS.tsx: ShiftManager component + حماية البيع بدون وردية
- [x] POSReports.tsx: 5 تبويبات Enterprise (Z-Report, Shift List, Cash Movements, GL Reconciliation, Cashier Performance)
- [x] اختبارات Vitest: 852/852 ناجح (0 أخطاء TypeScript)

## ERP Clean Go-Live Initialization

- [ ] Schema: جداول go_live_config, opening_balance_entries, period_locks
- [ ] Router: goLive (cleanDatabase, setOpeningBalances, lockPeriod, getGoLiveStatus, validateBalance)
- [ ] واجهة Go-Live Wizard: 4 خطوات (تنظيف + أرصدة + مراجعة + تفعيل)
- [ ] صفحة Opening Balance Entry: AR/AP/Inventory/Cash/Bank
- [ ] تقرير ميزان المراجعة بعد الأرصدة الافتتاحية
- [ ] مطابقة Inventory GL = Opening Stock Value
- [ ] مطابقة AR/AP Control = Subledger
- [ ] إغلاق الفترات قبل تاريخ Go-Live
- [ ] اختبارات Vitest لنظام Go-Live

## Item Management Enterprise Redesign (Final Spec)

### Schema Migration
- [ ] إضافة last_sale_date, last_purchase_date, default_warehouse_id لجدول products

### Backend (products router)
- [ ] list: إضافة warehouseId filter + lastSaleDate + lastPurchaseDate + avgCost في النتائج
- [ ] list: إضافة stockStatus (below_min / zero / ok) في النتائج
- [ ] create: إضافة defaultWarehouseId, lastSaleDate, lastPurchaseDate
- [ ] updateEnterprise: إضافة defaultWarehouseId
- [ ] getFullDetails: إضافة lastSaleDate, lastPurchaseDate, defaultWarehouseId

### Frontend - Items List (Smart Table Mode)
- [ ] شريط بحث ذكي (F2) مع multi-token search < 200ms
- [ ] فلاتر: Category / Item Type / Active-Inactive / Warehouse
- [ ] زر + New Item
- [ ] Toggle: Advanced View
- [ ] أعمدة أساسية: Code / Name / Stock / Retail / Wholesale / Status / Actions
- [ ] أعمدة متقدمة: SKU / Moving Avg Cost / VAT% / Category / Last Sale / Last Purchase / Min Stock
- [ ] مؤشرات مخزون: أحمر (أقل من الحد) / رمادي (صفر) / Tooltip (هامش%)
- [ ] Quick Action Dropdown (⚡): Edit / Item Card / Movement Ledger / Print Barcode / Activate-Deactivate

### Frontend - Item Create/Edit (Smart Single Page)
- [ ] Section A: Basic Info (Name AR/EN / Code / Type / Category / Warehouse / Active)
- [ ] Section B: Pricing (Retail / Wholesale / Last Purchase / Allow Below Cost / Max Discount / Margin Preview)
- [ ] Section C: Units of Measure (Modal-based: Unit Name / Conversion / Barcode / Default Selling)
- [ ] Section D: VAT Configuration (Standard 15% / Zero / Exempt / Out of Scope)
- [ ] Section E: Advanced Settings (Collapsible): Inventory/Revenue/COGS Accounts + Min Stock + Allow Negative + Bundle Components
- [ ] اختصارات لوحة المفاتيح: F1=New / F2=Save / F3=Save&New / F6=Search / Esc=Close / Enter=Next Field

### Tests
- [ ] إنشاء صنف Stock مع سعر تجزئة وجملة
- [ ] إضافة وحدة إضافية مع باركود
- [ ] إنشاء صنف Service
- [ ] إنشاء صنف Bundle
- [ ] محاولة تغيير نوع الصنف بعد بيع → يجب أن تفشل
- [ ] التحقق من عرض هامش الربح
- [ ] التحقق من سرعة البحث < 200ms

## Item Management Enterprise (مكتمل - الجلسة الحالية)
- [x] Smart Table Mode: فلاتر متقدمة (تصنيف، نوع، حالة، مستودع)
- [x] Smart Search: بحث متعدد الكلمات < 200ms (اسم + كود + SKU + باركود)
- [x] Stock Indicators: أحمر/رمادي مع tooltip للهامش
- [x] Quick Action Dropdown: تعديل + بطاقة + حركات + باركود + تفعيل/تعطيل
- [x] Advanced View Toggle: أعمدة إضافية (SKU، متوسط تكلفة، ضريبة، تصنيف، آخر بيع/شراء)
- [x] Smart Single Page Form: 5 أقسام (أساسي، تسعير، وحدات، ضريبة، متقدم)
- [x] Margin Preview: هامش التجزئة والجملة + تحذير أقل من التكلفة
- [x] Collapsible Advanced Settings: حسابات GL + مخزون + سياسات
- [x] Keyboard Shortcuts: F1/F2/F3/F6/Esc
- [x] Data Integrity: قفل الحقول بعد الترحيل
- [x] اختبارات Vitest: 1000/1000 ناجح (+101 اختبار جديد)

## Item Management Enterprise (مكتمل - الجلسة الحالية)
- [x] Smart Table Mode: فلاتر متقدمة (تصنيف، نوع، حالة، مستودع)
- [x] Smart Search: بحث متعدد الكلمات < 200ms
- [x] Stock Indicators: أحمر/رمادي مع tooltip للهامش
- [x] Quick Action Dropdown: تعديل + بطاقة + حركات + باركود + تفعيل/تعطيل
- [x] Advanced View Toggle: أعمدة إضافية
- [x] Smart Single Page Form: 5 أقسام
- [x] Margin Preview: هامش التجزئة والجملة
- [x] Collapsible Advanced Settings: حسابات GL
- [x] Keyboard Shortcuts: F1/F2/F3/F6/Esc
- [x] Data Integrity: قفل الحقول بعد الترحيل
- [x] اختبارات Vitest: 1000/1000 ناجح

## وحدات القياس في نموذج إضافة الصنف
- [x] إضافة قسم وحدات القياس الفرعية مباشرةً في نموذج إضافة الصنف الجديد (قبل الحفظ)
- [x] تحديث Backend لحفظ الوحدات الفرعية عند إنشاء الصنف

## Multi-UOM 1-Step Creation (Final Standard)
- [ ] Backend: products.create يقبل units[] ضمن transaction واحدة
- [ ] Frontend: جدول UOM دائم الظهور في نموذج الإضافة (قبل الحفظ)
- [ ] Frontend: حساب سعر الوحدة الفرعية تلقائياً (سعر الأساسية × نسبة التحويل)
- [ ] Frontend: تحقق inline (تكرار الاسم، تكرار الباركود، نسبة التحويل)
- [ ] Frontend: Ctrl+S / F2 يحفظ الصنف + الوحدات في طلب واحد

## إصلاح NaN وإكمال شبكة UOM (الجلسة الحالية)

- [x] إصلاح calcLine في SalesCreate.tsx: Number() || 0 لجميع الحقول الرقمية
- [x] إصلاح formatCurrency() لتقبل undefined/null بأمان
- [x] إصلاح fmt() لتقبل undefined/null بأمان
- [x] إصلاح movingAvgCost null من قاعدة البيانات
- [x] إضافة useEffect لمراقبة سعر الوحدة الأساسية وتحديث أسعار جميع وحدات UOM تلقائياً
- [x] إضافة علامات retailOverridden/wholesaleOverridden لتتبع التجاوزات اليدوية
- [x] نقل خانة "وحدة البيع الافتراضية" داخل الشبكة كعمود inline
- [x] اختبارات Vitest: 1167/1167 ناجح (لا تراجع)

## COA Enterprise Final Lock (الجلسة الحالية) ✅

### شجرة الحسابات
- [x] فحص COA الحالي وتحديد الحسابات الناقصة
- [x] إضافة: Sales Revenue — Retail (إيرادات التجزئة) — كود 4101-R
- [x] إضافة: Sales Revenue — Wholesale (إيرادات الجملة) — كود 4101-W
- [x] إضافة: Cash Short Expense (عجز الصندوق) — كود 5109
- [x] إضافة: Cash Over Income (زيادة الصندوق) — كود 4105
- [x] إضافة: Rounding Difference (فرق الكسور) — كود 4106
- [x] إضافة: Misc Income (إيرادات متنوعة) — كود 4107
- [x] إضافة: Opening Balance Equity — كود 3102
- [x] إضافة: Input VAT Recoverable — كود 2101-I

### Default Account Mapping
- [x] تحديث system_settings: revenue_retail_account_id = 90001
- [x] تحديث system_settings: revenue_wholesale_account_id = 90002
- [x] تحديث system_settings: cash_short_account_id = 90003
- [x] تحديث system_settings: cash_over_account_id = 90004
- [x] تحديث system_settings: rounding_account_id = 90005

### Revenue Split Logic
- [x] تحديث accounting-engine.ts: resolveRevenueAccount() + resolveRevenueLabel()
- [x] تحديث sales.ts: جلب customer_type وتمريره لـ postSaleJournalEntry
- [x] تحديث postSaleJournalEntry: اختيار حساب الإيراد بناءً على customer_type
- [x] تحديث postReturnJournalEntry: عكس نفس حساب الإيراد الأصلي

### واجهة المستخدم
- [x] تحديث Accounting.tsx: عمود "التصنيف الفرعي" مع Badge ملوّن لكل نوع

### الاختبارات
- [x] Test: resolveRevenueAccount('retail') → 90001 ✅
- [x] Test: resolveRevenueAccount('wholesale') → 90002 ✅
- [x] Test: null/undefined → retail (افتراضي) ✅
- [x] Test: retail ≠ wholesale (حسابات مستقلة) ✅
- [x] 12 اختبار جديد في accounting-engine.test.ts
- [x] إجمالي: 1179/1179 ✅

## Phase-6: KSA VAT & ZATCA Compliance — HARD LOCKED ✅

- [x] TEST 1: محرك تصنيف الضريبة (STANDARD_15, ZERO_RATED, EXEMPT, OUT_OF_SCOPE) — PASS
- [x] TEST 2: ترحيل ضريبة مخرجات المبيعات (Dr AR=1150, Cr Revenue=1000, Cr VAT Output 2102=150) — PASS
- [x] TEST 3: ترحيل ضريبة مدخلات المشتريات (Dr Inventory=1000, Dr VAT Input 1106=150, Cr AP=1150) — PASS
- [x] TEST 4: تقرير ضريبة القيمة المضافة السعودي (Output=1350, Input=300, Net=1050) — PASS
- [x] TEST 5: قالب الفاتورة الضريبية B2B + B2C (جميع الحقول المطلوبة موجودة) — PASS
- [x] TEST 6: رمز QR وفق معايير ZATCA TLV (5 حقول مشفرة وفُكَّ تشفيرها بنجاح) — PASS
- [x] TEST 7: النزاهة وآليات القفل (audit_logs، قفل الفترة، قفل ZATCA) — PASS
- [x] إصلاح الخطأ الحرج: taxRate في SalesCreate.tsx السطر 338 يعيّن الضريبة بناءً على vatType
- [x] تقرير الإقفال الصارم: Phase6_VAT_ZATCA_HardLock_Report.pdf

## Phase-5: POS Hard Verification — قيد التنفيذ

- [ ] TEST 1: POS Session/Shifts (فتح/إغلاق الوردية، حساب الفائض/العجز، الترحيل المحاسبي)
- [ ] TEST 2: Fast Item Entry (Barcode + Smart Search < 200ms)
- [ ] TEST 3: Multi-UOM في POS (تغيير الوحدة، خصم المخزون بالوحدة الأساسية)
- [ ] TEST 4: Pricing Rule (Retail vs Wholesale)
- [ ] TEST 5: VAT & ZATCA في إيصال POS (QR Code + فك التشفير)
- [ ] TEST 6: Accounting Posting Integrity (Dr Cash, Cr Revenue, Cr VAT, Dr COGS, Cr Inventory)
- [ ] TEST 7: Refund/Return في POS (عكس الإيرادات + VAT + COGS + المخزون)
- [ ] TEST 8: Policies/Blocking (مخزون سالب، بيع بأقل من التكلفة، صنف محظور، PIN الخصم)
- [ ] TEST 9: Online-First Graceful Handling (لا تجمد UI، رسالة خطأ واضحة)
- [ ] تقرير الإقفال الصارم: Phase5_POS_HardLock_Report.pdf

## Phase-5: POS Hard Verification — HARD LOCKED ✅

- [x] TEST 1: POS Shifts (فتح/إغلاق/فارق نقدي/ترحيل GL)
- [x] TEST 2: Fast Item Entry (بحث متعدد الرموز/باركود/كود)
- [x] TEST 3: Multi-UOM (وحدات متعددة/خصم المخزون بالوحدة الأساسية)
- [x] TEST 4: Pricing Rules (تجزئة/جملة)
- [x] TEST 5: VAT & ZATCA (ضريبة/QR TLV)
- [x] TEST 6: Accounting Posting (Dr Cash/Cr Revenue/Cr VAT/Dr COGS/Cr Inventory)
- [x] TEST 7: Refund/Return (مرتجع مرتبط/قيد عكسي/عكس VAT)
- [x] TEST 8: Policies (مخزون سالب/صنف محظور/أقل من التكلفة/حد الخصم)
- [x] TEST 9: Online-First (معالجة الأخطاء/UI غير معلق/اشتراط الوردية)
- [x] إضافة index على products.barcode لتسريع البحث
- [x] تقرير Phase5_POS_HardLock_Report.pdf
- [x] Checkpoint محفوظ

## POS Auto Wholesale Price — HARD LOCKED ✅ (10/10 Vitest + 4 Scenarios)
## POS Auto Wholesale Price (Minimal Change)
- [x] getPrice helper: يُرجع retail/wholesale/auto_calc بناءً على customerType
- [x] addToCart: يستخدم getPrice عند إضافة صنف
- [x] unit change: يُعيد حساب السعر عبر getPrice
- [x] customer change repricing: يُعيد حساب كل السطور غير اليدوية
- [x] priceSource field: 'retail' | 'wholesale' | 'manual' | 'auto_calc'
- [x] isManualPrice flag: يمنع الكتابة فوق السعر اليدوي
- [x] اختبارات التحقق (4 سيناريوهات) — جميعها PASS ✅

## Phase-7: Advanced Profitability Hard Verification — HARD LOCKED ✅ (30/30 PASS)
## Phase-7: Advanced Profitability Hard Verification
- [x] TEST 1: Item Profitability (cost_snapshot immutability)
- [x] TEST 2: Customer Profitability (retail + wholesale)
- [x] TEST 3: Period Comparison (Month A vs B)
- [x] TEST 4: Sales by Department
- [x] TEST 5: Salesperson Report
- [x] TEST 6: AR Aging Report (reconcile vs GL)
- [x] TEST 7: Inventory Margin Consistency (GL reconciliation)

## Phase-8: Production Hardening — ENTERPRISE PRODUCTION READY v1.0
- [x] TEST 1: Database Indexing Review (22 indexes — all PASS)
- [x] TEST 2: Query Performance (all < 500ms)
- [x] TEST 3: Load Test (10 concurrent POS — 0 errors, 10/10 unique)
- [x] TEST 4: Transaction Isolation & Atomicity (compensating rollback)
- [x] TEST 5: Concurrency Safety (5 concurrent deductions — consistent)
- [x] TEST 6: Backup Strategy (TiDB Cloud managed)
- [x] TEST 7: Logging & Monitoring (53 audit records)
- [x] TEST 8: Production Config (all env vars + Zod + error handler)
- [x] Phase-8 Hard Lock: 51/51 PASS — ENTERPRISE PRODUCTION READY v1.0

## UI Restructure — Hybrid Smart ERP Layout
- [x] Sidebar: 8 logical groups (Dashboard, Sales, POS, Purchases, Inventory, Accounting, Settings, Shortcuts)
- [x] Unified PageHeader component with New/Save/Edit/Print/Search actions
- [x] PageHeader applied to: Sales, Purchases, Products, Customers, Suppliers, Inventory, Accounting, Payments, ReceiptVoucher, Reports, Settings, Approvals
- [x] Auto-expand active group in sidebar
- [x] Consistent spacing and visual cleanup
- [x] No routes broken, no logic changed

## Item Master UI Restructure
- [ ] إزالة تخطيط Tabs من شاشة إدارة الأصناف
- [ ] تحويل إلى 5 أقسام رأسية: Basic Info, Units & Pricing, VAT, Inventory & Accounting, Bundle Components
- [ ] جدول Units & Pricing دائم الظهور (لا يُخفى)
- [ ] إضافة PageHeader موحد (New/Save/Edit/Print Label/Search)
- [ ] تنظيف بصري: تقليل المسافات الزائدة، إزالة الأزرار المكررة
- [ ] الحفاظ على جميع منطق العمل (UOM, Pricing, VAT, Accounting)

## Item Master UI Restructure — Full Page Layout
- [x] تحويل نموذج الصنف من Dialog إلى صفحة كاملة (Full Page Form)
- [x] القسم الأول: البيانات الأساسية (الاسم، الكود، SKU، الباركود، النوع، الوحدة، المستودع، التصنيف، المورد)
- [x] القسم الثاني: وحدات القياس والتسعير — دائم الظهور (جدول UOM مع الأعمدة: الوحدة، نسبة التحويل، الباركود، تجزئة، جملة، افتراضي)
- [x] القسم الثالث: ضريبة القيمة المضافة (ZATCA)
- [x] القسم الرابع: المخزون والمحاسبة (ربط GL، حدود المخزون، المخزون السالب)
- [x] القسم الخامس: مكونات الباقة (شرطي — للباقات فقط)
- [x] شريط إجراءات علوي ثابت (رجوع، حفظ، حفظ وجديد) + شريط سفلي
- [x] اختصارات لوحة المفاتيح: F1 جديد، F2 حفظ، F3 حفظ وجديد، F6 بحث، Esc إغلاق
- [x] معاينة الهامش (Margin Preview) في الوقت الفعلي
- [x] حساب أسعار الوحدات الفرعية تلقائياً من الوحدة الأساسية
- [x] لا تغيير في منطق العمل أو محرك التسعير أو VAT أو المحاسبة

## Items Screen — Mode Badge + Keyboard Standardization
- [ ] Mode Badge: عرض/تعديل/جديد بجانب عنوان الصفحة
- [ ] F2 = New, F3 = Edit, F8 = Save, Esc = Back
- [ ] Dirty Protection: تأكيد عند الخروج بتغييرات غير محفوظة
- [ ] إزالة F3 shortcut من زر "Save & New" (الزر يبقى)
- [ ] سلوك كل وضع (Create/View/Edit) موثّق ومطبّق

## URGENT FIX — Select.Item empty value crash (SalesCreate)
- [x] إصلاح جميع SelectItem ذات value="" في SalesCreate.tsx
- [x] التحقق من TypeScript وغياب الخطأ

## Gold Standard #3 — PurchaseCreate.tsx (Blueprint v1)
- [ ] PURCHASE_INVOICE_FORM scope في shortcutRegistry.ts
- [ ] Mode Badge (عرض/تعديل/جديد) في PurchaseCreate.tsx
- [ ] isDirty state + markDirty على Header وبنود الفاتورة
- [ ] Dirty Protection Dialog (F2/Esc مع تغييرات غير محفوظة)
- [ ] استبدال raw addEventListener بـ useKeyboardShortcuts hook
- [ ] Layout Standard: تطابق بصري مع SalesCreate Gold Standard
- [ ] TypeScript 0 أخطاء + 1189/1189 اختبار ناجح

## Gold Standard #3 — PurchaseCreate.tsx Blueprint v1
- [x] إضافة PURCHASE_INVOICE_FORM scope في shortcutRegistry.ts + KeyboardShortcutsHelp.tsx
- [x] Mode Badge (جديد/تعديل/عرض) في toolbar
- [x] isDirty state + markDirty على جميع Header fields وبنود الفاتورة
- [x] Dirty Protection Dialog (حوار تأكيد عند التنقل مع تغييرات غير محفوظة)
- [x] استبدال raw keyboard listener بـ useKeyboardShortcuts المركزي
- [x] handleNew + handleBack مع confirmDiscardChanges
- [x] TypeScript: 0 أخطاء | Tests: 1189/1189 ✅

## POS — Enterprise UI Gold Standard
- [ ] إضافة POS_SCOPE في shortcutRegistry.ts + KeyboardShortcutsHelp.tsx
- [ ] Mode Badge (جديد/معدَّل/مكتمل) في POS header
- [ ] Dirty Protection Dialog عند Esc/New/تغيير العميل مع سلة غير فارغة
- [ ] هيكل Enterprise: Header + Cart Grid + Search Panel + Totals Bar
- [ ] Global Smart Search: name/SKU/barcode + multi-token partial (debounce 150ms)
- [ ] Multi-UOM per line: unit selector دائماً متاح
- [ ] Price auto-select by customer type (Retail/Wholesale)
- [ ] Toggle: عرض آخر سعر بيع لهذا العميل
- [ ] Fast scan experience: إضافة بند < 50ms
- [ ] useKeyboardShortcuts المركزي بدلاً من raw listeners
- [ ] TypeScript: 0 أخطاء | Tests: 1189/1189 ✅
- [ ] Screenshots: POS main + payment + receipt print preview

## [x] POS — Enterprise UI Gold Standard (Blueprint v1)
- [x] Mode Badge: New / Dirty (cart count) / Completed
- [x] Dirty Protection Dialog: تحذير عند F1/Esc مع سلة غير فارغة
- [x] POS_SCOPE في shortcutRegistry.ts + KeyboardShortcutsHelp.tsx
- [x] useKeyboardShortcuts (DocumentHandlers): F1=جديد، F6=دفع، F2=بحث صنف، F3=بحث عميل، Esc=إغلاق
- [x] Smart Search مع debounce 150ms (لا تجميد UI على كل حرف)
- [x] Enter على نتيجة واحدة = إضافة فورية (< 50ms)
- [x] Multi-UOM badge per line + price source badge (retail/wholesale/manual/auto_calc)
- [x] Price auto-select by customer type (Retail/Wholesale) + إعادة تسعير السلة عند تغيير العميل
- [x] Last sold price toggle (History icon)
- [x] Warehouse selector في الـ header (trpc.inventory.getWarehouses)
- [x] TypeScript: 0 أخطاء | Tests: 1189/1189 ✅

## Sidebar Collapsible Refactor (UI Only)
- [ ] Expanded mode: 240px — icons + labels + submenus
- [ ] Collapsed mode: 70px — icons only + hover popover
- [ ] CSS transition فقط (لا re-render، لا API calls)
- [ ] localStorage لحفظ حالة الـ sidebar
- [ ] هيكل المجموعات: Dashboard / Sales / POS / Purchases / Inventory / Accounting / Settings
- [ ] تحسين التصميم: تباعد متسق + أيقونات منسقة + بدون ظلال ثقيلة
- [ ] TypeScript: 0 أخطاء
- [ ] Screenshots: expanded + collapsed + module open

## Item Form SMACC Redesign (UI Only)
- [ ] قراءة ItemEdit.tsx وتحليل الهيكل الحالي
- [ ] بناء SectionNav component (يسار لاصق + IntersectionObserver + عداد أخطاء)
- [ ] إعادة هيكلة ItemEdit.tsx: 5 أقسام مكدسة بدون tabs
- [ ] Sticky Action Bar (Save / Back)
- [ ] UOM Table compact + 2-col grid
- [ ] التحقق من TypeScript والاختبارات

## Item Create/Edit — Units Master + Large-First Flow + VAT Helper (UI Only)
- [ ] A) استبدال free-text بـ Select من Units Master + Quick Add Unit modal
- [ ] B) Large-First Flow: Base Unit Row + Larger Units Grid + Auto-calc + Calc Source Badge
- [ ] C) VAT-Inclusive Helper: F7 Popover + Net = Gross/(1+rate) + Dirty integration
- [ ] التحقق من TypeScript والاختبارات
- [ ] أخذ Screenshots المطلوبة (Units grid + VAT helper)

## [x] ItemEdit — تبديل ترتيب: التسعير قبل وحدات القياس

## [x] ItemEdit — إضافة زر "نسخ الصنف" في Sticky Action Bar

## UOM Conversion — Fraction Input + Direction + Default/Stock Unit
- [x] A) ratio input يقبل كسور a/b + helper text + validation
- [x] B) Direction Toggle per UOM row
- [x] C) Default Unit + Stock Unit selectors (localStorage)

## ItemEdit Final UX Fix Package (A→F)
- [x] A) ترتيب الأقسام: البيانات الأساسية → التسعير → وحدات القياس → المخزون → الموردون (صحيح بالفعل)
- [x] B) Units من Master (Select) + Quick Add "+" inline
- [x] C) Fraction Input (1/20) + Normalization + Helper text
- [x] D) Auto-calc من الوحدة الكبيرة: base = price ÷ ratio + Calc Source Badge + تطبيق button
- [x] E) Default Unit + Stock Display Unit selectors (DB fields + localStorage)
- [x] F) Duplicate Item Button (موجود من checkpoint سابق)

## Bug Fix: سعر البيع بالتجزئة يتراكم (020001·)
- [x] تشخيص سبب تراكم القيم في حقل سعر البيع بالتجزئة
- [x] إضافة onFocus select لجميع حقول الأسعار (retailPrice, wholesalePrice, costPrice, minPrice)

## UOM Price Auto-calc Enhancement
- [x] عرض القيمة المحسوبة مباشرة في حقول التجزئة/الجملة (ليس placeholder)
- [x] تمييز الحقول التلقائية بلون أزرق
- [x] زر ↻ لإعادة الحساب التلقائي بعد التعديل اليدوي
- [x] helper text: تلقائي (X) / يدوي (تلقائي: X)
- [x] onFocus select على جميع حقول الأسعار في UOM

## Below-Cost Warning in UOM Prices
- [x] تحذير أحمر عند سعر التجزئة/الجملة اليدوي < التكلفة المحسوبة في UOM
- [x] تحذير في حقول الأسعار الأساسية (retailPrice < costPrice)

## Global Numeric Input Fix (Bidi + 2-Decimal)
- [ ] A) تحديث Input component: inputMode=decimal + lang=en + unicode-bidi + font-variant-numeric
- [ ] A) إضافة CSS class .numeric-input في index.css
- [ ] B) إنشاء utility: formatMoney2(value) + parseNumeric(text) في client/src/lib/numericUtils.ts
- [ ] B) إنشاء MoneyInput component: onBlur → format 2 decimals, onFocus → raw value
- [ ] C) تطبيق MoneyInput على حقول الأسعار في ItemEdit.tsx
- [ ] C) تطبيق MoneyInput على حقول الأسعار في فواتير البيع والشراء
- [ ] C) تطبيق MoneyInput على حقول الأسعار في POS
- [ ] D) TypeScript + Vitest + Screenshots للتحقق

## SKU Optional (UI Only)
- [x] Task 1: تنظيف sku/notes/englishName الفارغة قبل الإرسال (cleanStr helper)
- [x] Task 2: تحويل أخطاء JSON خام إلى رسائل عربية ودية (friendlyError + mapErrMsg)
