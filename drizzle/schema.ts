import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  decimal,
  boolean,
  json,
  bigint,
  date,
  tinyint,
} from "drizzle-orm/mysql-core";

// ============================================================
// USERS & ROLES
// ============================================================
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["admin", "accountant", "sales", "warehouse", "user"]).default("user").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ============================================================
// WAREHOUSES
// ============================================================
export const warehouses = mysqlTable("warehouses", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 200 }).notNull(),
  nameEn: varchar("nameEn", { length: 200 }),
  address: text("address"),
  isDefault: boolean("isDefault").default(false).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// PRODUCT CATEGORIES
// ============================================================
export const categories = mysqlTable("categories", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 200 }).notNull(),
  nameEn: varchar("nameEn", { length: 200 }),
  parentId: int("parentId"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// UNITS OF MEASURE
// ============================================================
export const units = mysqlTable("units", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 100 }).notNull(),
  nameEn: varchar("nameEn", { length: 100 }),
  isActive: boolean("isActive").default(true).notNull(),
});

// ============================================================
// PRODUCTS / ITEMS
// ============================================================
export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  sku: varchar("sku", { length: 100 }).notNull(),
  itemType: mysqlEnum("item_type", ["stock", "service", "bundle"]).default("stock").notNull(),
  pricingMode: mysqlEnum("pricing_mode", ["fixed", "manual"]).default("fixed"),
  baseUnitName: varchar("base_unit_name", { length: 50 }).default("\u0642\u0637\u0639\u0629").notNull(),
  defaultSupplierId: int("default_supplier_id"),
  barcode: varchar("barcode", { length: 100 }),
  nameAr: varchar("nameAr", { length: 300 }).notNull(),
  nameEn: varchar("nameEn", { length: 300 }),
  categoryId: int("categoryId"),
  unitId: int("unitId"),
  costPrice: decimal("costPrice", { precision: 15, scale: 4 }).default("0").notNull(),
  retailPrice: decimal("retailPrice", { precision: 15, scale: 4 }).default("0").notNull(),
  wholesalePrice: decimal("wholesalePrice", { precision: 15, scale: 4 }).default("0"),
  minPrice: decimal("minPrice", { precision: 15, scale: 4 }).default("0"),
  taxRate: decimal("taxRate", { precision: 5, scale: 2 }).default("15.00"),
  minStock: decimal("minStock", { precision: 15, scale: 4 }).default("0"),
  maxStock: decimal("maxStock", { precision: 15, scale: 4 }),
  description: text("description"),
  isActive: boolean("isActive").default(true).notNull(),
  trackInventory: boolean("trackInventory").default(true).notNull(),
  vatType: mysqlEnum("vat_type", ["STANDARD_15", "ZERO_RATED", "EXEMPT", "OUT_OF_SCOPE"]).default("STANDARD_15"),
  allowBelowCost: boolean("allow_below_cost").default(false),
  maxDiscountPercent: decimal("max_discount_percent", { precision: 5, scale: 2 }).default("100"),
  inventoryAccountId: int("inventory_account_id"),
  cogsAccountId: int("cogs_account_id"),
  revenueAccountId: int("revenue_account_id"),
  allowNegativeStockOverride: boolean("allow_negative_stock_override"),
  hasPostedTransaction: boolean("has_posted_transaction").default(false),
  lastPurchasePrice: decimal("last_purchase_price", { precision: 15, scale: 4 }),
  lastSaleDate: timestamp("last_sale_date"),
  lastPurchaseDate: timestamp("last_purchase_date"),
  defaultWarehouseId: int("default_warehouse_id"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// PRODUCT UNITS (Multi-UOM per Item)
// ============================================================
export const productUnits = mysqlTable("product_units", {
  id: int("id").autoincrement().primaryKey(),
  productId: int("product_id").notNull(),
  unitName: varchar("unit_name", { length: 100 }).notNull(),
  conversionRatio: int("conversion_ratio").default(1).notNull(),
  barcode: varchar("barcode", { length: 100 }),
  isBaseUnit: boolean("is_base_unit").default(false).notNull(),
  isDefaultSales: boolean("is_default_sales").default(false).notNull(),
  isDefaultPurchase: boolean("is_default_purchase").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});
export type ProductUnit = typeof productUnits.$inferSelect;

// ============================================================
// BUNDLE COMPONENTS
// ============================================================
export const bundleComponents = mysqlTable("bundle_components", {
  id: int("id").autoincrement().primaryKey(),
  bundleItemId: int("bundle_item_id").notNull(),
  componentItemId: int("component_item_id").notNull(),
  qtyInBaseUnit: decimal("qty_in_base_unit", { precision: 15, scale: 4 }).notNull(),
  sortOrder: int("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});
export type BundleComponent = typeof bundleComponents.$inferSelect;

// ============================================================
// INVENTORY (Stock per Warehouse)
// ============================================================
export const inventory = mysqlTable("inventory", {
  id: int("id").autoincrement().primaryKey(),
  productId: int("productId").notNull(),
  warehouseId: int("warehouseId").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).default("0").notNull(),
  avgCost: decimal("avgCost", { precision: 15, scale: 4 }).default("0").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// INVENTORY MOVEMENTS
// ============================================================
export const inventoryMovements = mysqlTable("inventory_movements", {
  id: int("id").autoincrement().primaryKey(),
  productId: int("productId").notNull(),
  warehouseId: int("warehouseId").notNull(),
  type: mysqlEnum("type", ["in", "out", "transfer", "adjustment", "return", "disposal", "opening", "bundle_out", "bundle_return"]).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  unitCost: decimal("unitCost", { precision: 15, scale: 4 }).default("0"),
  totalCost: decimal("totalCost", { precision: 15, scale: 4 }).default("0"),
  referenceType: varchar("referenceType", { length: 50 }),
  referenceId: int("referenceId"),
  notes: text("notes"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// CUSTOMERS
// ============================================================
export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 300 }).notNull(),
  nameEn: varchar("nameEn", { length: 300 }),
  phone: varchar("phone", { length: 20 }),
  phone2: varchar("phone2", { length: 20 }),
  email: varchar("email", { length: 320 }),
  address: text("address"),
  taxNumber: varchar("taxNumber", { length: 50 }),
  creditLimit: decimal("creditLimit", { precision: 15, scale: 4 }).default("0"),
  paymentTerms: int("paymentTerms").default(0),
  balance: decimal("balance", { precision: 15, scale: 4 }).default("0").notNull(),
  salesRepId: int("salesRepId"),
  priceListId: int("priceListId"),
  blockCustomer: boolean("blockCustomer").default(false).notNull(),
  allowCreditSales: boolean("allowCreditSales").default(true).notNull(),
  creditDays: int("creditDays").default(30).notNull(),
  showLastPrice: boolean("showLastPrice").default(true).notNull(),
  creditBalance: decimal("creditBalance", { precision: 15, scale: 4 }).default("0").notNull(),
  departmentId: int("departmentId"),
  customerType: mysqlEnum("customer_type", ["retail", "wholesale"]).default("retail").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// SUPPLIERS
// ============================================================
export const suppliers = mysqlTable("suppliers", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 300 }).notNull(),
  nameEn: varchar("nameEn", { length: 300 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  address: text("address"),
  taxNumber: varchar("taxNumber", { length: 50 }),
  balance: decimal("balance", { precision: 15, scale: 4 }).default("0").notNull(),
  paymentTerms: int("paymentTerms").default(0),
  creditDays: int("creditDays").default(30),
  creditLimit: decimal("creditLimit", { precision: 15, scale: 4 }).default("0"),
  creditBalance: decimal("creditBalance", { precision: 15, scale: 4 }).default("0").notNull(),
  allowCreditPurchases: boolean("allowCreditPurchases").default(true),
  blockSupplier: boolean("blockSupplier").default(false),
  glAccountId: int("glAccountId"),
  isActive: boolean("isActive").default(true).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// SALES INVOICES
// ============================================================
export const salesInvoices = mysqlTable("sales_invoices", {
  // POS Shift fields
  // shiftId, terminalId, cashierId added via ALTER TABLE migration
  id: int("id").autoincrement().primaryKey(),
  invoiceNumber: varchar("invoiceNumber", { length: 50 }).notNull().unique(),
  type: mysqlEnum("type", ["sale", "return"]).default("sale").notNull(),
  invoiceCategory: mysqlEnum("invoice_category", ["B2B", "B2C"]).default("B2C"),
  customerId: int("customerId"),
  warehouseId: int("warehouseId").notNull(),
  salesRepId: int("salesRepId"),
  invoiceDate: timestamp("invoiceDate").defaultNow().notNull(),
  dueDate: timestamp("dueDate"),
  subtotal: decimal("subtotal", { precision: 15, scale: 4 }).default("0").notNull(),
  discountAmount: decimal("discountAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  discountPercent: decimal("discountPercent", { precision: 5, scale: 2 }).default("0"),
  taxAmount: decimal("taxAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  totalAmount: decimal("totalAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  paidAmount: decimal("paidAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  remainingAmount: decimal("remainingAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  status: mysqlEnum("status", ["draft", "posted", "paid", "partial", "cancelled", "reversed"]).default("draft").notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "credit", "card", "bank", "cheque", "mixed"]).default("cash"),
  notes: text("notes"),
  originalInvoiceId: int("originalInvoiceId"),
  returnReason: text("returnReason"),
  createdBy: int("createdBy"),
  postedBy: int("postedBy"),
  postedAt: timestamp("postedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// SALES INVOICE LINES
// ============================================================
export const salesInvoiceLines = mysqlTable("sales_invoice_lines", {
  id: int("id").autoincrement().primaryKey(),
  invoiceId: int("invoiceId").notNull(),
  productId: int("productId").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  unitPrice: decimal("unitPrice", { precision: 15, scale: 4 }).notNull(),
  costPrice: decimal("costPrice", { precision: 15, scale: 4 }).default("0"),
  discountPercent: decimal("discountPercent", { precision: 5, scale: 2 }).default("0"),
  discountAmount: decimal("discountAmount", { precision: 15, scale: 4 }).default("0"),
  taxRate: decimal("taxRate", { precision: 5, scale: 2 }).default("15.00"),
  taxAmount: decimal("taxAmount", { precision: 15, scale: 4 }).default("0"),
  lineTotal: decimal("lineTotal", { precision: 15, scale: 4 }).notNull(),
  notes: text("notes"),
  isBundleLine: boolean("is_bundle_line").default(false),
  bundleCostSnapshot: decimal("bundle_cost_snapshot", { precision: 15, scale: 4 }).default("0"),
  unitId: int("unit_id"),
  unitName: varchar("unit_name", { length: 100 }),
  unitConversionRatio: int("unit_conversion_ratio").default(1),
});

// ============================================================
// PURCHASE INVOICES
// ============================================================
export const purchaseInvoices = mysqlTable("purchase_invoices", {
  id: int("id").autoincrement().primaryKey(),
  invoiceNumber: varchar("invoiceNumber", { length: 50 }).notNull().unique(),
  type: mysqlEnum("type", ["purchase", "return"]).default("purchase").notNull(),
  supplierId: int("supplierId").notNull(),
  warehouseId: int("warehouseId").notNull(),
  invoiceDate: timestamp("invoiceDate").defaultNow().notNull(),
  dueDate: timestamp("dueDate"),
  subtotal: decimal("subtotal", { precision: 15, scale: 4 }).default("0").notNull(),
  discountAmount: decimal("discountAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  taxAmount: decimal("taxAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  totalAmount: decimal("totalAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  paidAmount: decimal("paidAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  remainingAmount: decimal("remainingAmount", { precision: 15, scale: 4 }).default("0").notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "credit", "bank", "cheque", "transfer", "mixed"]).default("cash"),
  additionalExpenses: decimal("additionalExpenses", { precision: 15, scale: 4 }).default("0"),
  additionalExpensesDesc: text("additionalExpensesDesc"),
  expenseAllocationMethod: mysqlEnum("expense_allocation_method", ["by_value", "by_qty"]).default("by_value"),
  originalInvoiceId: int("originalInvoiceId"),
  returnReason: text("returnReason"),
  discountPercent: decimal("discountPercent", { precision: 5, scale: 2 }).default("0"),
  status: mysqlEnum("status", ["draft", "posted", "paid", "partial", "cancelled", "reversed"]).default("draft").notNull(),
  // Reversal fields
  reversalOf: int("reversal_of"),
  reversedBy: int("reversed_by"),
  reversedAt: timestamp("reversed_at"),
  isReversed: boolean("is_reversed").default(false),
  // Supplier invoice reference
  supplierInvoiceNumber: varchar("supplier_invoice_number", { length: 100 }),
  allocationMode: mysqlEnum("allocation_mode", ["auto", "manual"]).default("auto"),
  notes: text("notes"),
  createdBy: int("createdBy"),
  postedBy: int("postedBy"),
  postedAt: timestamp("postedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
// ============================================================
// PURCHASE INVOICE LINES
// ============================================================
export const purchaseInvoiceLines = mysqlTable("purchase_invoice_lines", {
  id: int("id").autoincrement().primaryKey(),
  invoiceId: int("invoiceId").notNull(),
  productId: int("productId").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  unitCost: decimal("unitCost", { precision: 15, scale: 4 }).notNull(),
  taxRate: decimal("taxRate", { precision: 5, scale: 2 }).default("15.00"),
  taxAmount: decimal("taxAmount", { precision: 15, scale: 4 }).default("0"),
   discountPercent: decimal("discountPercent", { precision: 5, scale: 2 }).default("0"),
  discountAmount: decimal("discountAmount", { precision: 15, scale: 4 }).default("0"),
  unitId: int("unitId"),
  unitName: varchar("unitName", { length: 100 }),
  unitConversionRatio: decimal("unitConversionRatio", { precision: 10, scale: 4 }).default("1"),
  costSnapshot: decimal("costSnapshot", { precision: 15, scale: 4 }).default("0"),
  allocatedExpenses: decimal("allocated_expenses", { precision: 15, scale: 4 }).default("0"),
  allocatedExpensePerUnit: decimal("allocated_expense_per_unit", { precision: 15, scale: 6 }).default("0"), // per base unit
  manualAllocatedAmount: decimal("manual_allocated_amount", { precision: 15, scale: 4 }),  // user override in manual mode
  vatType: mysqlEnum("vat_type", ["STANDARD_15", "ZERO_RATED", "EXEMPT", "OUT_OF_SCOPE"]).default("STANDARD_15"),
  lineTotal: decimal("lineTotal", { precision: 15, scale: 4 }).notNull(),
  notes: text("notes"),
});
// ============================================================
// PURCHASE EXPENSE LINES (additional expenses per invoice)
// ============================================================
export const purchaseExpenseLines = mysqlTable("purchase_expense_lines", {
  id: int("id").autoincrement().primaryKey(),
  invoiceId: int("invoice_id").notNull(),
  expenseType: varchar("expense_type", { length: 100 }).notNull(), // freight, customs, insurance, other
  description: text("description"),
  amount: decimal("amount", { precision: 15, scale: 4 }).notNull(),
  vatRate: decimal("vat_rate", { precision: 5, scale: 2 }).default("0"),
  vatAmount: decimal("vat_amount", { precision: 15, scale: 4 }).default("0"),
  // Landing Cost Engine fields
  capitalize: boolean("capitalize").default(true).notNull(),  // true = Dr Inventory, false = Dr Expense Account
  accountId: int("account_id"),                               // GL account override (non-capitalized)
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
// ============================================================
// PAYMENTS (Customer & Supplier)
// ============================================================
export const payments = mysqlTable("payments", {
  id: int("id").autoincrement().primaryKey(),
  paymentNumber: varchar("paymentNumber", { length: 50 }).notNull().unique(),
  type: mysqlEnum("type", ["customer_receipt", "supplier_payment", "expense"]).notNull(),
  partyType: mysqlEnum("partyType", ["customer", "supplier"]),
  partyId: int("partyId"),
  amount: decimal("amount", { precision: 15, scale: 4 }).notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "bank", "card", "cheque", "transfer"]).notNull(),
  paymentDate: timestamp("paymentDate").defaultNow().notNull(),
  referenceNumber: varchar("referenceNumber", { length: 100 }),
  bankName: varchar("bankName", { length: 200 }),
  chequeNumber: varchar("chequeNumber", { length: 50 }),
  chequeDate: date("chequeDate"),
  notes: text("notes"),
  status: mysqlEnum("status", ["pending", "posted", "cancelled"]).default("pending").notNull(),
  accountId: int("accountId"),
  createdBy: int("createdBy"),
  postedAt: timestamp("postedAt"),
  creditBalance: decimal("creditBalance", { precision: 15, scale: 4 }).default("0").notNull(),
  multiPayments: json("multiPayments"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// PAYMENT ALLOCATIONS (linking payments to invoices)
// ============================================================
export const paymentAllocations = mysqlTable("payment_allocations", {
  id: int("id").autoincrement().primaryKey(),
  paymentId: int("paymentId").notNull(),
  invoiceType: mysqlEnum("invoiceType", ["sales", "purchase"]).notNull(),
  invoiceId: int("invoiceId").notNull(),
  allocatedAmount: decimal("allocatedAmount", { precision: 15, scale: 4 }).notNull(),
  allocationMode: mysqlEnum("allocationMode", ["auto", "manual"]).default("auto").notNull(),
  allocatedBy: int("allocatedBy"),
  allocatedAt: timestamp("allocatedAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// CHART OF ACCOUNTS
// ============================================================
export const accounts = mysqlTable("accounts", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 300 }).notNull(),
  nameEn: varchar("nameEn", { length: 300 }),
  type: mysqlEnum("type", ["asset", "liability", "equity", "revenue", "expense"]).notNull(),
  subType: varchar("subType", { length: 50 }),
  parentId: int("parentId"),
  level: int("level").default(1).notNull(),
  isHeader: boolean("isHeader").default(false).notNull(),
  balance: decimal("balance", { precision: 15, scale: 4 }).default("0").notNull(),
  normalBalance: mysqlEnum("normalBalance", ["debit", "credit"]).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  isSystem: boolean("isSystem").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// JOURNAL ENTRIES
// ============================================================
export const journalEntries = mysqlTable("journal_entries", {
  id: int("id").autoincrement().primaryKey(),
  entryNumber: varchar("entryNumber", { length: 50 }).notNull().unique(),
  entryDate: timestamp("entryDate").defaultNow().notNull(),
  description: text("description").notNull(),
  referenceType: varchar("referenceType", { length: 50 }),
  referenceId: int("referenceId"),
  totalDebit: decimal("totalDebit", { precision: 15, scale: 4 }).default("0").notNull(),
  totalCredit: decimal("totalCredit", { precision: 15, scale: 4 }).default("0").notNull(),
  status: mysqlEnum("status", ["draft", "posted", "reversed"]).default("draft").notNull(),
  isAutomatic: boolean("isAutomatic").default(false).notNull(),
  createdBy: int("createdBy"),
  postedBy: int("postedBy"),
  postedAt: timestamp("postedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// JOURNAL ENTRY LINES
// ============================================================
export const journalEntryLines = mysqlTable("journal_entry_lines", {
  id: int("id").autoincrement().primaryKey(),
  entryId: int("entryId").notNull(),
  accountId: int("accountId").notNull(),
  description: text("description"),
  debit: decimal("debit", { precision: 15, scale: 4 }).default("0").notNull(),
  credit: decimal("credit", { precision: 15, scale: 4 }).default("0").notNull(),
  partyType: mysqlEnum("partyType", ["customer", "supplier"]),
  partyId: int("partyId"),
  costCenterId: int("costCenterId"),
  sortOrder: int("sortOrder").default(0),
});

// ============================================================
// AUDIT TRAIL
// ============================================================
export const auditLogs = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  userName: varchar("userName", { length: 200 }),
  action: varchar("action", { length: 100 }).notNull(),
  tableName: varchar("tableName", { length: 100 }).notNull(),
  recordId: int("recordId"),
  oldValues: json("oldValues"),
  newValues: json("newValues"),
  ipAddress: varchar("ipAddress", { length: 50 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// APPROVAL WORKFLOWS
// ============================================================
export const approvalRequests = mysqlTable("approval_requests", {
  id: int("id").autoincrement().primaryKey(),
  type: mysqlEnum("type", ["discount", "below_cost", "credit_override", "disposal", "return_no_invoice", "price_override"]).notNull(),
  referenceType: varchar("referenceType", { length: 50 }),
  referenceId: int("referenceId"),
  requestedBy: int("requestedBy").notNull(),
  requestedValue: decimal("requestedValue", { precision: 15, scale: 4 }),
  notes: text("notes"),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  reviewedBy: int("reviewedBy"),
  reviewNotes: text("reviewNotes"),
  reviewedAt: timestamp("reviewedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// PRICE LISTS
// ============================================================
export const priceLists = mysqlTable("price_lists", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 200 }).notNull(),
  nameEn: varchar("nameEn", { length: 200 }),
  discountPercent: decimal("discountPercent", { precision: 5, scale: 2 }).default("0"),
  isDefault: boolean("isDefault").default(false).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// EXPENSES
// ============================================================
export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  expenseNumber: varchar("expenseNumber", { length: 50 }).notNull().unique(),
  accountId: int("accountId").notNull(),
  amount: decimal("amount", { precision: 15, scale: 4 }).notNull(),
  description: text("description").notNull(),
  expenseDate: timestamp("expenseDate").defaultNow().notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "bank", "card"]).default("cash"),
  status: mysqlEnum("status", ["draft", "posted"]).default("draft").notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ============================================================
// SYSTEM SETTINGS
// ============================================================
export const settings = mysqlTable("settings", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: text("value"),
  label: varchar("label", { length: 200 }),
  category: varchar("category", { length: 50 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ============================================================
// NOTIFICATIONS / ALERTS
// ============================================================
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  type: varchar("type", { length: 50 }).notNull(),
  title: varchar("title", { length: 300 }).notNull(),
  message: text("message"),
  isRead: boolean("isRead").default(false).notNull(),
  userId: int("userId"),
  referenceType: varchar("referenceType", { length: 50 }),
  referenceId: int("referenceId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ─── Cost Centers ────────────────────────────────────────────────────────────
export const costCenters = mysqlTable("cost_centers", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 200 }).notNull(),
  nameEn: varchar("nameEn", { length: 200 }),
  parentId: int("parentId"),
  isActive: boolean("isActive").default(true).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

// ─── Accounting Periods ───────────────────────────────────────────────────────
export const accountingPeriods = mysqlTable("accounting_periods", {
  id: int("id").autoincrement().primaryKey(),
  periodName: varchar("periodName", { length: 100 }).notNull(),
  fiscalYear: int("fiscalYear").notNull(),
  periodMonth: int("periodMonth").notNull(),
  startDate: date("startDate").notNull(),
  endDate: date("endDate").notNull(),
  status: mysqlEnum("status", ["open", "closed", "locked"]).default("open").notNull(),
  closedBy: int("closedBy"),
  closedAt: timestamp("closedAt"),
  yearEndTransferred: boolean("yearEndTransferred").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ─── Aging Bucket Settings ───────────────────────────────────────────────────
export const agingBucketSettings = mysqlTable("aging_bucket_settings", {
  id: int("id").autoincrement().primaryKey(),
  sortOrder: int("sortOrder").notNull().default(0),
  label: varchar("label", { length: 100 }).notNull(),
  fromDays: int("fromDays").notNull().default(0),
  toDays: int("toDays"),
  isOpenEnded: boolean("isOpenEnded").notNull().default(false),
  isActive: boolean("isActive").notNull().default(true),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
  updatedAt: bigint("updatedAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

// ============================================================
// INVENTORY CONTROL — WAREHOUSE TRANSFERS
// ============================================================
export const warehouseTransfers = mysqlTable("warehouse_transfers", {
  id: int("id").autoincrement().primaryKey(),
  transferNumber: varchar("transferNumber", { length: 30 }).notNull().unique(),
  fromWarehouseId: int("fromWarehouseId").notNull(),
  toWarehouseId: int("toWarehouseId").notNull(),
  transferDate: bigint("transferDate", { mode: "number" }).notNull(),
  reference: varchar("reference", { length: 100 }),
  notes: text("notes"),
  status: mysqlEnum("status", ["draft", "posted", "reversed"]).default("draft").notNull(),
  isReversed: boolean("isReversed").default(false).notNull(),
  reversalOf: int("reversalOf"),
  reversedBy: int("reversedBy"),
  reversedAt: bigint("reversedAt", { mode: "number" }),
  postedBy: int("postedBy"),
  postedAt: bigint("postedAt", { mode: "number" }),
  createdBy: int("createdBy"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
  updatedAt: bigint("updatedAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

export const warehouseTransferLines = mysqlTable("warehouse_transfer_lines", {
  id: int("id").autoincrement().primaryKey(),
  transferId: int("transferId").notNull(),
  productId: int("productId").notNull(),
  unitId: int("unitId").notNull(),
  unitName: varchar("unitName", { length: 100 }),
  unitConversionRatio: decimal("unitConversionRatio", { precision: 15, scale: 6 }).default("1").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  baseQuantity: decimal("baseQuantity", { precision: 15, scale: 4 }).notNull(),
  costSnapshot: decimal("costSnapshot", { precision: 15, scale: 4 }).default("0"),
  totalCost: decimal("totalCost", { precision: 15, scale: 4 }).default("0"),
  notes: text("notes"),
  sortOrder: int("sortOrder").default(0),
});

// ============================================================
// INVENTORY CONTROL — STOCK COUNT SESSIONS
// ============================================================
export const stockCountSessions = mysqlTable("stock_count_sessions", {
  id: int("id").autoincrement().primaryKey(),
  sessionNumber: varchar("sessionNumber", { length: 30 }).notNull().unique(),
  warehouseId: int("warehouseId").notNull(),
  countDate: bigint("countDate", { mode: "number" }).notNull(),
  notes: text("notes"),
  status: mysqlEnum("status", ["draft", "counting", "posted", "reversed"]).default("draft").notNull(),
  freezePosting: boolean("freezePosting").default(false).notNull(),
  isReversed: boolean("isReversed").default(false).notNull(),
  reversalOf: int("reversalOf"),
  reversedBy: int("reversedBy"),
  reversedAt: bigint("reversedAt", { mode: "number" }),
  postedBy: int("postedBy"),
  postedAt: bigint("postedAt", { mode: "number" }),
  journalEntryId: int("journalEntryId"),
  createdBy: int("createdBy"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
  updatedAt: bigint("updatedAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

export const stockCountLines = mysqlTable("stock_count_lines", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  productId: int("productId").notNull(),
  unitId: int("unitId").notNull(),
  unitName: varchar("unitName", { length: 100 }),
  unitConversionRatio: decimal("unitConversionRatio", { precision: 15, scale: 6 }).default("1").notNull(),
  systemQty: decimal("systemQty", { precision: 15, scale: 4 }).default("0").notNull(),
  physicalQty: decimal("physicalQty", { precision: 15, scale: 4 }),
  differenceQty: decimal("differenceQty", { precision: 15, scale: 4 }).default("0"),
  costSnapshot: decimal("costSnapshot", { precision: 15, scale: 4 }).default("0"),
  adjustmentValue: decimal("adjustmentValue", { precision: 15, scale: 4 }).default("0"),
  reason: varchar("reason", { length: 500 }),
  sortOrder: int("sortOrder").default(0),
});

// ============================================================
// INVENTORY CONTROL — INVENTORY ADJUSTMENTS
// ============================================================
export const inventoryAdjustments = mysqlTable("inventory_adjustments", {
  id: int("id").autoincrement().primaryKey(),
  adjustmentNumber: varchar("adjustmentNumber", { length: 30 }).notNull().unique(),
  warehouseId: int("warehouseId").notNull(),
  adjustmentDate: bigint("adjustmentDate", { mode: "number" }).notNull(),
  type: mysqlEnum("type", ["add", "issue", "disposal"]).notNull(),
  reason: varchar("reason", { length: 500 }).notNull(),
  notes: text("notes"),
  status: mysqlEnum("status", ["draft", "posted", "reversed"]).default("draft").notNull(),
  isReversed: boolean("isReversed").default(false).notNull(),
  reversalOf: int("reversalOf"),
  reversedBy: int("reversedBy"),
  reversedAt: bigint("reversedAt", { mode: "number" }),
  postedBy: int("postedBy"),
  postedAt: bigint("postedAt", { mode: "number" }),
  journalEntryId: int("journalEntryId"),
  totalValue: decimal("totalValue", { precision: 15, scale: 4 }).default("0"),
  createdBy: int("createdBy"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
  updatedAt: bigint("updatedAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

export const inventoryAdjustmentLines = mysqlTable("inventory_adjustment_lines", {
  id: int("id").autoincrement().primaryKey(),
  adjustmentId: int("adjustmentId").notNull(),
  productId: int("productId").notNull(),
  unitId: int("unitId").notNull(),
  unitName: varchar("unitName", { length: 100 }),
  unitConversionRatio: decimal("unitConversionRatio", { precision: 15, scale: 6 }).default("1").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  baseQuantity: decimal("baseQuantity", { precision: 15, scale: 4 }).notNull(),
  costSnapshot: decimal("costSnapshot", { precision: 15, scale: 4 }).default("0"),
  lineValue: decimal("lineValue", { precision: 15, scale: 4 }).default("0"),
  notes: text("notes"),
  sortOrder: int("sortOrder").default(0),
});

// ─── POS Enterprise Tables ───────────────────────────────────────────────────
export const posTerminals = mysqlTable("pos_terminals", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  branchId: int("branchId"),
  warehouseId: int("warehouseId").notNull(),
  isActive: tinyint("isActive").default(1).notNull(),
  notes: text("notes"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

export const posShifts = mysqlTable("pos_shifts", {
  id: int("id").autoincrement().primaryKey(),
  terminalId: int("terminalId").notNull(),
  cashierId: int("cashierId").notNull(),
  branchId: int("branchId"),
  warehouseId: int("warehouseId"),
  status: varchar("status", { length: 20 }).default("open").notNull(), // open | closed
  openTime: bigint("openTime", { mode: "number" }).notNull(),
  closeTime: bigint("closeTime", { mode: "number" }),
  openingFloat: decimal("openingFloat", { precision: 15, scale: 4 }).default("0").notNull(),
  // Calculated at close
  cashSales: decimal("cashSales", { precision: 15, scale: 4 }).default("0"),
  cardSales: decimal("cardSales", { precision: 15, scale: 4 }).default("0"),
  transferSales: decimal("transferSales", { precision: 15, scale: 4 }).default("0"),
  cashIn: decimal("cashIn", { precision: 15, scale: 4 }).default("0"),
  cashOut: decimal("cashOut", { precision: 15, scale: 4 }).default("0"),
  safeDropTotal: decimal("safeDropTotal", { precision: 15, scale: 4 }).default("0"),
  cashRefunds: decimal("cashRefunds", { precision: 15, scale: 4 }).default("0"),
  totalSales: decimal("totalSales", { precision: 15, scale: 4 }).default("0"),
  totalReturns: decimal("totalReturns", { precision: 15, scale: 4 }).default("0"),
  receiptCount: int("receiptCount").default(0),
  returnCount: int("returnCount").default(0),
  expectedCash: decimal("expectedCash", { precision: 15, scale: 4 }).default("0"),
  countedCash: decimal("countedCash", { precision: 15, scale: 4 }),
  variance: decimal("variance", { precision: 15, scale: 4 }),
  // Accounting
  journalEntryId: int("journalEntryId"),
  closedBy: int("closedBy"),
  notes: text("notes"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

export const posCashMovements = mysqlTable("pos_cash_movements", {
  id: int("id").autoincrement().primaryKey(),
  shiftId: int("shiftId").notNull(),
  terminalId: int("terminalId").notNull(),
  type: varchar("type", { length: 30 }).notNull(), // cash_in | cash_out | safe_drop
  amount: decimal("amount", { precision: 15, scale: 4 }).notNull(),
  reason: varchar("reason", { length: 500 }).notNull(),
  performedBy: int("performedBy").notNull(),
  managerApproved: tinyint("managerApproved").default(0),
  managerPin: varchar("managerPin", { length: 10 }),
  journalEntryId: int("journalEntryId"),
  createdAt: bigint("createdAt", { mode: "number" }).$defaultFn(() => Date.now()),
});

// ─── Go-Live Initialization Tables ─────────────────────────────────────────
export const goLiveConfig = mysqlTable("go_live_config", {
  id: int("id").autoincrement().primaryKey(),
  goLiveDate: date("goLiveDate").notNull(),
  fiscalYearStart: date("fiscalYearStart").notNull(),
  companyName: varchar("companyName", { length: 200 }).notNull(),
  baseCurrency: varchar("baseCurrency", { length: 10 }).default("SAR").notNull(),
  vatNumber: varchar("vatNumber", { length: 50 }),
  status: mysqlEnum("status", ["draft", "in_progress", "completed"]).default("draft").notNull(),
  cleanedAt: timestamp("cleanedAt"),
  activatedAt: timestamp("activatedAt"),
  activatedBy: int("activatedBy"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export const openingBalanceEntries = mysqlTable("opening_balance_entries", {
  id: int("id").autoincrement().primaryKey(),
  goLiveId: int("goLiveId").notNull(),
  entryType: mysqlEnum("entryType", [
    "customer_ar",
    "supplier_ap",
    "inventory",
    "cash",
    "bank",
    "account"
  ]).notNull(),
  // For customer_ar
  customerId: int("customerId"),
  customerName: varchar("customerName", { length: 200 }),
  // For supplier_ap
  supplierId: int("supplierId"),
  supplierName: varchar("supplierName", { length: 200 }),
  // For inventory
  productId: int("productId"),
  productName: varchar("productName", { length: 200 }),
  warehouseId: int("warehouseId"),
  quantity: decimal("quantity", { precision: 15, scale: 4 }),
  unitCost: decimal("unitCost", { precision: 15, scale: 4 }),
  // For cash/bank/account
  accountId: int("accountId"),
  accountName: varchar("accountName", { length: 200 }),
  // Common
  amount: decimal("amount", { precision: 15, scale: 4 }).notNull(),
  referenceNo: varchar("referenceNo", { length: 100 }),
  notes: text("notes"),
  journalEntryId: int("journalEntryId"),
  isPosted: boolean("isPosted").default(false).notNull(),
  postedAt: timestamp("postedAt"),
  postedBy: int("postedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// Export types
export type Warehouse = typeof warehouses.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Unit = typeof units.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Inventory = typeof inventory.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SalesInvoice = typeof salesInvoices.$inferSelect;
export type SalesInvoiceLine = typeof salesInvoiceLines.$inferSelect;
export type PurchaseInvoice = typeof purchaseInvoices.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type JournalEntry = typeof journalEntries.$inferSelect;
export type JournalEntryLine = typeof journalEntryLines.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type ApprovalRequest = typeof approvalRequests.$inferSelect;
export type CostCenter = typeof costCenters.$inferSelect;
export type AccountingPeriod = typeof accountingPeriods.$inferSelect;
