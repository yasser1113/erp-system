/**
 * Double Entry Accounting Engine
 * Automatically generates balanced journal entries for all business transactions.
 * Enforces Debit = Credit before posting.
 */

import { getDb } from "./db";
import { sql } from "drizzle-orm";

// Account codes (from chart of accounts)
const ACCOUNTS = {
  CASH:                3,     // 1101 - الصندوق
  BANK:                4,     // 1102 - البنك
  RECEIVABLES:         5,     // 1103 - ذمم مدينة - عملاء
  INVENTORY:           6,     // 1104 - المخزون
  VAT_INPUT:           90007, // 1106 - ضريبة المدخلات القابلة للاسترداد
  PAYABLES:            13,    // 2101 - ذمم دائنة - موردين
  VAT_PAYABLE:         14,    // 2102 - ضريبة القيمة المضافة المستحقة
  SALES_REVENUE:       20,    // 4101 - إيرادات المبيعات (رأس هرمي)
  SALES_REVENUE_RETAIL:    90001, // 4101-R - إيرادات المبيعات - تجزئة
  SALES_REVENUE_WHOLESALE: 90002, // 4101-W - إيرادات المبيعات - جملة
  SERVICE_REVENUE:     21,    // 4102 - إيرادات الخدمات
  CASH_OVER_INCOME:    90005, // 4202 - زيادة الصندوق
  MISC_INCOME:         90006, // 4203 - إيرادات متنوعة
  COGS:                23,    // 5101 - تكلفة البضاعة المباعة
  DISPOSAL_LOSS:       27,    // 5105 - خسائر التالف والهالك
  INVENTORY_SHRINKAGE: 60002, // 5106 - خسائر تقلص المخزون
  CASH_SHORT_EXPENSE:  90009, // 5107 - عجز الصندوق
  ROUNDING_DIFF:       90010, // 5108 - فروق التقريب
  OPENING_EQUITY:      90008, // 3103 - رصيد الإقلاع
};

/**
 * Resolve the correct revenue account based on customer type.
 * - retail  → SALES_REVENUE_RETAIL  (4101-R)
 * - wholesale → SALES_REVENUE_WHOLESALE (4101-W)
 * - unknown/null → SALES_REVENUE_RETAIL (default)
 */
export function resolveRevenueAccount(customerType?: string | null): number {
  if (customerType === 'wholesale') return ACCOUNTS.SALES_REVENUE_WHOLESALE;
  return ACCOUNTS.SALES_REVENUE_RETAIL; // default: retail
}

/**
 * Resolve revenue account label for journal description.
 */
export function resolveRevenueLabel(customerType?: string | null): string {
  if (customerType === 'wholesale') return 'إيرادات المبيعات - جملة';
  return 'إيرادات المبيعات - تجزئة';
}

interface JournalLine {
  accountId: number;
  description: string;
  debit: number;
  credit: number;
  partyType?: "customer" | "supplier";
  partyId?: number;
}

interface CreateJournalInput {
  entryNumber: string;
  description: string;
  referenceType: string;
  referenceId: number;
  lines: JournalLine[];
  createdBy?: number;
  autoPost?: boolean;
  branchId?: number;  // defaults to 1 (main branch)
}

/**
 * Create a balanced journal entry.
 * Throws if Debit ≠ Credit.
 */
// Phase 3: Accept an optional db/tx parameter so callers inside a Drizzle
// transaction can pass their transaction context.  When omitted, the function
// obtains its own connection as before — fully backward-compatible.
type DbOrTx = Awaited<ReturnType<typeof getDb>>;

