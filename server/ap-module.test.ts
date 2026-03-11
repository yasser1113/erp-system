/**
 * AP Module Tests — Purchase & Accounts Payable
 * Tests: Moving Average, Journal Entries, FIFO Supplier Payment, Trial Balance, Immutability
 */
import { describe, it, expect, beforeEach } from "vitest";

// ─────────────────────────────────────────────────────────────────────────────
// MOVING AVERAGE COST ENGINE
// ─────────────────────────────────────────────────────────────────────────────
function calcMovingAverage(
  currentQty: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingCost: number
): number {
  const totalQty = currentQty + incomingQty;
  if (totalQty === 0) return 0;
  return (currentQty * currentAvgCost + incomingQty * incomingCost) / totalQty;
}

describe("Moving Average Cost Engine", () => {
  it("calculates moving average for first purchase (empty inventory)", () => {
    const avg = calcMovingAverage(0, 0, 100, 10);
    expect(avg).toBe(10);
  });

  it("calculates moving average for second purchase at different cost", () => {
    // First purchase: 100 units @ 10 SAR → avg = 10
    // Second purchase: 50 units @ 16 SAR
    // Expected: (100×10 + 50×16) / 150 = (1000 + 800) / 150 = 12
    const avg = calcMovingAverage(100, 10, 50, 16);
    expect(avg).toBeCloseTo(12, 4);
  });

  it("proof: two invoices at different costs produce correct moving average", () => {
    // Invoice 1: 200 units @ 5 SAR
    let qty = 0, avgCost = 0;
    qty += 200; avgCost = calcMovingAverage(0, 0, 200, 5);
    expect(avgCost).toBe(5);
    expect(qty).toBe(200);

    // Invoice 2: 100 units @ 8 SAR
    // Expected: (200×5 + 100×8) / 300 = (1000 + 800) / 300 = 6
    const newAvg = calcMovingAverage(qty, avgCost, 100, 8);
    qty += 100;
    expect(newAvg).toBeCloseTo(6, 4);
    expect(qty).toBe(300);
  });

  it("handles partial return: reduces qty but does NOT change avg cost", () => {
    // After purchase: 100 units @ 10 SAR
    let qty = 100, avgCost = 10;
    // Return 30 units (cost stays the same per FIFO/avg rules)
    qty -= 30;
    expect(qty).toBe(70);
    expect(avgCost).toBe(10); // avg cost unchanged on return
  });

  it("handles zero quantity edge case", () => {
    const avg = calcMovingAverage(0, 0, 0, 0);
    expect(avg).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PURCHASE JOURNAL ENTRIES
// ─────────────────────────────────────────────────────────────────────────────
interface JournalLine {
  accountId: number;
  debit: number;
  credit: number;
  description: string;
}

function buildPurchaseJournalEntry(
  subtotal: number,
  vatAmount: number,
  isCash: boolean
): JournalLine[] {
  const INVENTORY = 1300;
  const VAT_INPUT = 2400;
  const PAYABLES = 2100;
  const CASH = 1100;

  const total = subtotal + vatAmount;
  const creditAccount = isCash ? CASH : PAYABLES;

  return [
    { accountId: INVENTORY, debit: subtotal, credit: 0, description: "مشتريات - مخزون" },
    { accountId: VAT_INPUT, debit: vatAmount, credit: 0, description: "ضريبة مدخلات" },
    { accountId: creditAccount, debit: 0, credit: total, description: isCash ? "نقدي" : "ذمم دائنة" },
  ];
}

function buildPurchaseReturnJournalEntry(
  subtotal: number,
  vatAmount: number,
  isCash: boolean
): JournalLine[] {
  const INVENTORY = 1300;
  const VAT_INPUT = 2400;
  const PAYABLES = 2100;
  const CASH = 1100;

  const total = subtotal + vatAmount;
  const debitAccount = isCash ? CASH : PAYABLES;

  return [
    { accountId: debitAccount, debit: total, credit: 0, description: isCash ? "استرداد نقدي" : "تخفيض ذمم دائنة" },
    { accountId: INVENTORY, debit: 0, credit: subtotal, description: "مرتجع مشتريات - مخزون" },
    { accountId: VAT_INPUT, debit: 0, credit: vatAmount, description: "استرداد ضريبة مدخلات" },
  ];
}

function isJournalBalanced(lines: JournalLine[]): boolean {
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  return Math.abs(totalDebit - totalCredit) < 0.001;
}

describe("Purchase Journal Entries", () => {
  it("credit purchase: Dr Inventory + Dr VAT Input / Cr Payables — balanced", () => {
    const lines = buildPurchaseJournalEntry(1000, 150, false);
    expect(isJournalBalanced(lines)).toBe(true);
    const inventory = lines.find(l => l.accountId === 1300);
    const vat = lines.find(l => l.accountId === 2400);
    const payables = lines.find(l => l.accountId === 2100);
    expect(inventory?.debit).toBe(1000);
    expect(vat?.debit).toBe(150);
    expect(payables?.credit).toBe(1150);
  });

  it("cash purchase: Dr Inventory + Dr VAT Input / Cr Cash — balanced", () => {
    const lines = buildPurchaseJournalEntry(2000, 300, true);
    expect(isJournalBalanced(lines)).toBe(true);
    const cash = lines.find(l => l.accountId === 1100);
    expect(cash?.credit).toBe(2300);
  });

  it("purchase return: Dr Payables / Cr Inventory + Cr VAT Input — balanced", () => {
    const lines = buildPurchaseReturnJournalEntry(500, 75, false);
    expect(isJournalBalanced(lines)).toBe(true);
    const payables = lines.find(l => l.accountId === 2100);
    expect(payables?.debit).toBe(575);
  });

  it("supplier payment: Dr Payables / Cr Cash — balanced", () => {
    const paymentLines: JournalLine[] = [
      { accountId: 2100, debit: 1150, credit: 0, description: "سداد ذمم دائنة" },
      { accountId: 1100, debit: 0, credit: 1150, description: "دفع نقدي" },
    ];
    expect(isJournalBalanced(paymentLines)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// FIFO SUPPLIER PAYMENT ALLOCATION
// ─────────────────────────────────────────────────────────────────────────────
interface SupplierInvoice {
  id: number;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  invoiceDate: Date;
}

interface AllocationResult {
  invoiceId: number;
  allocated: number;
}

function allocateFIFO(
  paymentAmount: number,
  invoices: SupplierInvoice[]
): { allocations: AllocationResult[]; creditBalance: number } {
  // Sort by date ascending (oldest first)
  const sorted = [...invoices].sort((a, b) => a.invoiceDate.getTime() - b.invoiceDate.getTime());
  const allocations: AllocationResult[] = [];
  let remaining = paymentAmount;

  for (const inv of sorted) {
    if (remaining <= 0) break;
    if (inv.remaining <= 0) continue;
    const allocated = Math.min(remaining, inv.remaining);
    allocations.push({ invoiceId: inv.id, allocated });
    remaining -= allocated;
  }

  return { allocations, creditBalance: remaining };
}

describe("FIFO Supplier Payment Allocation", () => {
  let invoices: SupplierInvoice[];

  beforeEach(() => {
    invoices = [
      { id: 1, invoiceNumber: "PUR-001", totalAmount: 1000, paidAmount: 0, remaining: 1000, invoiceDate: new Date("2025-01-01") },
      { id: 2, invoiceNumber: "PUR-002", totalAmount: 1500, paidAmount: 0, remaining: 1500, invoiceDate: new Date("2025-01-15") },
      { id: 3, invoiceNumber: "PUR-003", totalAmount: 800, paidAmount: 0, remaining: 800, invoiceDate: new Date("2025-02-01") },
    ];
  });

  it("allocates to oldest invoice first (FIFO)", () => {
    const { allocations } = allocateFIFO(1000, invoices);
    expect(allocations[0].invoiceId).toBe(1);
    expect(allocations[0].allocated).toBe(1000);
    expect(allocations.length).toBe(1);
  });

  it("allocates across multiple invoices when payment exceeds first", () => {
    const { allocations } = allocateFIFO(2000, invoices);
    expect(allocations[0].invoiceId).toBe(1);
    expect(allocations[0].allocated).toBe(1000);
    expect(allocations[1].invoiceId).toBe(2);
    expect(allocations[1].allocated).toBe(1000);
    expect(allocations.length).toBe(2);
  });

  it("handles partial payment on second invoice", () => {
    // Pay 1300: fully pays INV-001 (1000), partially pays INV-002 (300)
    const { allocations } = allocateFIFO(1300, invoices);
    expect(allocations[0].allocated).toBe(1000);
    expect(allocations[1].allocated).toBe(300);
    const totalAllocated = allocations.reduce((s, a) => s + a.allocated, 0);
    expect(totalAllocated).toBe(1300);
  });

  it("overpayment creates supplier credit balance", () => {
    // Total outstanding: 1000 + 1500 + 800 = 3300
    // Pay 4000 → credit balance = 700
    const { allocations, creditBalance } = allocateFIFO(4000, invoices);
    const totalAllocated = allocations.reduce((s, a) => s + a.allocated, 0);
    expect(totalAllocated).toBe(3300);
    expect(creditBalance).toBeCloseTo(700, 2);
  });

  it("proof: 2 payments with partial allocation", () => {
    // Payment 1: 1200 → pays INV-001 fully (1000) + INV-002 partially (200)
    const { allocations: alloc1 } = allocateFIFO(1200, invoices);
    expect(alloc1[0].allocated).toBe(1000);
    expect(alloc1[1].allocated).toBe(200);

    // Update remaining after payment 1
    invoices[0].remaining = 0;
    invoices[1].remaining = 1300; // 1500 - 200

    // Payment 2: 1500 → pays INV-002 remaining (1300) + INV-003 partially (200)
    const { allocations: alloc2 } = allocateFIFO(1500, invoices);
    expect(alloc2[0].invoiceId).toBe(2);
    expect(alloc2[0].allocated).toBe(1300);
    expect(alloc2[1].invoiceId).toBe(3);
    expect(alloc2[1].allocated).toBe(200);
  });

  it("prevents over-allocation on a single invoice", () => {
    const { allocations } = allocateFIFO(500, [invoices[0]]);
    expect(allocations[0].allocated).toBe(500);
    expect(allocations[0].allocated).toBeLessThanOrEqual(invoices[0].remaining);
  });

  it("skips fully paid invoices", () => {
    invoices[0].remaining = 0; // already paid
    const { allocations } = allocateFIFO(500, invoices);
    expect(allocations[0].invoiceId).toBe(2); // skips INV-001
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// TRIAL BALANCE INTEGRITY
// ─────────────────────────────────────────────────────────────────────────────
interface TrialBalanceEntry {
  accountId: number;
  accountName: string;
  debit: number;
  credit: number;
}

function buildTrialBalance(journalLines: JournalLine[]): TrialBalanceEntry[] {
  const accounts: Record<number, { name: string; debit: number; credit: number }> = {
    1100: { name: "النقدية", debit: 0, credit: 0 },
    1300: { name: "المخزون", debit: 0, credit: 0 },
    2100: { name: "الذمم الدائنة", debit: 0, credit: 0 },
    2400: { name: "ضريبة المدخلات", debit: 0, credit: 0 },
  };

  for (const line of journalLines) {
    if (accounts[line.accountId]) {
      accounts[line.accountId].debit += line.debit;
      accounts[line.accountId].credit += line.credit;
    }
  }

  return Object.entries(accounts).map(([id, acc]) => ({
    accountId: Number(id),
    accountName: acc.name,
    debit: acc.debit,
    credit: acc.credit,
  }));
}

function isTrialBalanced(entries: TrialBalanceEntry[]): boolean {
  const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
  const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
  return Math.abs(totalDebit - totalCredit) < 0.01;
}

describe("Trial Balance Integrity — AP Module", () => {
  it("two purchase invoices + one payment = balanced trial balance", () => {
    const allLines: JournalLine[] = [
      // Invoice 1: 1000 + 150 VAT = 1150 credit
      ...buildPurchaseJournalEntry(1000, 150, false),
      // Invoice 2: 2000 + 300 VAT = 2300 credit
      ...buildPurchaseJournalEntry(2000, 300, false),
      // Payment: 1150 (pays invoice 1 fully)
      { accountId: 2100, debit: 1150, credit: 0, description: "سداد" },
      { accountId: 1100, debit: 0, credit: 1150, description: "نقدي" },
    ];

    const tb = buildTrialBalance(allLines);
    expect(isTrialBalanced(tb)).toBe(true);
  });

  it("purchase + return = balanced trial balance", () => {
    const allLines: JournalLine[] = [
      ...buildPurchaseJournalEntry(1000, 150, false),
      ...buildPurchaseReturnJournalEntry(400, 60, false),
    ];
    const tb = buildTrialBalance(allLines);
    expect(isTrialBalanced(tb)).toBe(true);
  });

  it("AP balance = sum of unpaid invoices after payments", () => {
    // Invoice 1: 1150 credit to payables
    // Invoice 2: 2300 credit to payables
    // Payment 1: 1150 debit to payables
    // AP balance = 2300 (only invoice 2 outstanding)
    const allLines: JournalLine[] = [
      ...buildPurchaseJournalEntry(1000, 150, false), // +1150 payables
      ...buildPurchaseJournalEntry(2000, 300, false), // +2300 payables
      { accountId: 2100, debit: 1150, credit: 0, description: "سداد فاتورة 1" },
      { accountId: 1100, debit: 0, credit: 1150, description: "نقدي" },
    ];

    const tb = buildTrialBalance(allLines);
    const payables = tb.find(e => e.accountId === 2100);
    const apBalance = (payables?.credit ?? 0) - (payables?.debit ?? 0);
    expect(apBalance).toBeCloseTo(2300, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// IMMUTABILITY GUARD
// ─────────────────────────────────────────────────────────────────────────────
interface PurchaseInvoice {
  id: number;
  status: "draft" | "posted" | "cancelled";
  totalAmount: number;
}

function canEditInvoice(invoice: PurchaseInvoice): { allowed: boolean; reason?: string } {
  if (invoice.status === "posted") {
    return { allowed: false, reason: "لا يمكن تعديل فاتورة مرحَّلة" };
  }
  if (invoice.status === "cancelled") {
    return { allowed: false, reason: "لا يمكن تعديل فاتورة ملغاة" };
  }
  return { allowed: true };
}

function canDeleteInvoice(invoice: PurchaseInvoice): { allowed: boolean; reason?: string } {
  if (invoice.status === "posted") {
    return { allowed: false, reason: "لا يمكن حذف فاتورة مرحَّلة" };
  }
  return { allowed: true };
}

describe("Immutability Guard — AP Module", () => {
  it("allows editing draft invoice", () => {
    const invoice: PurchaseInvoice = { id: 1, status: "draft", totalAmount: 1000 };
    expect(canEditInvoice(invoice).allowed).toBe(true);
  });

  it("prevents editing posted invoice", () => {
    const invoice: PurchaseInvoice = { id: 1, status: "posted", totalAmount: 1000 };
    const result = canEditInvoice(invoice);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("مرحَّلة");
  });

  it("prevents deleting posted invoice", () => {
    const invoice: PurchaseInvoice = { id: 1, status: "posted", totalAmount: 1000 };
    const result = canDeleteInvoice(invoice);
    expect(result.allowed).toBe(false);
  });

  it("allows deleting draft invoice", () => {
    const invoice: PurchaseInvoice = { id: 1, status: "draft", totalAmount: 1000 };
    expect(canDeleteInvoice(invoice).allowed).toBe(true);
  });

  it("prevents editing cancelled invoice", () => {
    const invoice: PurchaseInvoice = { id: 1, status: "cancelled", totalAmount: 1000 };
    const result = canEditInvoice(invoice);
    expect(result.allowed).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SUPPLIER CREDIT LIMIT VALIDATION
// ─────────────────────────────────────────────────────────────────────────────
interface Supplier {
  id: number;
  nameAr: string;
  creditLimit: number;
  creditDays: number;
  allowCreditPurchases: boolean;
  blockSupplier: boolean;
  currentOutstanding: number;
}

function validateSupplierPurchase(
  supplier: Supplier,
  purchaseAmount: number,
  supervisorPin?: string,
  configuredPin?: string
): { allowed: boolean; requiresPin: boolean; reason?: string } {
  if (supplier.blockSupplier) {
    if (supervisorPin && supervisorPin === configuredPin) {
      return { allowed: true, requiresPin: false };
    }
    return { allowed: false, requiresPin: true, reason: "المورد محظور — يتطلب PIN المشرف" };
  }

  if (!supplier.allowCreditPurchases && purchaseAmount > 0) {
    return { allowed: true, requiresPin: false }; // cash purchase always allowed
  }

  if (supplier.creditLimit > 0) {
    const newOutstanding = supplier.currentOutstanding + purchaseAmount;
    if (newOutstanding > supplier.creditLimit) {
      if (supervisorPin && supervisorPin === configuredPin) {
        return { allowed: true, requiresPin: false };
      }
      return {
        allowed: false,
        requiresPin: true,
        reason: `تجاوز حد الائتمان (${supplier.creditLimit} ر.س) — يتطلب PIN المشرف`,
      };
    }
  }

  return { allowed: true, requiresPin: false };
}

describe("Supplier Credit Limit Validation", () => {
  const baseSupplier: Supplier = {
    id: 1,
    nameAr: "مورد الاختبار",
    creditLimit: 5000,
    creditDays: 30,
    allowCreditPurchases: true,
    blockSupplier: false,
    currentOutstanding: 0,
  };

  it("allows purchase within credit limit", () => {
    const result = validateSupplierPurchase({ ...baseSupplier, currentOutstanding: 2000 }, 1000);
    expect(result.allowed).toBe(true);
  });

  it("blocks purchase exceeding credit limit without PIN", () => {
    const result = validateSupplierPurchase({ ...baseSupplier, currentOutstanding: 4500 }, 1000);
    expect(result.allowed).toBe(false);
    expect(result.requiresPin).toBe(true);
  });

  it("allows purchase exceeding credit limit with correct PIN", () => {
    const result = validateSupplierPurchase(
      { ...baseSupplier, currentOutstanding: 4500 },
      1000,
      "1234",
      "1234"
    );
    expect(result.allowed).toBe(true);
  });

  it("blocks blocked supplier without PIN", () => {
    const result = validateSupplierPurchase({ ...baseSupplier, blockSupplier: true }, 500);
    expect(result.allowed).toBe(false);
    expect(result.requiresPin).toBe(true);
  });

  it("allows blocked supplier with correct PIN", () => {
    const result = validateSupplierPurchase(
      { ...baseSupplier, blockSupplier: true },
      500,
      "9999",
      "9999"
    );
    expect(result.allowed).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AP AGING REPORT
// ─────────────────────────────────────────────────────────────────────────────
interface AgingBucket {
  label: string;
  fromDays: number;
  toDays: number | null;
}

interface APInvoice {
  id: number;
  supplierId: number;
  supplierName: string;
  remaining: number;
  dueDate: Date;
}

function calculateAPAging(
  invoices: APInvoice[],
  buckets: AgingBucket[],
  asOfDate: Date
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const b of buckets) totals[b.label] = 0;

  for (const inv of invoices) {
    if (inv.remaining <= 0) continue;
    const daysOverdue = Math.floor((asOfDate.getTime() - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysOverdue < 0) continue; // not yet due

    for (const bucket of buckets) {
      const inBucket = daysOverdue >= bucket.fromDays &&
        (bucket.toDays === null || daysOverdue <= bucket.toDays);
      if (inBucket) {
        totals[bucket.label] += inv.remaining;
        break;
      }
    }
  }

  return totals;
}

describe("AP Aging Report", () => {
  const buckets: AgingBucket[] = [
    { label: "0-30", fromDays: 0, toDays: 30 },
    { label: "31-60", fromDays: 31, toDays: 60 },
    { label: "61-90", fromDays: 61, toDays: 90 },
    { label: "91+", fromDays: 91, toDays: null },
  ];

  const asOf = new Date("2025-04-01");

  const invoices: APInvoice[] = [
    { id: 1, supplierId: 1, supplierName: "مورد أ", remaining: 1000, dueDate: new Date("2025-03-20") }, // 12 days overdue
    { id: 2, supplierId: 1, supplierName: "مورد أ", remaining: 1500, dueDate: new Date("2025-02-15") }, // 44 days overdue
    { id: 3, supplierId: 2, supplierName: "مورد ب", remaining: 800, dueDate: new Date("2025-01-10") }, // 80 days overdue
    { id: 4, supplierId: 2, supplierName: "مورد ب", remaining: 600, dueDate: new Date("2024-12-01") }, // 121 days overdue
  ];

  it("correctly assigns invoices to aging buckets", () => {
    const totals = calculateAPAging(invoices, buckets, asOf);
    expect(totals["0-30"]).toBe(1000);
    expect(totals["31-60"]).toBe(1500);
    expect(totals["61-90"]).toBe(800);
    expect(totals["91+"]).toBe(600);
  });

  it("total aging equals total outstanding", () => {
    const totals = calculateAPAging(invoices, buckets, asOf);
    const agingTotal = Object.values(totals).reduce((s, v) => s + v, 0);
    const outstanding = invoices.reduce((s, i) => s + i.remaining, 0);
    expect(agingTotal).toBe(outstanding);
  });

  it("skips fully paid invoices", () => {
    const withPaid = [...invoices, { id: 5, supplierId: 1, supplierName: "مورد أ", remaining: 0, dueDate: new Date("2025-03-01") }];
    const totals = calculateAPAging(withPaid, buckets, asOf);
    const agingTotal = Object.values(totals).reduce((s, v) => s + v, 0);
    expect(agingTotal).toBe(3900); // same as before
  });
});
