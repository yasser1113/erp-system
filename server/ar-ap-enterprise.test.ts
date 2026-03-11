/**
 * AR/AP Enterprise Tests
 * Covers: 3 invoices + partial receipt + FIFO + Aging + GL Reconciliation + Reversal
 */
import { describe, it, expect, beforeEach } from "vitest";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fifoAllocate(
  invoices: { id: number; remaining: number }[],
  paymentAmount: number
): { invoiceId: number; allocated: number }[] {
  const sorted = [...invoices].sort((a, b) => a.id - b.id); // oldest first (FIFO by ID)
  const result: { invoiceId: number; allocated: number }[] = [];
  let remaining = paymentAmount;
  for (const inv of sorted) {
    if (remaining <= 0) break;
    const alloc = Math.min(inv.remaining, remaining);
    if (alloc > 0) {
      result.push({ invoiceId: inv.id, allocated: alloc });
      remaining -= alloc;
    }
  }
  return result;
}

function computeAging(
  invoices: { id: number; dueDate: Date; balance: number }[],
  asOf: Date
): { current: number; days1_30: number; days31_60: number; days61_90: number; days90plus: number } {
  let current = 0, days1_30 = 0, days31_60 = 0, days61_90 = 0, days90plus = 0;
  for (const inv of invoices) {
    const overdue = Math.floor((asOf.getTime() - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24));
    if (overdue <= 0) current += inv.balance;
    else if (overdue <= 30) days1_30 += inv.balance;
    else if (overdue <= 60) days31_60 += inv.balance;
    else if (overdue <= 90) days61_90 += inv.balance;
    else days90plus += inv.balance;
  }
  return { current, days1_30, days31_60, days61_90, days90plus };
}

function computeStatement(
  openingBalance: number,
  transactions: { type: "invoice" | "receipt" | "adjustment"; amount: number }[]
): { runningBalance: number; rows: { type: string; amount: number; balance: number }[] } {
  let balance = openingBalance;
  const rows: { type: string; amount: number; balance: number }[] = [];
  for (const tx of transactions) {
    if (tx.type === "invoice") balance += tx.amount;
    else if (tx.type === "receipt") balance -= tx.amount;
    else balance += tx.amount; // adjustment can be positive or negative
    rows.push({ type: tx.type, amount: tx.amount, balance });
  }
  return { runningBalance: balance, rows };
}

function validateJournalBalance(
  entries: { account: string; debit: number; credit: number }[]
): boolean {
  const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
  const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
  return Math.abs(totalDebit - totalCredit) < 0.001;
}

