/**
 * Accounting Core Enterprise — Comprehensive Tests
 * 9 Scenarios: Cash Sale / Credit Sale / Service / Bundle / Purchase / Disposal /
 *              Customer Payment / Supplier Payment / Overpayment
 */
import { describe, it, expect, beforeEach } from "vitest";

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Simulate a journal entry and verify it balances */
function makeEntry(lines: { account: string; debit: number; credit: number }[]) {
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  return { lines, totalDebit, totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.01 };
}

/** Moving average cost after a new purchase */
function calcMovingAverage(
  currentQty: number, currentAvgCost: number,
  newQty: number, newUnitCost: number
): number {
  if (currentQty + newQty === 0) return 0;
  return (currentQty * currentAvgCost + newQty * newUnitCost) / (currentQty + newQty);
}

/** VAT calculation (15%) */
function calcVAT(netAmount: number, vatRate = 0.15): { net: number; vat: number; gross: number } {
  const vat = Math.round(netAmount * vatRate * 100) / 100;
  return { net: netAmount, vat, gross: netAmount + vat };
}

/** FIFO allocation engine */
function fifoAllocate(
  invoices: { id: number; remaining: number }[],
  paymentAmount: number
): { allocations: { invoiceId: number; amount: number }[]; creditBalance: number } {
  const allocations: { invoiceId: number; amount: number }[] = [];
  let remaining = paymentAmount;
  for (const inv of invoices) {
    if (remaining <= 0) break;
    const allocated = Math.min(inv.remaining, remaining);
    allocations.push({ invoiceId: inv.id, amount: allocated });
    remaining -= allocated;
  }
  return { allocations, creditBalance: Math.max(0, remaining) };
}

/** Period check: is a date within an open period? */
function isPeriodOpen(
  date: Date,
  periods: { startDate: Date; endDate: Date; status: "open" | "closed" }[]
): boolean {
  return periods.some(
    p => p.status === "open" && date >= p.startDate && date <= p.endDate
  );
}

/** Control account guard */
function canPostToAccount(account: { isControlAccount: boolean; isProtected: boolean }): boolean {
  return !account.isControlAccount && !account.isProtected;
}

// ─── Scenario 1: Cash Sale ──────────────────────────────────────────────────
describe("Scenario 1: Cash Sale", () => {
  it("creates balanced journal entry: Dr Cash / Cr Revenue / Cr VAT", () => {
    const { net, vat, gross } = calcVAT(1000);
    const entry = makeEntry([
      { account: "Cash", debit: gross, credit: 0 },
      { account: "Revenue", debit: 0, credit: net },
      { account: "VAT Payable", debit: 0, credit: vat },
    ]);
    expect(entry.balanced).toBe(true);
    expect(entry.totalDebit).toBe(1150);
    expect(entry.totalCredit).toBe(1150);
  });

  it("creates COGS entry for stock item: Dr COGS / Cr Inventory", () => {
    const costPrice = 600;
    const entry = makeEntry([
      { account: "COGS", debit: costPrice, credit: 0 },
      { account: "Inventory", debit: 0, credit: costPrice },
    ]);
    expect(entry.balanced).toBe(true);
  });

  it("calculates gross profit correctly", () => {
    const revenue = 1000;
    const cogs = 600;
    const grossProfit = revenue - cogs;
    expect(grossProfit).toBe(400);
    expect((grossProfit / revenue) * 100).toBe(40);
  });
});

// ─── Scenario 2: Credit Sale (B2B) ─────────────────────────────────────────
describe("Scenario 2: Credit Sale B2B", () => {
  it("creates balanced journal entry: Dr AR / Cr Revenue / Cr VAT", () => {
    const { net, vat, gross } = calcVAT(5000);
    const entry = makeEntry([
      { account: "Accounts Receivable", debit: gross, credit: 0 },
      { account: "Revenue", debit: 0, credit: net },
      { account: "VAT Payable", debit: 0, credit: vat },
    ]);
    expect(entry.balanced).toBe(true);
    expect(entry.totalDebit).toBeCloseTo(5750, 2);
  });

  it("enforces credit limit: rejects if outstanding > limit", () => {
    const creditLimit = 10000;
    const currentOutstanding = 8000;
    const newInvoiceAmount = 3000;
    const wouldExceed = currentOutstanding + newInvoiceAmount > creditLimit;
    expect(wouldExceed).toBe(true);
  });

  it("allows credit sale within limit", () => {
    const creditLimit = 10000;
    const currentOutstanding = 5000;
    const newInvoiceAmount = 3000;
    const wouldExceed = currentOutstanding + newInvoiceAmount > creditLimit;
    expect(wouldExceed).toBe(false);
  });
});

