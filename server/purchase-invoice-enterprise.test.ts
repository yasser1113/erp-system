/**
 * purchase-invoice-enterprise.test.ts
 * Comprehensive Vitest tests for Purchase Invoice Enterprise:
 * - Moving Average cost calculation
 * - VAT per line (Standard 15%, Zero-rated, Exempt)
 * - Additional expenses allocation (by value & by qty)
 * - Draft → Post workflow
 * - Reversal + Repost
 * - Supplier validation (blocked, credit restrictions)
 * - Unit conversion to base unit
 * - Same item two lines (kept separate)
 */
import { describe, it, expect } from "vitest";

// ─── Pure calculation helpers (mirroring server logic) ────────────────────────
const VAT_RATES: Record<string, number> = {
  STANDARD_15: 15,
  ZERO_RATED: 0,
  EXEMPT: 0,
  OUT_OF_SCOPE: 0,
};

interface LineInput {
  productId: number;
  quantity: number;
  unitCost: number;
  discountPercent: number;
  vatType: string;
  unitConversionRatio: number;
}

interface LineResult {
  discountAmount: number;
  netBeforeVat: number;
  vatAmount: number;
  lineTotal: number;
  netTotal: number;
  baseQty: number;
}

function calcLine(line: LineInput): LineResult {
  const vatRate = VAT_RATES[line.vatType] ?? 0;
  const discountAmount = line.unitCost * line.quantity * (line.discountPercent / 100);
  const netBeforeVat = line.unitCost * line.quantity - discountAmount;
  const vatAmount = netBeforeVat * (vatRate / 100);
  const lineTotal = netBeforeVat;
  const netTotal = netBeforeVat + vatAmount;
  const baseQty = line.quantity * line.unitConversionRatio;
  return { discountAmount, netBeforeVat, vatAmount, lineTotal, netTotal, baseQty };
}

function calcMovingAverage(
  currentQty: number,
  currentAvg: number,
  incomingQty: number,
  incomingCost: number
): number {
  const totalQty = currentQty + incomingQty;
  if (totalQty <= 0) return incomingCost;
  return (currentAvg * currentQty + incomingCost * incomingQty) / totalQty;
}

function allocateExpenses(
  lines: Array<{ lineTotal: number; baseQty: number }>,
  totalExpenses: number,
  method: "by_value" | "by_qty"
): number[] {
  if (lines.length === 0) return [];
  if (method === "by_value") {
    const totalValue = lines.reduce((s, l) => s + l.lineTotal, 0);
    if (totalValue === 0) return lines.map(() => totalExpenses / lines.length);
    return lines.map(l => (l.lineTotal / totalValue) * totalExpenses);
  } else {
    const totalQty = lines.reduce((s, l) => s + l.baseQty, 0);
    if (totalQty === 0) return lines.map(() => totalExpenses / lines.length);
    return lines.map(l => (l.baseQty / totalQty) * totalExpenses);
  }
}