export async function createJournalEntry(input: CreateJournalInput, _db?: DbOrTx): Promise<number> {
  const db = _db ?? await getDb();
  if (!db) throw new Error("Database not available");

  const totalDebit = input.lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = input.lines.reduce((s, l) => s + l.credit, 0);

  // Enforce balance
  if (Math.abs(totalDebit - totalCredit) > 0.001) {
    throw new Error(
      `Journal entry not balanced: Debit=${totalDebit.toFixed(4)}, Credit=${totalCredit.toFixed(4)}, Diff=${(totalDebit - totalCredit).toFixed(4)}`
    );
  }

  const now = new Date();
  const result = await db.execute(sql`
    INSERT INTO journal_entries (branchId, entryNumber, entryDate, description, referenceType, referenceId,
      totalDebit, totalCredit, status, isAutomatic, createdBy, postedBy, postedAt, createdAt)
    VALUES (
      ${input.branchId ?? 1},
      ${input.entryNumber}, ${now}, ${input.description},
      ${input.referenceType}, ${input.referenceId},
      ${totalDebit.toFixed(4)}, ${totalCredit.toFixed(4)},
      ${input.autoPost !== false ? "posted" : "draft"},
      1, ${input.createdBy ?? null},
      ${input.autoPost !== false ? (input.createdBy ?? null) : null},
      ${input.autoPost !== false ? now : null},
      ${now}
    )
  `);
  const entryId = (result as any).insertId ?? (result as any)[0]?.insertId;

  for (let i = 0; i < input.lines.length; i++) {
    const line = input.lines[i];
    await db.execute(sql`
      INSERT INTO journal_entry_lines (entryId, accountId, description, debit, credit, partyType, partyId, sortOrder, branchId)
      VALUES (
        ${entryId}, ${line.accountId}, ${line.description},
        ${line.debit.toFixed(4)}, ${line.credit.toFixed(4)},
        ${line.partyType ?? null}, ${line.partyId ?? null}, ${i + 1},
        ${input.branchId ?? 1}
      )
    `);
  }

  return entryId;
}

/**
 * Generate unique journal entry number.
 */