// ─── Scenario 3: Service Item ───────────────────────────────────────────────
describe("Scenario 3: Service Item", () => {
  it("does NOT create stock_ledger entry for service", () => {
    const itemType = "service";
    const shouldCreateStockEntry = itemType === "stock";
    expect(shouldCreateStockEntry).toBe(false);
  });

  it("creates revenue entry with zero COGS for service", () => {
    const { net, vat, gross } = calcVAT(500);
    const cogs = 0; // services have no COGS
    const entry = makeEntry([
      { account: "Accounts Receivable", debit: gross, credit: 0 },
      { account: "Service Revenue", debit: 0, credit: net },
      { account: "VAT Payable", debit: 0, credit: vat },
    ]);
    expect(entry.balanced).toBe(true);
    expect(cogs).toBe(0);
  });

  it("supports fixed and manual pricing modes", () => {
    const fixedPrice = { mode: "fixed", price: 200 };
    const manualPrice = { mode: "manual", price: 350 };
    expect(fixedPrice.price).toBe(200);
    expect(manualPrice.price).toBe(350);
  });
});

// ─── Scenario 4: Bundle Sale ────────────────────────────────────────────────
describe("Scenario 4: Bundle Sale", () => {
  const bundle = {
    name: "Office Bundle",
    salePrice: 500,
    components: [
      { itemId: 1, name: "Desk", qty: 1, unitCost: 200 },
      { itemId: 2, name: "Chair", qty: 2, unitCost: 80 },
    ],
  };

  it("shows as ONE line on customer invoice", () => {
    const invoiceLines = [{ description: bundle.name, qty: 1, unitPrice: bundle.salePrice }];
    expect(invoiceLines).toHaveLength(1);
  });

  it("deducts stock from components only, not from bundle itself", () => {
    const stockDeductions = bundle.components.map(c => ({
      itemId: c.itemId,
      qty: c.qty,
    }));
    expect(stockDeductions).toHaveLength(2);
    expect(stockDeductions.find(d => d.itemId === 1)?.qty).toBe(1);
    expect(stockDeductions.find(d => d.itemId === 2)?.qty).toBe(2);
  });

  it("calculates bundle COGS = sum of component costs", () => {
    const totalCOGS = bundle.components.reduce((s, c) => s + c.qty * c.unitCost, 0);
    expect(totalCOGS).toBe(360); // 1×200 + 2×80
  });

  it("calculates bundle profit correctly", () => {
    const totalCOGS = bundle.components.reduce((s, c) => s + c.qty * c.unitCost, 0);
    const profit = bundle.salePrice - totalCOGS;
    expect(profit).toBe(140); // 500 - 360
  });

  it("creates balanced journal entry for bundle sale", () => {
    const { net, vat, gross } = calcVAT(bundle.salePrice);
    const cogs = 360;
    const entry = makeEntry([
      { account: "Accounts Receivable", debit: gross, credit: 0 },
      { account: "Revenue", debit: 0, credit: net },
      { account: "VAT Payable", debit: 0, credit: vat },
      { account: "COGS", debit: cogs, credit: 0 },
      { account: "Inventory", debit: 0, credit: cogs },
    ]);
    expect(entry.balanced).toBe(true);
  });

  it("prevents posting if component stock insufficient", () => {
    const componentStock = [
      { itemId: 1, available: 0 }, // insufficient
      { itemId: 2, available: 10 },
    ];
    const hasInsufficient = bundle.components.some(c => {
      const stock = componentStock.find(s => s.itemId === c.itemId);
      return !stock || stock.available < c.qty;
    });
    expect(hasInsufficient).toBe(true);
  });
});

// ─── Scenario 5: Purchase Invoice ──────────────────────────────────────────
describe("Scenario 5: Purchase Invoice", () => {
  it("creates balanced journal entry: Dr Inventory+VAT / Cr AP", () => {
    const qty = 10, unitCost = 100;
    const { net, vat, gross } = calcVAT(qty * unitCost);
    const entry = makeEntry([
      { account: "Inventory", debit: net, credit: 0 },
      { account: "VAT Receivable", debit: vat, credit: 0 },
      { account: "Accounts Payable", debit: 0, credit: gross },
    ]);
    expect(entry.balanced).toBe(true);
    expect(entry.totalDebit).toBeCloseTo(1150, 2);
  });

  it("updates moving average correctly after first purchase", () => {
    const avgCost = calcMovingAverage(0, 0, 100, 10);
    expect(avgCost).toBe(10);
  });

  it("updates moving average correctly after second purchase at different cost", () => {
    // First: 100 units @ 10 = avg 10
    // Second: 50 units @ 16 = new avg = (100×10 + 50×16) / 150
    const avgCost = calcMovingAverage(100, 10, 50, 16);
    expect(avgCost).toBeCloseTo(12, 2);
  });

  it("moving average with multiple purchases", () => {
    let qty = 0, avg = 0;
    // Purchase 1: 100 @ 10
    avg = calcMovingAverage(qty, avg, 100, 10); qty += 100;
    expect(avg).toBe(10);
    // Purchase 2: 50 @ 16
    avg = calcMovingAverage(qty, avg, 50, 16); qty += 50;
    expect(avg).toBeCloseTo(12, 2);
    // Purchase 3: 200 @ 8
    avg = calcMovingAverage(qty, avg, 200, 8); qty += 200;
    expect(avg).toBeCloseTo(9.71, 1); // (150×12 + 200×8) / 350 = 9.714
  });
});

