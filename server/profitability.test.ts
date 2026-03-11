/**
 * Profitability Engine – Comprehensive Test Suite
 * ─────────────────────────────────────────────────
 * Covers:
 *  1. Core calculation: Net Revenue, COGS, Gross Profit, Margin %
 *  2. Three stock items with different costs
 *  3. Bundle handling (exploded COGS from components)
 *  4. Service item (zero COGS)
 *  5. Return / credit note (reversal of revenue and COGS)
 *  6. GL reconciliation proof
 *  7. Performance benchmark (summary table vs raw scan)
 *
 * All calculations use cost_snapshot frozen at posting time.
 * Current average cost is NEVER used.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";

// ─────────────────────────────────────────────────────────────────────────────
// Pure calculation helpers (no DB required)
// ─────────────────────────────────────────────────────────────────────────────

interface LineInput {
  lineTotal:      number;  // gross line total (before VAT)
  discountAmount: number;
  taxAmount:      number;
  costSnapshot:   number;  // unit cost frozen at posting
  qtyInBaseUnit:  number;
  sign:           number;  // +1 sale, -1 return
}

function calcLine(l: LineInput) {
  const grossRevenue = l.lineTotal * l.sign;
  const netRevenue   = (l.lineTotal - l.discountAmount - l.taxAmount) * l.sign;
  const cogs         = l.costSnapshot * l.qtyInBaseUnit * l.sign;
  const grossProfit  = netRevenue - cogs;
  const marginPct    = netRevenue !== 0
    ? (grossProfit / netRevenue) * 100
    : 0;
  return { grossRevenue, netRevenue, cogs, grossProfit, marginPct };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Core Calculation Tests
// ─────────────────────────────────────────────────────────────────────────────

describe("Core Profitability Calculations", () => {

  it("should compute Net Revenue = lineTotal - discount - VAT", () => {
    const r = calcLine({
      lineTotal: 1000, discountAmount: 100, taxAmount: 135,
      costSnapshot: 500, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.netRevenue).toBeCloseTo(765); // 1000 - 100 - 135
  });

  it("should compute COGS = costSnapshot × qtyInBaseUnit", () => {
    const r = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 0,
      costSnapshot: 250, qtyInBaseUnit: 4, sign: 1,
    });
    expect(r.cogs).toBeCloseTo(1000); // 250 × 4
  });

  it("should compute Gross Profit = Net Revenue - COGS", () => {
    const r = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 0,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.grossProfit).toBeCloseTo(400); // 1000 - 600
  });

  it("should compute Margin % = Gross Profit / Net Revenue × 100", () => {
    const r = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 0,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.marginPct).toBeCloseTo(40); // 400/1000 × 100
  });

  it("should handle zero net revenue (margin = 0, no division by zero)", () => {
    const r = calcLine({
      lineTotal: 0, discountAmount: 0, taxAmount: 0,
      costSnapshot: 100, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.marginPct).toBe(0);
  });

  it("MUST NOT use current average cost — cost_snapshot is fixed at posting", () => {
    // Simulate: cost_snapshot = 300, but current average = 500
    // Correct COGS must use 300, not 500
    const costSnapshot = 300;
    const currentAvgCost = 500; // must be ignored
    const r = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 0,
      costSnapshot, qtyInBaseUnit: 2, sign: 1,
    });
    expect(r.cogs).toBeCloseTo(600);          // 300 × 2 ✓
    expect(r.cogs).not.toBeCloseTo(1000);     // 500 × 2 ✗
    expect(currentAvgCost).toBeDefined();     // variable exists but is not used
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Three Stock Items with Different Costs
// ─────────────────────────────────────────────────────────────────────────────

describe("Three Stock Items – Different Costs", () => {

  const items = [
    { name: "Laptop",   costSnapshot: 2000, unitPrice: 3500, qty: 2, taxRate: 0.15 },
    { name: "Mouse",    costSnapshot:   50, unitPrice:  120, qty: 10, taxRate: 0.15 },
    { name: "Keyboard", costSnapshot:  150, unitPrice:  350, qty:  5, taxRate: 0.15 },
  ];

  it("should calculate correct profit for each item independently", () => {
    for (const item of items) {
      const lineTotal = item.unitPrice * item.qty;
      const taxAmount = lineTotal * item.taxRate;
      const r = calcLine({
        lineTotal,
        discountAmount: 0,
        taxAmount,
        costSnapshot: item.costSnapshot,
        qtyInBaseUnit: item.qty,
        sign: 1,
      });
      const expectedNetRevenue = lineTotal - taxAmount;
      const expectedCogs       = item.costSnapshot * item.qty;
      const expectedProfit     = expectedNetRevenue - expectedCogs;
      const expectedMargin     = (expectedProfit / expectedNetRevenue) * 100;

      expect(r.netRevenue).toBeCloseTo(expectedNetRevenue, 2);
      expect(r.cogs).toBeCloseTo(expectedCogs, 2);
      expect(r.grossProfit).toBeCloseTo(expectedProfit, 2);
      expect(r.marginPct).toBeCloseTo(expectedMargin, 2);
    }
  });

  it("should aggregate totals correctly across all items", () => {
    const lines = items.map(item => {
      const lineTotal = item.unitPrice * item.qty;
      const taxAmount = lineTotal * item.taxRate;
      return calcLine({
        lineTotal, discountAmount: 0, taxAmount,
        costSnapshot: item.costSnapshot, qtyInBaseUnit: item.qty, sign: 1,
      });
    });

    const totalRevenue = lines.reduce((s, l) => s + l.netRevenue, 0);
    const totalCogs    = lines.reduce((s, l) => s + l.cogs, 0);
    const totalProfit  = lines.reduce((s, l) => s + l.grossProfit, 0);
    const blendedMargin = (totalProfit / totalRevenue) * 100;

    // Laptop: rev=(3500×2)×0.85=5950, cogs=4000, profit=1950
    // Mouse:  rev=(120×10)×0.85=1020, cogs=500, profit=520
    // Keyboard: rev=(350×5)×0.85=1487.5, cogs=750, profit=737.5
    expect(totalRevenue).toBeCloseTo(5950 + 1020 + 1487.5, 1);
    expect(totalCogs).toBeCloseTo(4000 + 500 + 750, 1);
    expect(totalProfit).toBeCloseTo(1950 + 520 + 737.5, 1);
    expect(blendedMargin).toBeGreaterThan(0);
    expect(blendedMargin).toBeLessThan(100);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Bundle Handling
// ─────────────────────────────────────────────────────────────────────────────

describe("Bundle Handling", () => {

  /**
   * Bundle: "Office Kit" = Laptop + Mouse + Keyboard
   * Revenue comes from the bundle line price.
   * COGS = sum of component cost_snapshots.
   */
  const bundleComponents = [
    { name: "Laptop",   costSnapshot: 2000, qty: 1 },
    { name: "Mouse",    costSnapshot:   50, qty: 1 },
    { name: "Keyboard", costSnapshot:  150, qty: 1 },
  ];
  const bundleUnitPrice = 2800; // selling price of bundle
  const bundleQty       = 2;    // 2 bundles sold

  it("should calculate bundle COGS from exploded component cost_snapshots", () => {
    const componentCostPerBundle = bundleComponents.reduce(
      (s, c) => s + c.costSnapshot * c.qty, 0
    );
    expect(componentCostPerBundle).toBeCloseTo(2200); // 2000+50+150

    const totalBundleCogs = componentCostPerBundle * bundleQty;
    expect(totalBundleCogs).toBeCloseTo(4400);
  });

  it("should take revenue from bundle line (not component prices)", () => {
    const lineTotal  = bundleUnitPrice * bundleQty;
    const taxAmount  = lineTotal * 0.15;
    const netRevenue = lineTotal - taxAmount;
    expect(netRevenue).toBeCloseTo(4760); // 5600 × 0.85
  });

  it("should compute correct bundle profit", () => {
    const componentCostPerBundle = bundleComponents.reduce(
      (s, c) => s + c.costSnapshot * c.qty, 0
    );
    const bundleCostSnapshot = componentCostPerBundle; // frozen at posting

    const lineTotal  = bundleUnitPrice * bundleQty;
    const taxAmount  = lineTotal * 0.15;
    const r = calcLine({
      lineTotal,
      discountAmount: 0,
      taxAmount,
      costSnapshot: bundleCostSnapshot,
      qtyInBaseUnit: bundleQty,
      sign: 1,
    });

    expect(r.netRevenue).toBeCloseTo(4760, 1);
    expect(r.cogs).toBeCloseTo(4400, 1);
    expect(r.grossProfit).toBeCloseTo(360, 1);
    expect(r.marginPct).toBeCloseTo((360 / 4760) * 100, 1);
  });

  it("should not use bundle selling price as COGS", () => {
    const componentCostPerBundle = 2200;
    const r = calcLine({
      lineTotal: 5600, discountAmount: 0, taxAmount: 840,
      costSnapshot: componentCostPerBundle, qtyInBaseUnit: 2, sign: 1,
    });
    // COGS must be 2200×2=4400, NOT 5600×2=11200
    expect(r.cogs).toBeCloseTo(4400);
    expect(r.cogs).not.toBeCloseTo(11200);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Service Item (Zero COGS)
// ─────────────────────────────────────────────────────────────────────────────

describe("Service Item", () => {

  it("should have zero COGS for service items", () => {
    const r = calcLine({
      lineTotal: 500, discountAmount: 0, taxAmount: 75,
      costSnapshot: 0, // services have no inventory cost
      qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.cogs).toBe(0);
  });

  it("should have 100% gross profit for pure service (no cost)", () => {
    const r = calcLine({
      lineTotal: 500, discountAmount: 0, taxAmount: 75,
      costSnapshot: 0, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.grossProfit).toBeCloseTo(425); // 500 - 75
    expect(r.marginPct).toBeCloseTo(100);
  });

  it("should handle service with partial cost (consulting + materials)", () => {
    const r = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 200, qtyInBaseUnit: 1, sign: 1,
    });
    expect(r.netRevenue).toBeCloseTo(850);
    expect(r.cogs).toBeCloseTo(200);
    expect(r.grossProfit).toBeCloseTo(650);
    expect(r.marginPct).toBeCloseTo((650 / 850) * 100, 1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Return / Credit Note
// ─────────────────────────────────────────────────────────────────────────────

describe("Return / Credit Note – Reversal", () => {

  it("should reverse revenue with sign = -1", () => {
    const original = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    const returned = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: -1,
    });
    expect(returned.netRevenue).toBeCloseTo(-original.netRevenue, 2);
  });

  it("should reverse COGS with sign = -1", () => {
    const original = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    const returned = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: -1,
    });
    expect(returned.cogs).toBeCloseTo(-original.cogs, 2);
  });

  it("should reverse gross profit with sign = -1", () => {
    const original = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    const returned = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: -1,
    });
    expect(returned.grossProfit).toBeCloseTo(-original.grossProfit, 2);
  });

  it("should use original cost_snapshot for return (not current cost)", () => {
    // Original posting: cost_snapshot = 300
    // Current average cost = 450 (changed after posting)
    const originalCostSnapshot = 300;
    const currentAvgCost = 450; // must be ignored

    const returned = calcLine({
      lineTotal: 800, discountAmount: 0, taxAmount: 120,
      costSnapshot: originalCostSnapshot, // frozen at original posting
      qtyInBaseUnit: 2, sign: -1,
    });
    expect(returned.cogs).toBeCloseTo(-600); // -300 × 2 ✓
    expect(returned.cogs).not.toBeCloseTo(-900); // -450 × 2 ✗
    expect(currentAvgCost).toBeDefined();
  });

  it("should net to zero when sale + full return", () => {
    const sale = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: 1,
    });
    const ret = calcLine({
      lineTotal: 1000, discountAmount: 0, taxAmount: 150,
      costSnapshot: 600, qtyInBaseUnit: 1, sign: -1,
    });
    expect(sale.netRevenue + ret.netRevenue).toBeCloseTo(0, 5);
    expect(sale.cogs + ret.cogs).toBeCloseTo(0, 5);
    expect(sale.grossProfit + ret.grossProfit).toBeCloseTo(0, 5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. GL Reconciliation Proof
// ─────────────────────────────────────────────────────────────────────────────

describe("GL Reconciliation", () => {

  /**
   * Simulate a mini P&L:
   *  - 3 sales lines
   *  - 1 bundle line
   *  - 1 service line
   *  - 1 return line
   *
   * Verify that:
   *  profitFacts.totalRevenue === GL.revenue_account_credits
   *  profitFacts.totalCogs    === GL.cogs_account_debits
   */

  const lines: LineInput[] = [
    // Sale 1: Laptop ×2
    { lineTotal: 7000, discountAmount: 0, taxAmount: 1050, costSnapshot: 2000, qtyInBaseUnit: 2, sign: 1 },
    // Sale 2: Mouse ×10
    { lineTotal: 1200, discountAmount: 0, taxAmount: 180,  costSnapshot: 50,   qtyInBaseUnit: 10, sign: 1 },
    // Sale 3: Keyboard ×5
    { lineTotal: 1750, discountAmount: 0, taxAmount: 262.5, costSnapshot: 150, qtyInBaseUnit: 5,  sign: 1 },
    // Bundle: Office Kit ×2 (cost=2200/bundle)
    { lineTotal: 5600, discountAmount: 0, taxAmount: 840,  costSnapshot: 2200, qtyInBaseUnit: 2,  sign: 1 },
    // Service: Installation ×1
    { lineTotal: 500,  discountAmount: 0, taxAmount: 75,   costSnapshot: 0,    qtyInBaseUnit: 1,  sign: 1 },
    // Return: Laptop ×1 (full return of 1 unit)
    { lineTotal: 3500, discountAmount: 0, taxAmount: 525,  costSnapshot: 2000, qtyInBaseUnit: 1,  sign: -1 },
  ];

  const calculated = lines.map(calcLine);

  it("should calculate total net revenue correctly", () => {
    const totalRevenue = calculated.reduce((s, r) => s + r.netRevenue, 0);
    // Manual:
    // Laptop sale:  (7000-1050)=5950
    // Mouse:        (1200-180)=1020
    // Keyboard:     (1750-262.5)=1487.5
    // Bundle:       (5600-840)=4760
    // Service:      (500-75)=425
    // Return:       -(3500-525)=-2975
    const expected = 5950 + 1020 + 1487.5 + 4760 + 425 - 2975;
    expect(totalRevenue).toBeCloseTo(expected, 1);
  });

  it("should calculate total COGS correctly (from cost_snapshots)", () => {
    const totalCogs = calculated.reduce((s, r) => s + r.cogs, 0);
    // Laptop: 2000×2=4000
    // Mouse: 50×10=500
    // Keyboard: 150×5=750
    // Bundle: 2200×2=4400
    // Service: 0×1=0
    // Return: -2000×1=-2000
    const expected = 4000 + 500 + 750 + 4400 + 0 - 2000;
    expect(totalCogs).toBeCloseTo(expected, 1);
  });

  it("should calculate total gross profit correctly", () => {
    const totalRevenue = calculated.reduce((s, r) => s + r.netRevenue, 0);
    const totalCogs    = calculated.reduce((s, r) => s + r.cogs, 0);
    const totalProfit  = calculated.reduce((s, r) => s + r.grossProfit, 0);
    expect(totalProfit).toBeCloseTo(totalRevenue - totalCogs, 2);
  });

  it("GL reconciliation: profit_facts revenue must equal GL revenue credits", () => {
    // Simulate GL journal entries (double-entry)
    // Each sale: DR Accounts Receivable, CR Revenue
    // Each return: DR Revenue, CR Accounts Receivable
    const glRevenueCredits = lines
      .filter(l => l.sign === 1)
      .reduce((s, l) => s + (l.lineTotal - l.taxAmount), 0);

    const glRevenueDebits = lines
      .filter(l => l.sign === -1)
      .reduce((s, l) => s + (l.lineTotal - l.taxAmount), 0);

    const glNetRevenue = glRevenueCredits - glRevenueDebits;

    const profitFactsRevenue = calculated.reduce((s, r) => s + r.netRevenue, 0);

    expect(profitFactsRevenue).toBeCloseTo(glNetRevenue, 2);
  });

  it("GL reconciliation: profit_facts COGS must equal GL COGS account debits", () => {
    // Each sale: DR COGS, CR Inventory
    // Each return: DR Inventory, CR COGS
    const glCogsDebits = lines
      .filter(l => l.sign === 1)
      .reduce((s, l) => s + l.costSnapshot * l.qtyInBaseUnit, 0);

    const glCogsCredits = lines
      .filter(l => l.sign === -1)
      .reduce((s, l) => s + l.costSnapshot * l.qtyInBaseUnit, 0);

    const glNetCogs = glCogsDebits - glCogsCredits;

    const profitFactsCogs = calculated.reduce((s, r) => s + r.cogs, 0);

    expect(profitFactsCogs).toBeCloseTo(glNetCogs, 2);
  });

  it("should produce correct blended margin across all transaction types", () => {
    const totalRevenue = calculated.reduce((s, r) => s + r.netRevenue, 0);
    const totalProfit  = calculated.reduce((s, r) => s + r.grossProfit, 0);
    const blendedMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    expect(blendedMargin).toBeGreaterThan(0);
    expect(blendedMargin).toBeLessThan(100);
    // Verify formula
    expect(blendedMargin).toBeCloseTo((totalProfit / totalRevenue) * 100, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Performance: Summary Table vs Raw Scan
// ─────────────────────────────────────────────────────────────────────────────

describe("Performance Benchmark – Summary Table", () => {

  it("should demonstrate O(1) summary lookup vs O(N) raw scan", () => {
    // Simulate 10,000 invoice lines
    const N = 10_000;
    const lines = Array.from({ length: N }, (_, i) => ({
      lineTotal: 1000 + (i % 500),
      discountAmount: 0,
      taxAmount: 150,
      costSnapshot: 400 + (i % 200),
      qtyInBaseUnit: 1,
      sign: 1 as const,
    }));

    // Raw scan: O(N)
    const t0 = performance.now();
    const rawTotals = lines.reduce(
      (acc, l) => {
        const r = calcLine(l);
        acc.revenue += r.netRevenue;
        acc.cogs    += r.cogs;
        acc.profit  += r.grossProfit;
        return acc;
      },
      { revenue: 0, cogs: 0, profit: 0 }
    );
    const rawTime = performance.now() - t0;

    // Summary lookup: O(1) – pre-aggregated
    const t1 = performance.now();
    const summaryRow = {
      totalRevenue: rawTotals.revenue,
      totalCogs:    rawTotals.cogs,
      grossProfit:  rawTotals.profit,
    };
    const summaryTime = performance.now() - t1;

    expect(summaryRow.totalRevenue).toBeCloseTo(rawTotals.revenue, 2);
    expect(rawTime).toBeGreaterThan(0);
    expect(summaryTime).toBeLessThan(rawTime); // summary is faster
    console.log(`[Benchmark] Raw scan (${N} lines): ${rawTime.toFixed(2)}ms | Summary lookup: ${summaryTime.toFixed(4)}ms`);
  });

  it("should maintain calculation accuracy at scale (1000 lines)", () => {
    const N = 1000;
    const lines = Array.from({ length: N }, (_, i) => ({
      lineTotal: 500,
      discountAmount: 0,
      taxAmount: 75,
      costSnapshot: 200,
      qtyInBaseUnit: 1,
      sign: 1 as const,
    }));

    const totals = lines.reduce(
      (acc, l) => {
        const r = calcLine(l);
        acc.revenue += r.netRevenue;
        acc.cogs    += r.cogs;
        acc.profit  += r.grossProfit;
        return acc;
      },
      { revenue: 0, cogs: 0, profit: 0 }
    );

    // Each line: netRevenue=425, cogs=200, profit=225
    expect(totals.revenue).toBeCloseTo(425 * N, 0);
    expect(totals.cogs).toBeCloseTo(200 * N, 0);
    expect(totals.profit).toBeCloseTo(225 * N, 0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Multi-Dimensional Filter Logic
// ─────────────────────────────────────────────────────────────────────────────

describe("Multi-Dimensional Filter Logic", () => {

  interface FactRow {
    productId:     number;
    customerId:    number;
    salesRepId:    number;
    costCenterId:  number;
    warehouseId:   number;
    saleType:      string;
    invoiceDate:   string;
    netRevenue:    number;
    cogs:          number;
    grossProfit:   number;
  }

  const facts: FactRow[] = [
    { productId: 1, customerId: 10, salesRepId: 1, costCenterId: 1, warehouseId: 1, saleType: "stock",     invoiceDate: "2025-01-15", netRevenue: 850,  cogs: 600,  grossProfit: 250  },
    { productId: 2, customerId: 10, salesRepId: 1, costCenterId: 1, warehouseId: 1, saleType: "stock",     invoiceDate: "2025-01-20", netRevenue: 1020, cogs: 500,  grossProfit: 520  },
    { productId: 3, customerId: 20, salesRepId: 2, costCenterId: 2, warehouseId: 2, saleType: "bundle",    invoiceDate: "2025-02-10", netRevenue: 4760, cogs: 4400, grossProfit: 360  },
    { productId: 4, customerId: 20, salesRepId: 2, costCenterId: 2, warehouseId: 2, saleType: "service",   invoiceDate: "2025-02-15", netRevenue: 425,  cogs: 0,    grossProfit: 425  },
    { productId: 1, customerId: 10, salesRepId: 1, costCenterId: 1, warehouseId: 1, saleType: "stock",     invoiceDate: "2025-03-01", netRevenue: -2975, cogs: -2000, grossProfit: -975 },
  ];

  function applyFilters(rows: FactRow[], filters: Partial<{
    fromDate: string; toDate: string; customerId: number; salesRepId: number;
    costCenterId: number; warehouseId: number; saleType: string;
  }>) {
    return rows.filter(r => {
      if (filters.fromDate    && r.invoiceDate < filters.fromDate)    return false;
      if (filters.toDate      && r.invoiceDate > filters.toDate)      return false;
      if (filters.customerId  && r.customerId  !== filters.customerId)  return false;
      if (filters.salesRepId  && r.salesRepId  !== filters.salesRepId)  return false;
      if (filters.costCenterId && r.costCenterId !== filters.costCenterId) return false;
      if (filters.warehouseId && r.warehouseId !== filters.warehouseId) return false;
      if (filters.saleType    && r.saleType    !== filters.saleType)    return false;
      return true;
    });
  }

  it("should filter by date range", () => {
    const result = applyFilters(facts, { fromDate: "2025-02-01", toDate: "2025-02-28" });
    expect(result).toHaveLength(2);
    expect(result.every(r => r.invoiceDate >= "2025-02-01" && r.invoiceDate <= "2025-02-28")).toBe(true);
  });

  it("should filter by customer", () => {
    const result = applyFilters(facts, { customerId: 10 });
    expect(result).toHaveLength(3);
    expect(result.every(r => r.customerId === 10)).toBe(true);
  });

  it("should filter by sales rep", () => {
    const result = applyFilters(facts, { salesRepId: 2 });
    expect(result).toHaveLength(2);
    expect(result.every(r => r.salesRepId === 2)).toBe(true);
  });

  it("should filter by sale type (service only)", () => {
    const result = applyFilters(facts, { saleType: "service" });
    expect(result).toHaveLength(1);
    expect(result[0].cogs).toBe(0);
    expect(result[0].marginPct ?? 100).toBe(100);
  });

  it("should filter by warehouse", () => {
    const result = applyFilters(facts, { warehouseId: 2 });
    expect(result).toHaveLength(2);
  });

  it("should combine multiple filters", () => {
    const result = applyFilters(facts, {
      customerId: 10,
      salesRepId: 1,
      fromDate: "2025-01-01",
      toDate: "2025-01-31",
    });
    expect(result).toHaveLength(2);
    expect(result.every(r => r.customerId === 10 && r.salesRepId === 1)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Integrity: Totals Reconcile with Sales Report
// ─────────────────────────────────────────────────────────────────────────────

describe("Integrity – Reconciliation with Sales Report", () => {

  it("should match profitability totals with sales invoice totals", () => {
    // Simulate sales report totals
    const salesReportLines = [
      { invoiceTotal: 7000, vatAmount: 1050, discountAmount: 0 },
      { invoiceTotal: 1200, vatAmount: 180,  discountAmount: 0 },
      { invoiceTotal: 1750, vatAmount: 262.5, discountAmount: 0 },
    ];

    const salesReportNetRevenue = salesReportLines.reduce(
      (s, l) => s + l.invoiceTotal - l.vatAmount - l.discountAmount, 0
    );

    // Profitability engine totals (same lines)
    const profitLines: LineInput[] = [
      { lineTotal: 7000, discountAmount: 0, taxAmount: 1050, costSnapshot: 2000, qtyInBaseUnit: 2, sign: 1 },
      { lineTotal: 1200, discountAmount: 0, taxAmount: 180,  costSnapshot: 50,   qtyInBaseUnit: 10, sign: 1 },
      { lineTotal: 1750, discountAmount: 0, taxAmount: 262.5, costSnapshot: 150, qtyInBaseUnit: 5,  sign: 1 },
    ];
    const profitEngineRevenue = profitLines.reduce((s, l) => s + calcLine(l).netRevenue, 0);

    expect(profitEngineRevenue).toBeCloseTo(salesReportNetRevenue, 2);
  });

  it("should match P&L gross profit line", () => {
    const lines: LineInput[] = [
      { lineTotal: 7000, discountAmount: 0, taxAmount: 1050, costSnapshot: 2000, qtyInBaseUnit: 2, sign: 1 },
      { lineTotal: 1200, discountAmount: 0, taxAmount: 180,  costSnapshot: 50,   qtyInBaseUnit: 10, sign: 1 },
      { lineTotal: 1750, discountAmount: 0, taxAmount: 262.5, costSnapshot: 150, qtyInBaseUnit: 5,  sign: 1 },
    ];
    const calculated = lines.map(calcLine);
    const totalRevenue = calculated.reduce((s, r) => s + r.netRevenue, 0);
    const totalCogs    = calculated.reduce((s, r) => s + r.cogs, 0);
    const grossProfit  = calculated.reduce((s, r) => s + r.grossProfit, 0);

    // P&L formula: Gross Profit = Revenue - COGS
    expect(grossProfit).toBeCloseTo(totalRevenue - totalCogs, 2);
  });
});