export async function getNextJournalNumber(prefix: string = "JE", _db?: DbOrTx): Promise<string> {
  const db = _db ?? await getDb();
  if (!db) throw new Error("Database not available");
  const [result] = await db.execute(sql`
    SELECT COUNT(*) + 1 as nextNum FROM journal_entries WHERE entryNumber LIKE ${prefix + "-%"}
  `);
  const num = Number((result as any)[0]?.nextNum || 1);
  return `${prefix}-${String(num).padStart(6, "0")}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// SALES POSTING
// ─────────────────────────────────────────────────────────────────────────────

interface SalePostingInput {
  invoiceId: number;
  invoiceNumber: string;
  customerId?: number;
  customerType?: string | null; // 'retail' | 'wholesale' — determines revenue account
  paymentMethod: string; // 'cash' | 'credit' | 'card' | 'bank'
  subtotal: number;
  vatTotal: number;
  totalAmount: number;
  discountAmount: number;
  totalCost: number; // sum of (costPrice × qty) for COGS
  createdBy?: number;
}

export async function postSaleJournalEntry(input: SalePostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("SALE", _db);
  const isCash = input.paymentMethod !== "credit";
  const debitAccountId = isCash ? ACCOUNTS.CASH : ACCOUNTS.RECEIVABLES;
  const debitAccountName = isCash ? "الصندوق" : "ذمم مدينة - عملاء";

  // Revenue Split: retail → 4101-R, wholesale → 4101-W
  const revenueAccountId = resolveRevenueAccount(input.customerType);
  const revenueLabel = resolveRevenueLabel(input.customerType);

  const lines: JournalLine[] = [
    // 1. Debit: Cash or Receivables (total invoice amount)
    {
      accountId: debitAccountId,
      description: `${debitAccountName} - فاتورة ${input.invoiceNumber}`,
      debit: input.totalAmount,
      credit: 0,
      partyType: input.customerId ? "customer" : undefined,
      partyId: input.customerId,
    },
    // 2. Credit: Sales Revenue — Retail or Wholesale (subtotal - discount)
    {
      accountId: revenueAccountId,
      description: `${revenueLabel} - فاتورة ${input.invoiceNumber}`,
      debit: 0,
      credit: input.subtotal - input.discountAmount,
    },
  ];

  // 3. Credit: VAT Payable (if any)
  if (input.vatTotal > 0) {
    lines.push({
      accountId: ACCOUNTS.VAT_PAYABLE,
      description: `ضريبة القيمة المضافة - فاتورة ${input.invoiceNumber}`,
      debit: 0,
      credit: input.vatTotal,
    });
  }

  // 4. Debit: COGS
  if (input.totalCost > 0) {
    lines.push({
      accountId: ACCOUNTS.COGS,
      description: `تكلفة البضاعة المباعة - فاتورة ${input.invoiceNumber}`,
      debit: input.totalCost,
      credit: 0,
    });
    // 5. Credit: Inventory
    lines.push({
      accountId: ACCOUNTS.INVENTORY,
      description: `تخفيض المخزون - فاتورة ${input.invoiceNumber}`,
      debit: 0,
      credit: input.totalCost,
    });
  }

  return createJournalEntry({
    entryNumber,
    description: `ترحيل فاتورة مبيعات ${input.invoiceNumber}`,
    referenceType: "sales_invoice",
    referenceId: input.invoiceId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// SALES RETURN POSTING
// ─────────────────────────────────────────────────────────────────────────────

interface ReturnPostingInput {
  invoiceId: number;
  invoiceNumber: string;
  customerId?: number;
  customerType?: string | null; // 'retail' | 'wholesale' — must match original invoice
  paymentMethod: string;
  totalAmount: number;
  vatTotal: number;
  subtotal: number;
  discountAmount: number;
  totalCost: number;
  createdBy?: number;
}

export async function postReturnJournalEntry(input: ReturnPostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("RET", _db);
  const isCash = input.paymentMethod !== "credit";
  const creditAccountId = isCash ? ACCOUNTS.CASH : ACCOUNTS.RECEIVABLES;

  // Revenue Split: must reverse the SAME revenue account as original sale
  const revenueAccountId = resolveRevenueAccount(input.customerType);
  const revenueLabel = resolveRevenueLabel(input.customerType);

  const lines: JournalLine[] = [
    // Reverse of sale: Credit Cash/Receivables
    {
      accountId: creditAccountId,
      description: `مرتجع مبيعات - فاتورة ${input.invoiceNumber}`,
      debit: 0,
      credit: input.totalAmount,
      partyType: input.customerId ? "customer" : undefined,
      partyId: input.customerId,
    },
    // Debit: Sales Revenue (reversal — same account as original)
    {
      accountId: revenueAccountId,
      description: `عكس ${revenueLabel} - مرتجع ${input.invoiceNumber}`,
      debit: input.subtotal - input.discountAmount,
      credit: 0,
    },
  ];

  if (input.vatTotal > 0) {
    lines.push({
      accountId: ACCOUNTS.VAT_PAYABLE,
      description: `عكس ضريبة القيمة المضافة - مرتجع ${input.invoiceNumber}`,
      debit: input.vatTotal,
      credit: 0,
    });
  }

  // Reverse COGS: Credit COGS, Debit Inventory
  if (input.totalCost > 0) {
    lines.push({
      accountId: ACCOUNTS.COGS,
      description: `عكس تكلفة البضاعة - مرتجع ${input.invoiceNumber}`,
      debit: 0,
      credit: input.totalCost,
    });
    lines.push({
      accountId: ACCOUNTS.INVENTORY,
      description: `إعادة المخزون - مرتجع ${input.invoiceNumber}`,
      debit: input.totalCost,
      credit: 0,
    });
  }

  return createJournalEntry({
    entryNumber,
    description: `ترحيل مرتجع مبيعات ${input.invoiceNumber}`,
    referenceType: "sales_return",
    referenceId: input.invoiceId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// PAYMENT RECEIPT POSTING
// ─────────────────────────────────────────────────────────────────────────────

interface PaymentPostingInput {
  paymentId: number;
  paymentNumber: string;
  partyType: "customer" | "supplier";
  partyId: number;
  amount: number;
  paymentMethod: string;
  createdBy?: number;
}

export async function postPaymentJournalEntry(input: PaymentPostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("PAY", _db);
  const cashAccountId = input.paymentMethod === "bank" || input.paymentMethod === "transfer"
    ? ACCOUNTS.BANK : ACCOUNTS.CASH;

  let lines: JournalLine[];
  if (input.partyType === "customer") {
    // Customer payment: Debit Cash, Credit Receivables
    lines = [
      {
        accountId: cashAccountId,
        description: `قبض من عميل - ${input.paymentNumber}`,
        debit: input.amount,
        credit: 0,
      },
      {
        accountId: ACCOUNTS.RECEIVABLES,
        description: `تسوية ذمم مدينة - ${input.paymentNumber}`,
        debit: 0,
        credit: input.amount,
        partyType: "customer",
        partyId: input.partyId,
      },
    ];
  } else {
    // Supplier payment: Debit Payables, Credit Cash
    lines = [
      {
        accountId: ACCOUNTS.PAYABLES,
        description: `سداد لمورد - ${input.paymentNumber}`,
        debit: input.amount,
        credit: 0,
        partyType: "supplier",
        partyId: input.partyId,
      },
      {
        accountId: cashAccountId,
        description: `دفع نقدي - ${input.paymentNumber}`,
        debit: 0,
        credit: input.amount,
      },
    ];
  }

  return createJournalEntry({
    entryNumber,
    description: `${input.partyType === "customer" ? "قبض" : "دفع"} - ${input.paymentNumber}`,
    referenceType: "payment",
    referenceId: input.paymentId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// PURCHASE POSTING
// ─────────────────────────────────────────────────────────────────────────────

interface PurchasePostingInput {
  invoiceId: number;
  invoiceNumber: string;
  supplierId?: number;
  paymentMethod: string;
  totalAmount: number;
  vatTotal: number;
  subtotal: number;
  createdBy?: number;
}

export async function postPurchaseJournalEntry(input: PurchasePostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("PUR", _db);
  const isCash = input.paymentMethod === "cash" || input.paymentMethod === "card";
  const creditAccountId = isCash ? ACCOUNTS.CASH : ACCOUNTS.PAYABLES;

  const lines: JournalLine[] = [
    // Debit: Inventory
    {
      accountId: ACCOUNTS.INVENTORY,
      description: `استلام بضاعة - فاتورة شراء ${input.invoiceNumber}`,
      debit: input.subtotal,
      credit: 0,
    },
  ];

  if (input.vatTotal > 0) {
    lines.push({
      // VAT_INPUT (1106) = ضريبة المدخلات القابلة للاسترداد — مدين (أصل)
      // NOT VAT_PAYABLE (2102) which is for sales VAT output
      accountId: ACCOUNTS.VAT_INPUT,
      description: `ضريبة المدخلات على المشتريات - ${input.invoiceNumber}`,
      debit: input.vatTotal,
      credit: 0,
    });
  }

  // Credit: Cash or Payables
  lines.push({
    accountId: creditAccountId,
    description: isCash
      ? `دفع نقدي - فاتورة شراء ${input.invoiceNumber}`
      : `ذمم دائنة - موردين - فاتورة شراء ${input.invoiceNumber}`,
    debit: 0,
    credit: input.totalAmount,
    partyType: input.supplierId ? "supplier" : undefined,
    partyId: input.supplierId,
  });

  return createJournalEntry({
    entryNumber,
    description: `ترحيل فاتورة مشتريات ${input.invoiceNumber}`,
    referenceType: "purchase_invoice",
    referenceId: input.invoiceId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// DISPOSAL POSTING
// ─────────────────────────────────────────────────────────────────────────────

interface DisposalPostingInput {
  disposalId: number;
  disposalNumber: string;
  totalCost: number;
  createdBy?: number;
}

export async function postDisposalJournalEntry(input: DisposalPostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("DIS", _db);
  const lines: JournalLine[] = [
    // Debit: Disposal Loss
    {
      accountId: ACCOUNTS.DISPOSAL_LOSS,
      description: `خسائر إتلاف - ${input.disposalNumber}`,
      debit: input.totalCost,
      credit: 0,
    },
    // Credit: Inventory
    {
      accountId: ACCOUNTS.INVENTORY,
      description: `تخفيض المخزون - إتلاف ${input.disposalNumber}`,
      debit: 0,
      credit: input.totalCost,
    },
  ];

  return createJournalEntry({
    entryNumber,
    description: `ترحيل مذكرة إتلاف ${input.disposalNumber}`,
    referenceType: "disposal",
    referenceId: input.disposalId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// WAREHOUSE TRANSFER POSTING
// ─────────────────────────────────────────────────────────────────────────────
// Phase 1-C: Warehouse transfers move physical stock between locations but
// previously generated no GL entries.  For a single-inventory-account setup
// this entry is balance-neutral (Dr Inventory / Cr Inventory on the same
// account) but it records the movement in the journal for audit purposes and
// keeps the GL consistent with inventory_movements.

interface TransferPostingInput {
  transferId: number;
  transferNumber: string;
  fromWarehouseId: number;
  toWarehouseId: number;
  totalCost: number;
  createdBy?: number;
}

export async function postTransferJournalEntry(input: TransferPostingInput, _db?: DbOrTx): Promise<number> {
  const entryNumber = await getNextJournalNumber("TRF", _db);
  const lines: JournalLine[] = [
    // Debit: Inventory (destination warehouse receives stock)
    {
      accountId: ACCOUNTS.INVENTORY,
      description: `استلام تحويل مخزون - ${input.transferNumber} (مخزن ${input.toWarehouseId})`,
      debit: input.totalCost,
      credit: 0,
    },
    // Credit: Inventory (source warehouse releases stock)
    {
      accountId: ACCOUNTS.INVENTORY,
      description: `إصدار تحويل مخزون - ${input.transferNumber} (مخزن ${input.fromWarehouseId})`,
      debit: 0,
      credit: input.totalCost,
    },
  ];

  return createJournalEntry({
    entryNumber,
    description: `تحويل مخزون ${input.transferNumber} من مخزن ${input.fromWarehouseId} إلى مخزن ${input.toWarehouseId}`,
    referenceType: "warehouse_transfer",
    referenceId: input.transferId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  }, _db);
}

// ─────────────────────────────────────────────────────────────────────────────
// FIFO PAYMENT ALLOCATION ENGINE
// ─────────────────────────────────────────────────────────────────────────────

interface FifoAllocationResult {
  allocations: Array<{ invoiceId: number; amount: number }>;
  remainingCredit: number;
}

/**
 * Automatically allocate a payment to oldest unpaid invoices (FIFO).
 * Returns allocation breakdown and any remaining credit.
 */
export async function allocatePaymentFIFO(
  partyType: "customer" | "supplier",
  partyId: number,
  paymentAmount: number,
  paymentId: number,
  db: Awaited<ReturnType<typeof getDb>>
): Promise<FifoAllocationResult> {
  if (!db) throw new Error("Database not available");

  const table = partyType === "customer" ? "sales_invoices" : "purchase_invoices";
  const partyField = partyType === "customer" ? "customerId" : "supplierId";

  // Get unpaid invoices ordered by date (oldest first = FIFO)
  const invoicesResult = await db.execute(sql`
    SELECT id, invoiceNumber, remainingAmount
    FROM ${sql.raw(table)}
    WHERE ${sql.raw(partyField)} = ${partyId}
      AND status IN ('posted', 'partial')
      AND remainingAmount > 0
    ORDER BY invoiceDate ASC, id ASC
  `);
  const invoices = invoicesResult as unknown as any[];

  const unpaidInvoices = (invoices as any[]).map(r => ({
    id: Number(r.id),
    remaining: Number(r.remainingAmount),
  }));

  let remaining = paymentAmount;
  const allocations: Array<{ invoiceId: number; amount: number }> = [];

  for (const inv of unpaidInvoices) {
    if (remaining <= 0) break;
    const allocated = Math.min(remaining, inv.remaining);
    allocations.push({ invoiceId: inv.id, amount: allocated });
    remaining -= allocated;
  }

  // Insert allocation records
  for (const alloc of allocations) {
    await db.execute(sql`
      INSERT INTO payment_allocations (paymentId, invoiceType, invoiceId, allocatedAmount, createdAt)
      VALUES (${paymentId}, ${partyType === "customer" ? "sales" : "purchase"}, ${alloc.invoiceId}, ${alloc.amount.toFixed(4)}, NOW())
    `);

    // Update invoice status
    await db.execute(sql`
      UPDATE ${sql.raw(table)}
      SET paidAmount = paidAmount + ${alloc.amount},
          remainingAmount = remainingAmount - ${alloc.amount},
          status = CASE
            WHEN remainingAmount - ${alloc.amount} <= 0.001 THEN 'paid'
            WHEN paidAmount + ${alloc.amount} > 0 THEN 'partial'
            ELSE status
          END
      WHERE id = ${alloc.invoiceId}
    `);
  }

  return { allocations, remainingCredit: remaining };
}

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOG HELPER
// ─────────────────────────────────────────────────────────────────────────────

interface AuditLogInput {
  userId?: number;
  userName?: string;
  action: string;
  tableName: string;
  recordId?: number;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  notes?: string;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    INSERT INTO audit_logs (userId, userName, action, tableName, recordId, oldValues, newValues, notes, createdAt)
    VALUES (
      ${input.userId ?? null},
      ${input.userName ?? null},
      ${input.action},
      ${input.tableName},
      ${input.recordId ?? null},
      ${input.oldValues ? JSON.stringify(input.oldValues) : null},
      ${input.newValues ? JSON.stringify(input.newValues) : null},
      ${input.notes ?? null},
      NOW()
    )
  `);
}
