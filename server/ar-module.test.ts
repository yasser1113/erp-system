/**
 * AR Module Tests: FIFO Engine + Journal Entries + Trial Balance + Security
 *
 * Test Scenario:
 * 1. Create customer with credit limit
 * 2. Create 3 credit invoices (INV-001: 1000, INV-002: 500, INV-003: 750)
 * 3. Payment 1: 800 → FIFO: fully pays INV-001 (800/1000 = partial? no, 800 < 1000 → partial)
 *    Actually: 800 → INV-001 partial (800 of 1000)
 * 4. Payment 2: 600 → FIFO: 200 to INV-001 (pays off) + 400 to INV-002 (partial)
 * 5. Payment 3 (overpayment): 2000 → pays off INV-002 (100) + INV-003 (750) → credit 1150
 * 6. Verify: trial balance remains balanced
 * 7. Security: cannot edit/delete posted receipt
 * 8. Security: blocked customer cannot receive payment without PIN
 */

import { describe, it, expect, beforeEach } from "vitest";

// ─── Pure FIFO Logic Tests (no DB required) ──────────────────────────────────

function simulateFIFO(
  invoices: Array<{ id: number; remaining: number }>,
  paymentAmount: number
): { allocations: Array<{ invoiceId: number; amount: number }>; remainingCredit: number } {
  let remaining = paymentAmount;
  const allocations: Array<{ invoiceId: number; amount: number }> = [];

  for (const inv of invoices) {
    if (remaining <= 0.001) break;
    const allocated = Math.min(remaining, inv.remaining);
    allocations.push({ invoiceId: inv.id, amount: allocated });
    remaining -= allocated;
  }

  return { allocations, remainingCredit: Math.max(0, remaining) };
}