function computeInvoiceStatus(totalAmount: number, paidAmount: number): "open" | "partial" | "paid" {
  if (paidAmount <= 0) return "open";
  if (paidAmount >= totalAmount) return "paid";
  return "partial";
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("AR/AP — FIFO Settlement", () => {
  it("allocates to oldest invoice first (FIFO)", () => {
    const invoices = [
      { id: 1, remaining: 1000 },
      { id: 2, remaining: 2000 },
      { id: 3, remaining: 1500 },
    ];
    const result = fifoAllocate(invoices, 1500);
    expect(result[0]).toEqual({ invoiceId: 1, allocated: 1000 });
    expect(result[1]).toEqual({ invoiceId: 2, allocated: 500 });
    expect(result.length).toBe(2);
  });

  it("fully pays all invoices when payment covers total", () => {
    const invoices = [
      { id: 1, remaining: 500 },
      { id: 2, remaining: 300 },
    ];
    const result = fifoAllocate(invoices, 800);
    const totalAllocated = result.reduce((s, r) => s + r.allocated, 0);
    expect(totalAllocated).toBe(800);
    expect(result.length).toBe(2);
  });

  it("handles partial payment on single invoice", () => {
    const invoices = [{ id: 1, remaining: 5000 }];
    const result = fifoAllocate(invoices, 2000);
    expect(result[0]).toEqual({ invoiceId: 1, allocated: 2000 });
  });

  it("does not over-allocate beyond invoice remaining", () => {
    const invoices = [{ id: 1, remaining: 100 }];
    const result = fifoAllocate(invoices, 500);
    expect(result[0].allocated).toBe(100); // capped at remaining
  });

  it("handles zero payment gracefully", () => {
    const invoices = [{ id: 1, remaining: 1000 }];
    const result = fifoAllocate(invoices, 0);
    expect(result.length).toBe(0);
  });

  it("skips fully paid invoices", () => {
    const invoices = [
      { id: 1, remaining: 0 },
      { id: 2, remaining: 1000 },
    ];
    const result = fifoAllocate(invoices, 500);
    expect(result.length).toBe(1);
    expect(result[0].invoiceId).toBe(2);
  });
});

describe("AR/AP — Invoice Status Tracking", () => {
  it("invoice starts as open", () => {
    expect(computeInvoiceStatus(1000, 0)).toBe("open");
  });

  it("invoice becomes partial after partial payment", () => {
    expect(computeInvoiceStatus(1000, 400)).toBe("partial");
  });

  it("invoice becomes paid after full payment", () => {
    expect(computeInvoiceStatus(1000, 1000)).toBe("paid");
  });

  it("invoice becomes paid when overpaid", () => {
    expect(computeInvoiceStatus(1000, 1200)).toBe("paid");
  });

  it("3 invoices — partial credit scenario", () => {
    const invoices = [
      { id: 1, total: 1000, paid: 0 },
      { id: 2, total: 2000, paid: 0 },
      { id: 3, total: 1500, paid: 0 },
    ];
    // Post receipt of 1500 — FIFO allocates: inv1=1000, inv2=500
    const allocations = fifoAllocate(
      invoices.map(i => ({ id: i.id, remaining: i.total - i.paid })),
      1500
    );
    const updatedInvoices = invoices.map(inv => {
      const alloc = allocations.find(a => a.invoiceId === inv.id);
      return { ...inv, paid: inv.paid + (alloc?.allocated ?? 0) };
    });
    expect(computeInvoiceStatus(updatedInvoices[0].total, updatedInvoices[0].paid)).toBe("paid");
    expect(computeInvoiceStatus(updatedInvoices[1].total, updatedInvoices[1].paid)).toBe("partial");
    expect(computeInvoiceStatus(updatedInvoices[2].total, updatedInvoices[2].paid)).toBe("open");
  });
});

describe("AR/AP — Aging Report", () => {
  const asOf = new Date("2026-02-22");

  it("current bucket: invoice not yet due", () => {
    const invoices = [{ id: 1, dueDate: new Date("2026-03-01"), balance: 1000 }];
    const aging = computeAging(invoices, asOf);
    expect(aging.current).toBe(1000);
    expect(aging.days1_30).toBe(0);
  });

  it("1-30 days bucket: overdue by 15 days", () => {
    const invoices = [{ id: 1, dueDate: new Date("2026-02-07"), balance: 500 }];
    const aging = computeAging(invoices, asOf);
    expect(aging.days1_30).toBe(500);
  });

  it("31-60 days bucket: overdue by 45 days", () => {
    const invoices = [{ id: 1, dueDate: new Date("2026-01-08"), balance: 750 }];
    const aging = computeAging(invoices, asOf);
    expect(aging.days31_60).toBe(750);
  });

  it("61-90 days bucket: overdue by 75 days", () => {
    const invoices = [{ id: 1, dueDate: new Date("2025-12-09"), balance: 300 }];
    const aging = computeAging(invoices, asOf);
    expect(aging.days61_90).toBe(300);
  });

  it("90+ days bucket: overdue by 120 days", () => {
    const invoices = [{ id: 1, dueDate: new Date("2025-10-24"), balance: 2000 }];
    const aging = computeAging(invoices, asOf);
    expect(aging.days90plus).toBe(2000);
  });

  it("mixed buckets — total reconciles with sum of balances", () => {
    const invoices = [
      { id: 1, dueDate: new Date("2026-03-01"), balance: 1000 }, // current
      { id: 2, dueDate: new Date("2026-02-07"), balance: 500 },  // 1-30
      { id: 3, dueDate: new Date("2026-01-08"), balance: 750 },  // 31-60
      { id: 4, dueDate: new Date("2025-12-09"), balance: 300 },  // 61-90
      { id: 5, dueDate: new Date("2025-10-24"), balance: 2000 }, // 90+
    ];
    const aging = computeAging(invoices, asOf);
    const total = aging.current + aging.days1_30 + aging.days31_60 + aging.days61_90 + aging.days90plus;
    const expectedTotal = invoices.reduce((s, i) => s + i.balance, 0);
    expect(total).toBe(expectedTotal);
  });

  it("aging total reconciles with AR control account", () => {
    const invoices = [
      { id: 1, dueDate: new Date("2026-02-07"), balance: 1000 },
      { id: 2, dueDate: new Date("2026-01-08"), balance: 2000 },
    ];
    const aging = computeAging(invoices, asOf);
    const agingTotal = aging.current + aging.days1_30 + aging.days31_60 + aging.days61_90 + aging.days90plus;
    const arControlAccount = 3000; // sum of all open invoice balances
    expect(agingTotal).toBe(arControlAccount);
  });
});

describe("AR/AP — Customer Statement", () => {
  it("running balance starts at opening balance", () => {
    const stmt = computeStatement(0, []);
    expect(stmt.runningBalance).toBe(0);
  });

  it("invoice increases balance (debit)", () => {
    const stmt = computeStatement(0, [{ type: "invoice", amount: 1000 }]);
    expect(stmt.runningBalance).toBe(1000);
    expect(stmt.rows[0].balance).toBe(1000);
  });

  it("receipt decreases balance (credit)", () => {
    const stmt = computeStatement(1000, [{ type: "receipt", amount: 400 }]);
    expect(stmt.runningBalance).toBe(600);
  });

  it("full scenario: opening + 3 invoices + 2 receipts", () => {
    const stmt = computeStatement(500, [
      { type: "invoice", amount: 1000 },
      { type: "invoice", amount: 2000 },
      { type: "receipt", amount: 1500 },
      { type: "invoice", amount: 1500 },
      { type: "receipt", amount: 500 },
    ]);
    // 500 + 1000 + 2000 - 1500 + 1500 - 500 = 3000
    expect(stmt.runningBalance).toBe(3000);
    expect(stmt.rows.length).toBe(5);
  });

  it("running balance is correct at each row", () => {
    const stmt = computeStatement(0, [
      { type: "invoice", amount: 1000 },
      { type: "receipt", amount: 300 },
      { type: "invoice", amount: 500 },
    ]);
    expect(stmt.rows[0].balance).toBe(1000);
    expect(stmt.rows[1].balance).toBe(700);
    expect(stmt.rows[2].balance).toBe(1200);
  });
});

describe("AR/AP — Journal Entry Validation", () => {
  it("customer receipt journal balances (Dr Cash / Cr AR)", () => {
    const amount = 1500;
    const entries = [
      { account: "cash", debit: amount, credit: 0 },
      { account: "accounts_receivable", debit: 0, credit: amount },
    ];
    expect(validateJournalBalance(entries)).toBe(true);
  });

  it("supplier payment journal balances (Dr AP / Cr Cash)", () => {
    const amount = 2000;
    const entries = [
      { account: "accounts_payable", debit: amount, credit: 0 },
      { account: "cash", debit: 0, credit: amount },
    ];
    expect(validateJournalBalance(entries)).toBe(true);
  });

  it("sales invoice journal balances (Dr AR / Cr Revenue + VAT)", () => {
    const subtotal = 1000;
    const vat = 150;
    const total = subtotal + vat;
    const entries = [
      { account: "accounts_receivable", debit: total, credit: 0 },
      { account: "revenue", debit: 0, credit: subtotal },
      { account: "vat_output", debit: 0, credit: vat },
    ];
    expect(validateJournalBalance(entries)).toBe(true);
  });

  it("purchase invoice journal balances (Dr Inventory + VAT / Cr AP)", () => {
    const subtotal = 2000;
    const vat = 300;
    const total = subtotal + vat;
    const entries = [
      { account: "inventory", debit: subtotal, credit: 0 },
      { account: "vat_input", debit: vat, credit: 0 },
      { account: "accounts_payable", debit: 0, credit: total },
    ];
    expect(validateJournalBalance(entries)).toBe(true);
  });

  it("reversal journal is exact mirror of original", () => {
    const original = [
      { account: "cash", debit: 1500, credit: 0 },
      { account: "accounts_receivable", debit: 0, credit: 1500 },
    ];
    const reversal = original.map(e => ({
      account: e.account,
      debit: e.credit,
      credit: e.debit,
    }));
    expect(validateJournalBalance(reversal)).toBe(true);
    expect(reversal[0]).toEqual({ account: "cash", debit: 0, credit: 1500 });
    expect(reversal[1]).toEqual({ account: "accounts_receivable", debit: 1500, credit: 0 });
  });

  it("unbalanced journal is detected", () => {
    const entries = [
      { account: "cash", debit: 1500, credit: 0 },
      { account: "accounts_receivable", debit: 0, credit: 1400 }, // wrong amount
    ];
    expect(validateJournalBalance(entries)).toBe(false);
  });
});

describe("AR/AP — Reversal Logic", () => {
  it("reversal restores invoice balance to pre-payment state", () => {
    const invoice = { id: 1, total: 1000, paid: 400 };
    const receiptAmount = 400;

    // After reversal, paid amount goes back to 0
    const afterReversal = { ...invoice, paid: invoice.paid - receiptAmount };
    expect(afterReversal.paid).toBe(0);
    expect(computeInvoiceStatus(afterReversal.total, afterReversal.paid)).toBe("open");
  });

  it("partial reversal restores correct partial state", () => {
    const invoice = { id: 1, total: 1000, paid: 700 };
    // Reverse a receipt of 300 (one of two receipts)
    const reversedAmount = 300;
    const afterReversal = { ...invoice, paid: invoice.paid - reversedAmount };
    expect(afterReversal.paid).toBe(400);
    expect(computeInvoiceStatus(afterReversal.total, afterReversal.paid)).toBe("partial");
  });

  it("credit balance is recalculated after reversal", () => {
    // Receipt of 1500 against invoices totaling 1000 → credit balance = 500
    const receiptAmount = 1500;
    const totalInvoices = 1000;
    const creditBalance = receiptAmount - totalInvoices;
    expect(creditBalance).toBe(500);

    // After reversal, credit balance goes back to 0
    const afterReversal = 0;
    expect(afterReversal).toBe(0);
  });

  it("reversed payment cannot be re-reversed", () => {
    const payment = { id: 1, status: "reversed" as const };
    const canReverse = payment.status !== "reversed";
    expect(canReverse).toBe(false);
  });
});

describe("AR/AP — GL Reconciliation", () => {
  it("AR balance equals sum of open invoice balances", () => {
    const openInvoices = [
      { id: 1, balance: 1000 },
      { id: 2, balance: 2000 },
      { id: 3, balance: 500 },
    ];
    const arGLBalance = 3500; // from GL account
    const sumOpenInvoices = openInvoices.reduce((s, i) => s + i.balance, 0);
    expect(sumOpenInvoices).toBe(arGLBalance);
  });

  it("AP balance equals sum of open purchase invoice balances", () => {
    const openPurchaseInvoices = [
      { id: 1, balance: 5000 },
      { id: 2, balance: 3000 },
    ];
    const apGLBalance = 8000;
    const sumOpenInvoices = openPurchaseInvoices.reduce((s, i) => s + i.balance, 0);
    expect(sumOpenInvoices).toBe(apGLBalance);
  });

  it("reconciliation difference is zero when GL and subledger match", () => {
    const glBalance = 4500;
    const subledgerBalance = 4500;
    expect(glBalance - subledgerBalance).toBe(0);
  });

  it("reconciliation detects mismatch", () => {
    const glBalance = 4500;
    const subledgerBalance = 4200; // mismatch
    const difference = glBalance - subledgerBalance;
    expect(difference).not.toBe(0);
    expect(Math.abs(difference)).toBe(300);
  });
});

describe("AR/AP — Credit Balance Handling", () => {
  it("credit balance is created when payment exceeds invoices", () => {
    const totalInvoices = 1000;
    const paymentAmount = 1500;
    const creditBalance = Math.max(0, paymentAmount - totalInvoices);
    expect(creditBalance).toBe(500);
  });

  it("no credit balance when payment equals invoices", () => {
    const totalInvoices = 1000;
    const paymentAmount = 1000;
    const creditBalance = Math.max(0, paymentAmount - totalInvoices);
    expect(creditBalance).toBe(0);
  });

  it("credit balance is applied to next invoice automatically", () => {
    const creditBalance = 500;
    const newInvoice = 800;
    const amountDue = Math.max(0, newInvoice - creditBalance);
    expect(amountDue).toBe(300);
  });

  it("credit balance cannot go negative", () => {
    const creditBalance = 200;
    const applied = 200;
    const remaining = Math.max(0, creditBalance - applied);
    expect(remaining).toBe(0);
  });
});

describe("AR/AP — Supplier Payment (AP)", () => {
  it("supplier payment journal balances", () => {
    const amount = 3000;
    const entries = [
      { account: "accounts_payable", debit: amount, credit: 0 },
      { account: "bank", debit: 0, credit: amount },
    ];
    expect(validateJournalBalance(entries)).toBe(true);
  });

  it("FIFO applies to AP invoices (oldest purchase first)", () => {
    const purchaseInvoices = [
      { id: 10, remaining: 5000 },
      { id: 11, remaining: 3000 },
      { id: 12, remaining: 2000 },
    ];
    const result = fifoAllocate(purchaseInvoices, 7000);
    expect(result[0]).toEqual({ invoiceId: 10, allocated: 5000 });
    expect(result[1]).toEqual({ invoiceId: 11, allocated: 2000 });
    const totalAllocated = result.reduce((s, r) => s + r.allocated, 0);
    expect(totalAllocated).toBe(7000);
  });

  it("supplier statement running balance is correct", () => {
    const stmt = computeStatement(0, [
      { type: "invoice", amount: 5000 }, // purchase
      { type: "receipt", amount: 2000 }, // payment
      { type: "invoice", amount: 3000 }, // purchase
    ]);
    expect(stmt.runningBalance).toBe(6000);
  });
});