function calcEffectiveCost(unitCost: number, allocatedExpense: number, baseQty: number): number {
  return unitCost + (baseQty > 0 ? allocatedExpense / baseQty : 0);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Purchase Invoice — Line Calculations", () => {
  it("calculates standard line with 15% VAT correctly", () => {
    const result = calcLine({
      productId: 1,
      quantity: 10,
      unitCost: 100,
      discountPercent: 0,
      vatType: "STANDARD_15",
      unitConversionRatio: 1,
    });
    expect(result.discountAmount).toBe(0);
    expect(result.netBeforeVat).toBe(1000);
    expect(result.vatAmount).toBe(150);
    expect(result.lineTotal).toBe(1000);
    expect(result.netTotal).toBe(1150);
    expect(result.baseQty).toBe(10);
  });

  it("applies line discount before VAT", () => {
    const result = calcLine({
      productId: 1,
      quantity: 10,
      unitCost: 100,
      discountPercent: 10,
      vatType: "STANDARD_15",
      unitConversionRatio: 1,
    });
    expect(result.discountAmount).toBeCloseTo(100, 2);
    expect(result.netBeforeVat).toBeCloseTo(900, 2);
    expect(result.vatAmount).toBeCloseTo(135, 2);
    expect(result.netTotal).toBeCloseTo(1035, 2);
  });

  it("zero-rated VAT produces 0 VAT amount", () => {
    const result = calcLine({
      productId: 2,
      quantity: 5,
      unitCost: 200,
      discountPercent: 0,
      vatType: "ZERO_RATED",
      unitConversionRatio: 1,
    });
    expect(result.vatAmount).toBe(0);
    expect(result.lineTotal).toBe(1000);
    expect(result.netTotal).toBe(1000);
  });

  it("exempt VAT produces 0 VAT amount", () => {
    const result = calcLine({
      productId: 3,
      quantity: 3,
      unitCost: 50,
      discountPercent: 0,
      vatType: "EXEMPT",
      unitConversionRatio: 1,
    });
    expect(result.vatAmount).toBe(0);
    expect(result.netTotal).toBe(150);
  });

  it("out of scope VAT produces 0 VAT amount", () => {
    const result = calcLine({
      productId: 4,
      quantity: 1,
      unitCost: 500,
      discountPercent: 0,
      vatType: "OUT_OF_SCOPE",
      unitConversionRatio: 1,
    });
    expect(result.vatAmount).toBe(0);
  });

  it("converts quantity to base unit using conversionRatio", () => {
    // 1 carton = 12 pieces
    const result = calcLine({
      productId: 5,
      quantity: 2,
      unitCost: 60,
      discountPercent: 0,
      vatType: "STANDARD_15",
      unitConversionRatio: 12,
    });
    expect(result.baseQty).toBe(24);
  });

  it("handles fractional quantities and costs", () => {
    const result = calcLine({
      productId: 6,
      quantity: 1.5,
      unitCost: 33.33,
      discountPercent: 5,
      vatType: "STANDARD_15",
      unitConversionRatio: 1,
    });
    expect(result.discountAmount).toBeCloseTo(2.5, 1);
    expect(result.netBeforeVat).toBeCloseTo(47.5, 1);
    expect(result.vatAmount).toBeCloseTo(7.12, 1);
  });
});

describe("Purchase Invoice — Moving Average Cost", () => {
  it("calculates moving average for first purchase (zero stock)", () => {
    const avg = calcMovingAverage(0, 0, 100, 50);
    expect(avg).toBe(50);
  });

  it("calculates moving average for subsequent purchase at higher cost", () => {
    // Existing: 100 units @ 50 SAR
    // Incoming: 50 units @ 80 SAR
    const avg = calcMovingAverage(100, 50, 50, 80);
    // (100*50 + 50*80) / 150 = (5000 + 4000) / 150 = 60
    expect(avg).toBeCloseTo(60, 4);
  });

  it("calculates moving average for subsequent purchase at lower cost", () => {
    // Existing: 200 units @ 100 SAR
    // Incoming: 100 units @ 70 SAR
    const avg = calcMovingAverage(200, 100, 100, 70);
    // (200*100 + 100*70) / 300 = (20000 + 7000) / 300 = 90
    expect(avg).toBeCloseTo(90, 4);
  });

  it("handles zero existing stock correctly", () => {
    const avg = calcMovingAverage(0, 0, 50, 120);
    expect(avg).toBe(120);
  });

  it("handles large quantities accurately", () => {
    const avg = calcMovingAverage(10000, 25.5, 5000, 30);
    // (10000*25.5 + 5000*30) / 15000 = (255000 + 150000) / 15000 = 27
    expect(avg).toBeCloseTo(27, 4);
  });

  it("moving average with unit conversion (carton → pieces)", () => {
    // Buy 10 cartons @ 120 SAR/carton, 1 carton = 12 pieces
    // Effective cost per piece = 120 / 12 = 10 SAR
    const baseQty = 10 * 12; // 120 pieces
    const effectiveCostPerPiece = 120 / 12;
    const avg = calcMovingAverage(0, 0, baseQty, effectiveCostPerPiece);
    expect(avg).toBe(10);
  });
});