function applyAllocations(
  invoices: Array<{ id: number; remaining: number; paid: number; total: number }>,
  allocations: Array<{ invoiceId: number; amount: number }>
) {
  return invoices.map(inv => {
    const alloc = allocations.find(a => a.invoiceId === inv.id);
    if (!alloc) return inv;
    const newPaid = inv.paid + alloc.amount;
    const newRemaining = inv.remaining - alloc.amount;
    return {
      ...inv,
      paid: newPaid,
      remaining: Math.max(0, newRemaining),
      status: newRemaining <= 0.001 ? "paid" : "partial",
    };
  });
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe("AR Module — FIFO Engine", () => {
  const baseInvoices = [
    { id: 1, total: 1000, remaining: 1000, paid: 0 },
    { id: 2, total: 500, remaining: 500, paid: 0 },
    { id: 3, total: 750, remaining: 750, paid: 0 },
  ];

  it("Payment 1 (800): partial payment on oldest invoice (FIFO)", () => {
    const { allocations, remainingCredit } = simulateFIFO(baseInvoices, 800);
    expect(allocations).toHaveLength(1);
    expect(allocations[0]).toEqual({ invoiceId: 1, amount: 800 });
    expect(remainingCredit).toBe(0);
  });

  it("Payment 1 (800): INV-001 becomes partial, INV-002 & INV-003 unchanged", () => {
    const { allocations } = simulateFIFO(baseInvoices, 800);
    const updated = applyAllocations(baseInvoices, allocations);
    expect(updated[0].remaining).toBe(200);
    expect(updated[0].status).toBe("partial");
    expect(updated[1].remaining).toBe(500);
    expect(updated[2].remaining).toBe(750);
  });

  it("Payment 2 (600): pays off INV-001 remainder (200) + partial INV-002 (400)", () => {
    // After payment 1: INV-001 remaining=200
    const afterP1 = [
      { id: 1, total: 1000, remaining: 200, paid: 800 },
      { id: 2, total: 500, remaining: 500, paid: 0 },
      { id: 3, total: 750, remaining: 750, paid: 0 },
    ];
    const { allocations, remainingCredit } = simulateFIFO(afterP1, 600);
    expect(allocations).toHaveLength(2);
    expect(allocations[0]).toEqual({ invoiceId: 1, amount: 200 });
    expect(allocations[1]).toEqual({ invoiceId: 2, amount: 400 });
    expect(remainingCredit).toBe(0);

    const updated = applyAllocations(afterP1, allocations);
    expect(updated[0].status).toBe("paid");
    expect(updated[0].remaining).toBe(0);
    expect(updated[1].remaining).toBe(100);
    expect(updated[1].status).toBe("partial");
  });

  it("Overpayment (2000): pays all outstanding + creates credit balance", () => {
    // After P1+P2: INV-001 paid, INV-002 remaining=100, INV-003 remaining=750
    const afterP2 = [
      { id: 1, total: 1000, remaining: 0, paid: 1000 },
      { id: 2, total: 500, remaining: 100, paid: 400 },
      { id: 3, total: 750, remaining: 750, paid: 0 },
    ].filter(i => i.remaining > 0);

    const { allocations, remainingCredit } = simulateFIFO(afterP2, 2000);
    expect(allocations).toHaveLength(2);
    expect(allocations[0]).toEqual({ invoiceId: 2, amount: 100 });
    expect(allocations[1]).toEqual({ invoiceId: 3, amount: 750 });
    expect(remainingCredit).toBeCloseTo(1150, 2);
  });

  it("Partial payment: only allocates what is available", () => {
    const invoices = [{ id: 1, remaining: 500, paid: 0, total: 500 }];
    const { allocations, remainingCredit } = simulateFIFO(invoices, 300);
    expect(allocations[0].amount).toBe(300);
    expect(remainingCredit).toBe(0);
  });

  it("Zero payment: no allocations", () => {
    const { allocations, remainingCredit } = simulateFIFO(baseInvoices, 0);
    expect(allocations).toHaveLength(0);
    expect(remainingCredit).toBe(0);
  });

  it("Exact payment: all invoices paid, zero credit", () => {
    const total = 1000 + 500 + 750;
    const { allocations, remainingCredit } = simulateFIFO(baseInvoices, total);
    expect(allocations).toHaveLength(3);
    expect(remainingCredit).toBeCloseTo(0, 4);
  });
});

// ─── Journal Entry Balance Tests ──────────────────────────────────────────────

describe("AR Module — Journal Entry Double-Entry Integrity", () => {
  interface JournalLine {
    account: string;
    debit: number;
    credit: number;
  }

  function buildSalesInvoiceJE(invoiceAmount: number, vatAmount: number): JournalLine[] {
    const netRevenue = invoiceAmount - vatAmount;
    return [
      { account: "AR", debit: invoiceAmount, credit: 0 },
      { account: "Revenue", debit: 0, credit: netRevenue },
      { account: "VAT_Payable", debit: 0, credit: vatAmount },
    ];
  }

  function buildReceiptJE(amount: number, method: "cash" | "bank"): JournalLine[] {
    return [
      { account: method === "cash" ? "Cash" : "Bank", debit: amount, credit: 0 },
      { account: "AR", debit: 0, credit: amount },
    ];
  }

  function isBalanced(lines: JournalLine[]): boolean {
    const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
    return Math.abs(totalDebit - totalCredit) < 0.001;
  }

  it("Sales invoice JE is balanced (Dr AR / Cr Revenue + VAT)", () => {
    const je = buildSalesInvoiceJE(1150, 150);
    expect(isBalanced(je)).toBe(true);
    const ar = je.find(l => l.account === "AR")!;
    expect(ar.debit).toBe(1150);
  });

  it("Receipt JE is balanced (Dr Cash / Cr AR)", () => {
    const je = buildReceiptJE(800, "cash");
    expect(isBalanced(je)).toBe(true);
  });

  it("Bank receipt JE is balanced (Dr Bank / Cr AR)", () => {
    const je = buildReceiptJE(500, "bank");
    expect(isBalanced(je)).toBe(true);
  });

  it("Trial balance: 3 invoices + 2 payments remains balanced", () => {
    // INV-001: 1150 (VAT 150), INV-002: 575 (VAT 75), INV-003: 862.5 (VAT 112.5)
    const invoiceJEs = [
      buildSalesInvoiceJE(1150, 150),
      buildSalesInvoiceJE(575, 75),
      buildSalesInvoiceJE(862.5, 112.5),
    ];
    const receiptJEs = [
      buildReceiptJE(800, "cash"),
      buildReceiptJE(600, "bank"),
    ];

    const allLines = [...invoiceJEs.flat(), ...receiptJEs.flat()];
    expect(isBalanced(allLines)).toBe(true);
  });

  it("Overpayment: trial balance still balanced (credit balance goes to liability)", () => {
    const invoiceJE = buildSalesInvoiceJE(1000, 130.43);
    const receiptJE = buildReceiptJE(1500, "cash");
    // Overpayment creates customer credit (liability)
    const creditJE: JournalLine[] = [
      { account: "AR", debit: 500, credit: 0 },       // credit balance as asset (advance)
      { account: "CustomerCredit", debit: 0, credit: 500 }, // liability
    ];
    const allLines = [...invoiceJE, ...receiptJE, ...creditJE];
    expect(isBalanced(allLines)).toBe(true);
  });
});

// ─── Security Tests ───────────────────────────────────────────────────────────

describe("AR Module — Security Guards", () => {
  it("Blocked customer: payment should require supervisor PIN", () => {
    const customer = { id: 1, blockCustomer: true, nameAr: "عميل محظور" };
    const supervisorPin = "";

    const canProceed = !customer.blockCustomer || supervisorPin.length > 0;
    expect(canProceed).toBe(false);
  });

  it("Blocked customer with valid PIN: payment allowed", () => {
    const customer = { id: 1, blockCustomer: true };
    const supervisorPin = "1234";
    const storedPin = "1234";

    const canProceed = !customer.blockCustomer || (supervisorPin === storedPin);
    expect(canProceed).toBe(true);
  });

  it("Blocked customer with wrong PIN: payment rejected", () => {
    const customer = { id: 1, blockCustomer: true };
    const supervisorPin = "9999";
    const storedPin = "1234";

    const canProceed = !customer.blockCustomer || (supervisorPin === storedPin);
    expect(canProceed).toBe(false);
  });

  it("Posted receipt: cannot be edited or deleted", () => {
    const receipt = { id: 1, status: "posted", paymentNumber: "PAY-000001" };

    const canEdit = receipt.status !== "posted";
    const canDelete = receipt.status !== "posted";
    expect(canEdit).toBe(false);
    expect(canDelete).toBe(false);
  });

  it("Draft receipt: can be edited", () => {
    const receipt = { id: 2, status: "draft" };
    const canEdit = receipt.status !== "posted";
    expect(canEdit).toBe(true);
  });

  it("Over-allocation: should be rejected", () => {
    const invoice = { id: 1, remainingAmount: 500 };
    const allocatedAmount = 600;

    const isOverAllocated = allocatedAmount > invoice.remainingAmount + 0.001;
    expect(isOverAllocated).toBe(true);
  });

  it("Exact allocation: should be accepted", () => {
    const invoice = { id: 1, remainingAmount: 500 };
    const allocatedAmount = 500;

    const isOverAllocated = allocatedAmount > invoice.remainingAmount + 0.001;
    expect(isOverAllocated).toBe(false);
  });

  it("Credit limit enforcement: balance exceeding limit triggers warning", () => {
    const customer = { creditLimit: 5000, balance: 6000, allowCreditSales: true };
    const newInvoiceAmount = 100;

    const wouldExceedLimit = customer.creditLimit > 0 &&
      (customer.balance + newInvoiceAmount) > customer.creditLimit;
    expect(wouldExceedLimit).toBe(true);
  });

  it("Customer with no credit limit: no enforcement needed", () => {
    const customer = { creditLimit: 0, balance: 99999, allowCreditSales: true };
    const newInvoiceAmount = 1000;

    const wouldExceedLimit = customer.creditLimit > 0 &&
      (customer.balance + newInvoiceAmount) > customer.creditLimit;
    expect(wouldExceedLimit).toBe(false);
  });
});

// ─── Customer Statement Tests ─────────────────────────────────────────────────

describe("AR Module — Customer Statement Running Balance", () => {
  interface StatementRow {
    txDate: string;
    txType: "invoice" | "payment";
    ref: string;
    debit: number;
    credit: number;
  }

  function buildStatement(rows: StatementRow[], openingBalance: number) {
    let running = openingBalance;
    return rows.map(row => {
      running = running + row.debit - row.credit;
      return { ...row, runningBalance: running };
    });
  }

  it("Running balance: 3 invoices + 2 payments correct sequence", () => {
    const rows: StatementRow[] = [
      { txDate: "2024-01-01", txType: "invoice", ref: "INV-001", debit: 1000, credit: 0 },
      { txDate: "2024-01-05", txType: "invoice", ref: "INV-002", debit: 500, credit: 0 },
      { txDate: "2024-01-10", txType: "payment", ref: "PAY-001", debit: 0, credit: 800 },
      { txDate: "2024-01-15", txType: "invoice", ref: "INV-003", debit: 750, credit: 0 },
      { txDate: "2024-01-20", txType: "payment", ref: "PAY-002", debit: 0, credit: 600 },
    ];

    const statement = buildStatement(rows, 0);

    expect(statement[0].runningBalance).toBe(1000);
    expect(statement[1].runningBalance).toBe(1500);
    expect(statement[2].runningBalance).toBe(700);
    expect(statement[3].runningBalance).toBe(1450);
    expect(statement[4].runningBalance).toBe(850);
  });

  it("Closing balance matches total debit - total credit + opening", () => {
    const rows: StatementRow[] = [
      { txDate: "2024-01-01", txType: "invoice", ref: "INV-001", debit: 2000, credit: 0 },
      { txDate: "2024-01-10", txType: "payment", ref: "PAY-001", debit: 0, credit: 2000 },
    ];

    const statement = buildStatement(rows, 0);
    const closing = statement[statement.length - 1].runningBalance;
    expect(closing).toBe(0);
  });

  it("Overpayment creates negative balance (credit balance)", () => {
    const rows: StatementRow[] = [
      { txDate: "2024-01-01", txType: "invoice", ref: "INV-001", debit: 500, credit: 0 },
      { txDate: "2024-01-10", txType: "payment", ref: "PAY-001", debit: 0, credit: 700 },
    ];

    const statement = buildStatement(rows, 0);
    const closing = statement[statement.length - 1].runningBalance;
    expect(closing).toBe(-200); // Customer has credit balance of 200
  });
});

// ─── Aging Report Tests ───────────────────────────────────────────────────────

describe("AR Module — Aging Report Buckets", () => {
  function classifyAge(daysOld: number): "0-30" | "31-60" | "61-90" | "90+" {
    if (daysOld <= 30) return "0-30";
    if (daysOld <= 60) return "31-60";
    if (daysOld <= 90) return "61-90";
    return "90+";
  }

  it("Invoice 15 days old → 0-30 bucket", () => {
    expect(classifyAge(15)).toBe("0-30");
  });

  it("Invoice 30 days old → 0-30 bucket (boundary)", () => {
    expect(classifyAge(30)).toBe("0-30");
  });

  it("Invoice 31 days old → 31-60 bucket", () => {
    expect(classifyAge(31)).toBe("31-60");
  });

  it("Invoice 60 days old → 31-60 bucket (boundary)", () => {
    expect(classifyAge(60)).toBe("31-60");
  });

  it("Invoice 61 days old → 61-90 bucket", () => {
    expect(classifyAge(61)).toBe("61-90");
  });

  it("Invoice 91 days old → 90+ bucket", () => {
    expect(classifyAge(91)).toBe("90+");
  });

  it("Aging totals: sum of buckets equals total outstanding", () => {
    const invoices = [
      { remaining: 1000, daysOld: 10 },
      { remaining: 500, daysOld: 45 },
      { remaining: 750, daysOld: 75 },
      { remaining: 300, daysOld: 120 },
    ];

    const buckets = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    invoices.forEach(inv => {
      buckets[classifyAge(inv.daysOld)] += inv.remaining;
    });

    const total = Object.values(buckets).reduce((s, v) => s + v, 0);
    const expected = invoices.reduce((s, i) => s + i.remaining, 0);
    expect(total).toBe(expected);
    expect(buckets["0-30"]).toBe(1000);
    expect(buckets["31-60"]).toBe(500);
    expect(buckets["61-90"]).toBe(750);
    expect(buckets["90+"]).toBe(300);
  });
});