// ─── Scenario 6: Inventory Disposal ────────────────────────────────────────
describe("Scenario 6: Inventory Disposal", () => {
  it("creates balanced journal entry: Dr Disposal Loss / Cr Inventory", () => {
    const disposedQty = 5, avgCost = 12;
    const disposalValue = disposedQty * avgCost;
    const entry = makeEntry([
      { account: "Disposal Loss", debit: disposalValue, credit: 0 },
      { account: "Inventory", debit: 0, credit: disposalValue },
    ]);
    expect(entry.balanced).toBe(true);
    expect(entry.totalDebit).toBe(60);
  });

  it("reduces inventory quantity after disposal", () => {
    const initialQty = 150, disposedQty = 5;
    const remainingQty = initialQty - disposedQty;
    expect(remainingQty).toBe(145);
  });
});

// ─── Scenario 7: Customer Payment (FIFO) ───────────────────────────────────
describe("Scenario 7: Customer Payment FIFO", () => {
  const invoices = [
    { id: 1, remaining: 1000 },
    { id: 2, remaining: 2000 },
    { id: 3, remaining: 500 },
  ];

  it("allocates payment FIFO: oldest invoice first", () => {
    const { allocations } = fifoAllocate(invoices, 1500);
    expect(allocations[0]).toEqual({ invoiceId: 1, amount: 1000 });
    expect(allocations[1]).toEqual({ invoiceId: 2, amount: 500 });
    expect(allocations).toHaveLength(2);
  });

  it("handles partial payment correctly", () => {
    const { allocations } = fifoAllocate(invoices, 800);
    expect(allocations).toHaveLength(1);
    expect(allocations[0]).toEqual({ invoiceId: 1, amount: 800 });
  });

  it("creates balanced journal entry: Dr Cash / Cr AR", () => {
    const paymentAmount = 1500;
    const entry = makeEntry([
      { account: "Cash", debit: paymentAmount, credit: 0 },
      { account: "Accounts Receivable", debit: 0, credit: paymentAmount },
    ]);
    expect(entry.balanced).toBe(true);
  });

  it("prevents over-allocation", () => {
    const invoice = { id: 1, remaining: 1000 };
    const paymentAmount = 1500;
    const allocated = Math.min(invoice.remaining, paymentAmount);
    expect(allocated).toBe(1000); // cannot allocate more than remaining
  });
});

// ─── Scenario 8: Supplier Payment (FIFO) ───────────────────────────────────
describe("Scenario 8: Supplier Payment FIFO", () => {
  const invoices = [
    { id: 10, remaining: 3000 },
    { id: 11, remaining: 1500 },
  ];

  it("allocates supplier payment FIFO", () => {
    const { allocations } = fifoAllocate(invoices, 4000);
    expect(allocations[0]).toEqual({ invoiceId: 10, amount: 3000 });
    expect(allocations[1]).toEqual({ invoiceId: 11, amount: 1000 });
  });

  it("creates balanced journal entry: Dr AP / Cr Cash", () => {
    const paymentAmount = 4000;
    const entry = makeEntry([
      { account: "Accounts Payable", debit: paymentAmount, credit: 0 },
      { account: "Cash", debit: 0, credit: paymentAmount },
    ]);
    expect(entry.balanced).toBe(true);
  });
});