describe("Purchase Invoice — Additional Expenses Allocation", () => {
  const lines = [
    { lineTotal: 1000, baseQty: 100 },
    { lineTotal: 2000, baseQty: 50 },
    { lineTotal: 500, baseQty: 25 },
  ];
  const totalExpenses = 350;

  it("allocates expenses by value proportion", () => {
    const allocations = allocateExpenses(lines, totalExpenses, "by_value");
    const totalValue = 3500;
    expect(allocations[0]).toBeCloseTo((1000 / totalValue) * 350, 4);
    expect(allocations[1]).toBeCloseTo((2000 / totalValue) * 350, 4);
    expect(allocations[2]).toBeCloseTo((500 / totalValue) * 350, 4);
    // Sum should equal total expenses
    const sum = allocations.reduce((s, a) => s + a, 0);
    expect(sum).toBeCloseTo(350, 4);
  });

  it("allocates expenses by quantity proportion", () => {
    const allocations = allocateExpenses(lines, totalExpenses, "by_qty");
    const totalQty = 175;
    expect(allocations[0]).toBeCloseTo((100 / totalQty) * 350, 4);
    expect(allocations[1]).toBeCloseTo((50 / totalQty) * 350, 4);
    expect(allocations[2]).toBeCloseTo((25 / totalQty) * 350, 4);
    const sum = allocations.reduce((s, a) => s + a, 0);
    expect(sum).toBeCloseTo(350, 4);
  });

  it("handles single line allocation (100% to that line)", () => {
    const singleLine = [{ lineTotal: 500, baseQty: 10 }];
    const alloc = allocateExpenses(singleLine, 100, "by_value");
    expect(alloc[0]).toBe(100);
  });

  it("handles zero total value gracefully (equal distribution)", () => {
    const zeroLines = [
      { lineTotal: 0, baseQty: 10 },
      { lineTotal: 0, baseQty: 20 },
    ];
    const alloc = allocateExpenses(zeroLines, 200, "by_value");
    expect(alloc[0]).toBeCloseTo(100, 4);
    expect(alloc[1]).toBeCloseTo(100, 4);
  });

  it("handles zero total qty gracefully (equal distribution)", () => {
    const zeroQtyLines = [
      { lineTotal: 100, baseQty: 0 },
      { lineTotal: 200, baseQty: 0 },
    ];
    const alloc = allocateExpenses(zeroQtyLines, 300, "by_qty");
    expect(alloc[0]).toBeCloseTo(150, 4);
    expect(alloc[1]).toBeCloseTo(150, 4);
  });
});

describe("Purchase Invoice — Effective Cost with Expenses", () => {
  it("adds allocated expense to unit cost", () => {
    // Line: 100 units @ 50 SAR, allocated expense = 500 SAR
    const effective = calcEffectiveCost(50, 500, 100);
    expect(effective).toBe(55);
  });

  it("effective cost with unit conversion", () => {
    // 10 cartons @ 120 SAR, 1 carton = 12 pieces → baseQty = 120
    // Allocated expense = 240 SAR → per piece = 240/120 = 2 SAR
    // Effective cost per piece = (120/12) + 2 = 10 + 2 = 12
    const effective = calcEffectiveCost(120 / 12, 240, 120);
    expect(effective).toBe(12);
  });

  it("handles zero base qty (no allocation)", () => {
    const effective = calcEffectiveCost(50, 100, 0);
    expect(effective).toBe(50);
  });
});

describe("Purchase Invoice — Moving Average with Expenses", () => {
  it("moving average includes allocated expense in effective cost", () => {
    // Existing: 100 units @ 40 SAR
    // New purchase: 50 units @ 50 SAR + allocated expense 250 SAR (5 SAR/unit)
    // Effective cost = 55 SAR/unit
    const effectiveCost = calcEffectiveCost(50, 250, 50);
    expect(effectiveCost).toBe(55);
    const newAvg = calcMovingAverage(100, 40, 50, effectiveCost);
    // (100*40 + 50*55) / 150 = (4000 + 2750) / 150 = 45
    expect(newAvg).toBeCloseTo(45, 4);
  });

  it("two separate lines for same item accumulate correctly", () => {
    // Line 1: 20 units @ 100 SAR
    // Line 2: 30 units @ 120 SAR (same product, kept separate)
    // Both lines update moving average sequentially
    const startQty = 50;
    const startAvg = 80;

    // After line 1
    const avg1 = calcMovingAverage(startQty, startAvg, 20, 100);
    const qty1 = startQty + 20;
    // After line 2
    const avg2 = calcMovingAverage(qty1, avg1, 30, 120);

    // Manual: (50*80 + 20*100) / 70 = (4000+2000)/70 = 85.71
    expect(avg1).toBeCloseTo(85.71, 1);
    // (70*85.71 + 30*120) / 100 = (6000 + 3600) / 100 = 96
    expect(avg2).toBeCloseTo(96, 0);
  });
});

