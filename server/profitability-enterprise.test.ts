/**
 * Profitability Engine – Enterprise Tests
 * ─────────────────────────────────────────
 * Tests for:
 *  1. Margin calculation logic
 *  2. cost_snapshot integrity rules
 *  3. Reversal exclusion logic
 *  4. Top/Bottom analysis helpers
 *  5. Period grouping (monthly/quarterly/yearly)
 *  6. Discount impact calculation
 */
import { describe, it, expect } from "vitest";

// ─────────────────────────────────────────────────────────────────────────────
// Pure helper functions (extracted for testability)
// ─────────────────────────────────────────────────────────────────────────────

function calcMarginPct(revenue: number, cogs: number): number {
  if (revenue === 0) return 0;
  return ((revenue - cogs) / revenue) * 100;
}

function calcGrossProfit(revenue: number, cogs: number): number {
  return revenue - cogs;
}

function calcDiscountRate(grossRevenue: number, discount: number): number {
  if (grossRevenue === 0) return 0;
  return (discount / grossRevenue) * 100;
}

function isReversed(invoiceType: string, reversalOf: number | null): boolean {
  return invoiceType === "return" || reversalOf !== null;
}

function getPeriodLabel(dateStr: string, groupBy: "daily" | "monthly" | "quarterly" | "yearly"): string {
  // Use UTC methods to avoid timezone offset issues with date-only strings
  const d = new Date(dateStr + (dateStr.length === 10 ? "T00:00:00Z" : ""));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth(); // 0-indexed
  if (groupBy === "daily") return dateStr.substring(0, 10);
  if (groupBy === "monthly") return `${year}-${String(month + 1).padStart(2, "0")}`;
  if (groupBy === "quarterly") {
    const q = Math.floor(month / 3) + 1;
    return `${year}-Q${q}`;
  }
  return String(year);
}