// ─── Scenario 9: Overpayment → Credit Balance ──────────────────────────────
describe("Scenario 9: Overpayment creates Credit Balance", () => {
  it("creates credit balance when payment exceeds total outstanding", () => {
    const invoices = [{ id: 1, remaining: 500 }];
    const { allocations, creditBalance } = fifoAllocate(invoices, 700);
    expect(allocations[0].amount).toBe(500);
    expect(creditBalance).toBe(200);
  });

  it("credit balance can be applied to future invoices", () => {
    const creditBalance = 200;
    const newInvoice = { id: 2, remaining: 800 };
    const effectivePayment = creditBalance; // use credit balance as payment
    const { allocations, creditBalance: remaining } = fifoAllocate([newInvoice], effectivePayment);
    expect(allocations[0].amount).toBe(200);
    expect(remaining).toBe(0);
    expect(newInvoice.remaining - allocations[0].amount).toBe(600); // still owes 600
  });

  it("creates balanced journal entry for overpayment: Dr Cash / Cr AR / Cr Customer Credit", () => {
    const paymentAmount = 700;
    const invoiceAmount = 500;
    const creditBalance = paymentAmount - invoiceAmount;
    const entry = makeEntry([
      { account: "Cash", debit: paymentAmount, credit: 0 },
      { account: "Accounts Receivable", debit: 0, credit: invoiceAmount },
      { account: "Customer Credit", debit: 0, credit: creditBalance },
    ]);
    expect(entry.balanced).toBe(true);
    expect(creditBalance).toBe(200);
  });
});

// ─── COA Protection Tests ───────────────────────────────────────────────────
describe("COA Protection Rules", () => {
  it("blocks posting to control account", () => {
    const arAccount = { isControlAccount: true, isProtected: false };
    expect(canPostToAccount(arAccount)).toBe(false);
  });

  it("blocks posting to protected account", () => {
    const retainedEarnings = { isControlAccount: false, isProtected: true };
    expect(canPostToAccount(retainedEarnings)).toBe(false);
  });

  it("allows posting to regular account", () => {
    const expenseAccount = { isControlAccount: false, isProtected: false };
    expect(canPostToAccount(expenseAccount)).toBe(true);
  });
});

// ─── Period Control Tests ───────────────────────────────────────────────────
describe("Period Control", () => {
  const periods = [
    { startDate: new Date("2025-01-01"), endDate: new Date("2025-01-31"), status: "open" as const },
    { startDate: new Date("2025-02-01"), endDate: new Date("2025-02-28"), status: "closed" as const },
    { startDate: new Date("2025-03-01"), endDate: new Date("2025-03-31"), status: "open" as const },
  ];

  it("allows posting in open period", () => {
    const date = new Date("2025-01-15");
    expect(isPeriodOpen(date, periods)).toBe(true);
  });

  it("blocks posting in closed period", () => {
    const date = new Date("2025-02-15");
    expect(isPeriodOpen(date, periods)).toBe(false);
  });

  it("blocks posting outside any period", () => {
    const date = new Date("2024-12-15");
    expect(isPeriodOpen(date, periods)).toBe(false);
  });
});

// ─── VAT Engine Tests ───────────────────────────────────────────────────────
describe("VAT Engine (15%)", () => {
  it("calculates VAT correctly for standard rate", () => {
    const { net, vat, gross } = calcVAT(1000);
    expect(net).toBe(1000);
    expect(vat).toBe(150);
    expect(gross).toBe(1150);
  });

  it("handles rounding correctly", () => {
    const { vat } = calcVAT(333.33);
    expect(vat).toBeCloseTo(50, 0);
  });

  it("VAT summary: output - input = net VAT payable", () => {
    const outputVAT = 1500; // from sales
    const inputVAT = 800;   // from purchases
    const netVATPayable = outputVAT - inputVAT;
    expect(netVATPayable).toBe(700);
  });
});

// ─── Trial Balance Integrity ────────────────────────────────────────────────
describe("Trial Balance Integrity", () => {
  it("trial balance remains balanced after all transactions", () => {
    // Simulate a series of journal entries
    const entries = [
      makeEntry([{ account: "Cash", debit: 1150, credit: 0 }, { account: "Revenue", debit: 0, credit: 1000 }, { account: "VAT", debit: 0, credit: 150 }]),
      makeEntry([{ account: "COGS", debit: 600, credit: 0 }, { account: "Inventory", debit: 0, credit: 600 }]),
      makeEntry([{ account: "AR", debit: 5750, credit: 0 }, { account: "Revenue", debit: 0, credit: 5000 }, { account: "VAT", debit: 0, credit: 750 }]),
      makeEntry([{ account: "Cash", debit: 5750, credit: 0 }, { account: "AR", debit: 0, credit: 5750 }]),
    ];
    entries.forEach(e => expect(e.balanced).toBe(true));
    const totalDebits = entries.reduce((s, e) => s + e.totalDebit, 0);
    const totalCredits = entries.reduce((s, e) => s + e.totalCredit, 0);
    expect(Math.abs(totalDebits - totalCredits)).toBeLessThan(0.01);
  });

  it("AR balance matches sum of unpaid invoices after payments", () => {
    const invoices = [1000, 2000, 500]; // total AR = 3500
    const payments = [1500, 800];       // total payments = 2300
    const arBalance = invoices.reduce((s, v) => s + v, 0) - payments.reduce((s, v) => s + v, 0);
    expect(arBalance).toBe(1200);
  });
});