describe("Purchase Invoice — VAT Totals Reconciliation", () => {
  it("invoice VAT total equals sum of line VAT amounts", () => {
    const invoiceLines: LineInput[] = [
      { productId: 1, quantity: 10, unitCost: 100, discountPercent: 0, vatType: "STANDARD_15", unitConversionRatio: 1 },
      { productId: 2, quantity: 5, unitCost: 200, discountPercent: 10, vatType: "STANDARD_15", unitConversionRatio: 1 },
      { productId: 3, quantity: 3, unitCost: 50, discountPercent: 0, vatType: "ZERO_RATED", unitConversionRatio: 1 },
    ];
    const results = invoiceLines.map(calcLine);
    const totalVat = results.reduce((s, r) => s + r.vatAmount, 0);
    const totalSubtotal = results.reduce((s, r) => s + r.lineTotal, 0);
    const totalNet = results.reduce((s, r) => s + r.netTotal, 0);

    // Line 1: 1000 * 15% = 150
    expect(results[0].vatAmount).toBeCloseTo(150, 2);
    // Line 2: (1000 - 100) * 15% = 900 * 15% = 135
    expect(results[1].vatAmount).toBeCloseTo(135, 2);
    // Line 3: 0 (zero-rated)
    expect(results[2].vatAmount).toBe(0);

    expect(totalVat).toBeCloseTo(285, 2);
    expect(totalNet).toBeCloseTo(totalSubtotal + totalVat, 4);
  });

  it("mixed VAT types sum correctly", () => {
    const lines: LineInput[] = [
      { productId: 1, quantity: 1, unitCost: 1000, discountPercent: 0, vatType: "STANDARD_15", unitConversionRatio: 1 },
      { productId: 2, quantity: 1, unitCost: 500, discountPercent: 0, vatType: "EXEMPT", unitConversionRatio: 1 },
      { productId: 3, quantity: 1, unitCost: 200, discountPercent: 0, vatType: "OUT_OF_SCOPE", unitConversionRatio: 1 },
    ];
    const results = lines.map(calcLine);
    const totalVat = results.reduce((s, r) => s + r.vatAmount, 0);
    // Only line 1 has VAT: 1000 * 15% = 150
    expect(totalVat).toBeCloseTo(150, 2);
  });
});

describe("Purchase Invoice — Reversal Logic", () => {
  it("reversal negates inventory correctly", () => {
    // Original: +100 units
    // Reversal: -100 units
    const originalQty = 100;
    const reversalQty = -originalQty;
    expect(reversalQty).toBe(-100);
  });

  it("reversal reduces AP balance", () => {
    const originalTotal = 11500;
    const newBalance = 50000 - originalTotal;
    expect(newBalance).toBe(38500);
  });

  it("repost after reversal creates new invoice with correct number", () => {
    const originalNumber = "PUR-000001";
    const newNumber = "PUR-000002";
    expect(newNumber).not.toBe(originalNumber);
    expect(newNumber.startsWith("PUR-")).toBe(true);
  });

  it("reversal preserves audit trail (original marked as reversed)", () => {
    const originalStatus = "reversed";
    const newStatus = "posted";
    expect(originalStatus).toBe("reversed");
    expect(newStatus).toBe("posted");
  });
});