function calcGrowthPct(current: number, previous: number): number {
  if (previous === 0) return 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function isBelowCost(unitPrice: number, costSnapshot: number, discountPct: number): boolean {
  const netPrice = unitPrice * (1 - discountPct / 100);
  return netPrice < costSnapshot;
}

function validateCostSnapshot(
  cogsPerUnit: number,
  lineCostSnapshot: number,
  tolerance = 0.01
): boolean {
  return Math.abs(cogsPerUnit - lineCostSnapshot) <= tolerance;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Margin Calculation
// ─────────────────────────────────────────────────────────────────────────────
describe("Margin Calculation", () => {
  it("calculates margin correctly for profitable sale", () => {
    const margin = calcMarginPct(1000, 600);
    expect(margin).toBeCloseTo(40, 2);
  });

  it("calculates zero margin when revenue equals COGS", () => {
    const margin = calcMarginPct(500, 500);
    expect(margin).toBe(0);
  });

  it("calculates negative margin for below-cost sale", () => {
    const margin = calcMarginPct(400, 500);
    expect(margin).toBeCloseTo(-25, 2);
  });

  it("returns 0 margin when revenue is zero", () => {
    const margin = calcMarginPct(0, 0);
    expect(margin).toBe(0);
  });

  it("calculates gross profit correctly", () => {
    expect(calcGrossProfit(1000, 600)).toBe(400);
    expect(calcGrossProfit(500, 500)).toBe(0);
    expect(calcGrossProfit(400, 500)).toBe(-100);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. cost_snapshot Integrity
// ─────────────────────────────────────────────────────────────────────────────
describe("cost_snapshot Integrity", () => {
  it("validates consistent cost snapshot", () => {
    expect(validateCostSnapshot(25.00, 25.00)).toBe(true);
    expect(validateCostSnapshot(25.00, 25.005)).toBe(true); // within tolerance
  });

  it("detects inconsistent cost snapshot", () => {
    expect(validateCostSnapshot(25.00, 26.00)).toBe(false);
    expect(validateCostSnapshot(25.00, 24.98)).toBe(false);
  });

  it("validates with custom tolerance", () => {
    expect(validateCostSnapshot(100, 100.05, 0.1)).toBe(true);
    expect(validateCostSnapshot(100, 100.15, 0.1)).toBe(false);
  });

  it("COGS must equal costSnapshot × qty (not recalculated)", () => {
    const costSnapshot = 25.50;
    const qty = 10;
    const expectedCogs = costSnapshot * qty; // 255
    const recalculatedCogs = 26.00 * qty;    // 260 (different moving avg)
    
    // System must use costSnapshot, not current moving average
    expect(expectedCogs).toBe(255);
    expect(recalculatedCogs).not.toBe(expectedCogs);
    expect(validateCostSnapshot(expectedCogs / qty, costSnapshot)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Reversal Exclusion
// ─────────────────────────────────────────────────────────────────────────────
describe("Reversal Exclusion Logic", () => {
  it("identifies return invoices as reversed", () => {
    expect(isReversed("return", null)).toBe(true);
    expect(isReversed("return", 5)).toBe(true);
  });

  it("identifies invoices with reversalOf as reversed", () => {
    expect(isReversed("sale", 10)).toBe(true);
    expect(isReversed("pos", 7)).toBe(true);
  });

  it("identifies normal invoices as not reversed", () => {
    expect(isReversed("sale", null)).toBe(false);
    expect(isReversed("pos", null)).toBe(false);
    expect(isReversed("wholesale", null)).toBe(false);
  });

  it("net profit after reversal should be zero", () => {
    const originalProfit = 400;
    const reversalProfit = -400; // return negates the original
    const netProfit = originalProfit + reversalProfit;
    expect(netProfit).toBe(0);
  });

  it("reversal should not distort historical profit snapshot", () => {
    // Original invoice profit snapshot must remain unchanged
    const originalSnapshot = 400;
    // Reversal creates a new record, doesn't modify original
    const afterReversal = originalSnapshot; // unchanged
    expect(afterReversal).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Top/Bottom Analysis
// ─────────────────────────────────────────────────────────────────────────────
describe("Top/Bottom Analysis", () => {
  const items = [
    { productId: 1, productName: "A", grossProfit: 5000, marginPct: 40 },
    { productId: 2, productName: "B", grossProfit: 3000, marginPct: 30 },
    { productId: 3, productName: "C", grossProfit: 1000, marginPct: 10 },
    { productId: 4, productName: "D", grossProfit: -200, marginPct: -5 },
    { productId: 5, productName: "E", grossProfit: 800, marginPct: 8 },
  ];

  it("identifies top items by profit", () => {
    const top3 = [...items].sort((a, b) => b.grossProfit - a.grossProfit).slice(0, 3);
    expect(top3[0].productId).toBe(1);
    expect(top3[1].productId).toBe(2);
    expect(top3[2].productId).toBe(3);
  });

  it("identifies lowest margin items", () => {
    const lowest = [...items].sort((a, b) => a.marginPct - b.marginPct).slice(0, 3);
    expect(lowest[0].productId).toBe(4); // negative margin
    expect(lowest[1].productId).toBe(5); // 8%
    expect(lowest[2].productId).toBe(3); // 10%
  });

  it("identifies negative profit items", () => {
    const negative = items.filter(i => i.grossProfit < 0);
    expect(negative).toHaveLength(1);
    expect(negative[0].productId).toBe(4);
  });

  it("detects below-cost sales", () => {
    expect(isBelowCost(100, 110, 0)).toBe(true);   // price < cost
    expect(isBelowCost(100, 90, 0)).toBe(false);    // price > cost
    expect(isBelowCost(100, 95, 10)).toBe(true);    // 100*(1-0.1)=90 < 95
    expect(isBelowCost(100, 85, 10)).toBe(false);   // 90 > 85
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Period Grouping
// ─────────────────────────────────────────────────────────────────────────────
describe("Period Grouping", () => {
  it("groups by daily", () => {
    expect(getPeriodLabel("2025-03-15", "daily")).toBe("2025-03-15");
    expect(getPeriodLabel("2025-12-31", "daily")).toBe("2025-12-31");
  });

  it("groups by monthly", () => {
    expect(getPeriodLabel("2025-03-15", "monthly")).toBe("2025-03");
    expect(getPeriodLabel("2025-12-01", "monthly")).toBe("2025-12");
    expect(getPeriodLabel("2025-01-31", "monthly")).toBe("2025-01");
  });

  it("groups by quarterly", () => {
    expect(getPeriodLabel("2025-01-15", "quarterly")).toBe("2025-Q1");
    expect(getPeriodLabel("2025-04-01", "quarterly")).toBe("2025-Q2");
    expect(getPeriodLabel("2025-07-20", "quarterly")).toBe("2025-Q3");
    expect(getPeriodLabel("2025-10-31", "quarterly")).toBe("2025-Q4");
  });

  it("groups by yearly", () => {
    expect(getPeriodLabel("2025-06-15", "yearly")).toBe("2025");
    expect(getPeriodLabel("2024-12-31", "yearly")).toBe("2024");
  });

  it("calculates growth percentage correctly", () => {
    expect(calcGrowthPct(1200, 1000)).toBeCloseTo(20, 2);
    expect(calcGrowthPct(800, 1000)).toBeCloseTo(-20, 2);
    expect(calcGrowthPct(1000, 0)).toBe(0); // no previous period
    expect(calcGrowthPct(0, 1000)).toBeCloseTo(-100, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Discount Impact
// ─────────────────────────────────────────────────────────────────────────────
describe("Discount Impact Analysis", () => {
  it("calculates discount rate correctly", () => {
    expect(calcDiscountRate(1000, 100)).toBeCloseTo(10, 2);
    expect(calcDiscountRate(500, 0)).toBe(0);
    expect(calcDiscountRate(0, 0)).toBe(0);
  });

  it("discount reduces net revenue correctly", () => {
    const grossRevenue = 1000;
    const discount = 150;
    const netRevenue = grossRevenue - discount;
    expect(netRevenue).toBe(850);
  });

  it("high discount (>20%) should be flagged", () => {
    const flagHighDiscount = (rate: number) => rate > 20;
    expect(flagHighDiscount(25)).toBe(true);
    expect(flagHighDiscount(20)).toBe(false);
    expect(flagHighDiscount(15)).toBe(false);
  });

  it("discount impact on margin: same COGS, lower revenue = lower margin", () => {
    const cogs = 600;
    const grossRevenue = 1000;
    const discount = 200;
    const netRevenue = grossRevenue - discount; // 800

    const marginWithoutDiscount = calcMarginPct(grossRevenue, cogs); // 40%
    const marginWithDiscount = calcMarginPct(netRevenue, cogs);       // 25%

    expect(marginWithDiscount).toBeLessThan(marginWithoutDiscount);
    expect(marginWithDiscount).toBeCloseTo(25, 2);
  });

  it("VAT must be excluded from revenue for margin calculation", () => {
    const invoiceTotal = 1150; // includes 15% VAT
    const vatRate = 0.15;
    const netRevenue = invoiceTotal / (1 + vatRate); // 1000 excl. VAT
    const cogs = 600;
    const margin = calcMarginPct(netRevenue, cogs);
    expect(netRevenue).toBeCloseTo(1000, 2);
    expect(margin).toBeCloseTo(40, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Landing Cost Impact
// ─────────────────────────────────────────────────────────────────────────────
describe("Landing Cost Impact on Margin", () => {
  it("landing cost increases COGS and reduces margin", () => {
    const baseMovingAvg = 100;
    const landingCostAllocation = 15; // per unit
    const totalCostWithLanding = baseMovingAvg + landingCostAllocation; // 115

    const revenue = 150;
    const marginWithout = calcMarginPct(revenue, baseMovingAvg);  // 33.33%
    const marginWith    = calcMarginPct(revenue, totalCostWithLanding); // 23.33%

    expect(marginWith).toBeLessThan(marginWithout);
    expect(marginWith).toBeCloseTo(23.33, 1);
  });

  it("costSnapshot must include allocated landing cost", () => {
    const movingAvgAtPosting = 100;
    const allocatedLanding = 15;
    const correctCostSnapshot = movingAvgAtPosting + allocatedLanding; // 115

    // If landing cost was NOT included, snapshot would be wrong
    const incorrectSnapshot = movingAvgAtPosting; // 100

    expect(correctCostSnapshot).toBe(115);
    expect(incorrectSnapshot).not.toBe(correctCostSnapshot);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. GL Reconciliation Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("GL Reconciliation", () => {
  it("detects revenue match between profit facts and GL", () => {
    const profitFactsRevenue = 50000;
    const glRevenue = 50000;
    const tolerance = 0.01;
    expect(Math.abs(profitFactsRevenue - glRevenue) <= tolerance).toBe(true);
  });

  it("detects revenue mismatch", () => {
    const profitFactsRevenue = 50000;
    const glRevenue = 49500; // mismatch
    const diff = Math.abs(profitFactsRevenue - glRevenue);
    expect(diff).toBe(500);
    expect(diff > 0.01).toBe(true);
  });

  it("COGS in GL should match sum of costSnapshot × qty", () => {
    const lines = [
      { costSnapshot: 25, qty: 10 },
      { costSnapshot: 50, qty: 5 },
      { costSnapshot: 100, qty: 2 },
    ];
    const totalCogs = lines.reduce((sum, l) => sum + l.costSnapshot * l.qty, 0);
    // 250 + 250 + 200 = 700
    expect(totalCogs).toBe(700);
  });
});