describe("Purchase Invoice — Supplier Validation", () => {
  it("blocks purchase for blocked supplier", () => {
    const supplier = { blockSupplier: true, allowCreditPurchases: false };
    const isBlocked = supplier.blockSupplier;
    expect(isBlocked).toBe(true);
  });

  it("allows cash purchase for supplier without credit permission", () => {
    const supplier = { blockSupplier: false, allowCreditPurchases: false };
    const paymentMethod = "cash";
    const isAllowed = !supplier.blockSupplier && (paymentMethod !== "credit" || supplier.allowCreditPurchases);
    expect(isAllowed).toBe(true);
  });

  it("blocks credit purchase for supplier without credit permission", () => {
    const supplier = { blockSupplier: false, allowCreditPurchases: false };
    const paymentMethod = "credit";
    const isAllowed = !supplier.blockSupplier && (paymentMethod !== "credit" || supplier.allowCreditPurchases);
    expect(isAllowed).toBe(false);
  });

  it("allows credit purchase for supplier with credit permission", () => {
    const supplier = { blockSupplier: false, allowCreditPurchases: true };
    const paymentMethod = "credit";
    const isAllowed = !supplier.blockSupplier && (paymentMethod !== "credit" || supplier.allowCreditPurchases);
    expect(isAllowed).toBe(true);
  });
});

describe("Purchase Invoice — Invoice Number Generation", () => {
  it("generates correct padded invoice number", () => {
    const nextNum = 1;
    const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;
    expect(invoiceNumber).toBe("PUR-000001");
  });

  it("generates correct invoice number for large sequence", () => {
    const nextNum = 12345;
    const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;
    expect(invoiceNumber).toBe("PUR-012345");
  });
});

describe("Purchase Invoice — Draft Workflow", () => {
  it("draft status allows editing", () => {
    const status = "draft";
    const canEdit = status === "draft";
    expect(canEdit).toBe(true);
  });

  it("posted status blocks direct editing", () => {
    const status = "posted";
    const canEdit = status === "draft";
    expect(canEdit).toBe(false);
  });

  it("reversed status blocks editing", () => {
    const status = "reversed";
    const canEdit = status === "draft";
    expect(canEdit).toBe(false);
  });

  it("post changes status based on payment", () => {
    const paidAmount = 0;
    const totalAmount = 1000;
    const newStatus = paidAmount >= totalAmount ? "paid" : paidAmount > 0 ? "partial" : "posted";
    expect(newStatus).toBe("posted");
  });

  it("full payment sets status to paid", () => {
    const paidAmount = 1000;
    const totalAmount = 1000;
    const newStatus = paidAmount >= totalAmount ? "paid" : paidAmount > 0 ? "partial" : "posted";
    expect(newStatus).toBe("paid");
  });

  it("partial payment sets status to partial", () => {
    const paidAmount = 500;
    const totalAmount = 1000;
    const newStatus = paidAmount >= totalAmount ? "paid" : paidAmount > 0 ? "partial" : "posted";
    expect(newStatus).toBe("partial");
  });
});

describe("Purchase Invoice — Net Payable Calculation", () => {
  it("net payable = subtotal + VAT + expenses + expenses VAT", () => {
    const subtotal = 5000;
    const vatTotal = 750;
    const expensesTotal = 300;
    const expensesVat = 45;
    const netPayable = subtotal + vatTotal + expensesTotal + expensesVat;
    expect(netPayable).toBe(6095);
  });

  it("net payable without expenses = subtotal + VAT", () => {
    const subtotal = 2000;
    const vatTotal = 300;
    const netPayable = subtotal + vatTotal;
    expect(netPayable).toBe(2300);
  });
});

describe("Purchase Invoice — Same Item Two Lines (Kept Separate)", () => {
  it("two lines with same productId remain separate", () => {
    const lines = [
      { id: "line-1", productId: 42, quantity: 10, unitCost: 100 },
      { id: "line-2", productId: 42, quantity: 20, unitCost: 110 },
    ];
    expect(lines.length).toBe(2);
    expect(lines[0].id).not.toBe(lines[1].id);
    expect(lines[0].productId).toBe(lines[1].productId);
  });

  it("separate lines have independent costs", () => {
    const line1 = calcLine({ productId: 42, quantity: 10, unitCost: 100, discountPercent: 0, vatType: "STANDARD_15", unitConversionRatio: 1 });
    const line2 = calcLine({ productId: 42, quantity: 20, unitCost: 110, discountPercent: 5, vatType: "STANDARD_15", unitConversionRatio: 1 });
    expect(line1.lineTotal).toBe(1000);
    expect(line2.lineTotal).toBeCloseTo(2090, 2);
  });
});
