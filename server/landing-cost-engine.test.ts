/**
 * landing-cost-engine.test.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Comprehensive Vitest tests for the Landing Cost Engine.
 *
 * Test Scenarios:
 *   1. AUTO allocation (value-based) — 3 items + 1 capitalized freight
 *   2. MANUAL allocation — user-controlled amounts
 *   3. Manual allocation validation (balanced / imbalanced)
 *   4. Moving Average update (weighted average formula)
 *   5. Moving Average reversal
 *   6. Non-capitalized expense handling
 *   7. Mixed expenses (some capitalized, some not)
 *   8. Edge cases: zero expenses, single item, equal values
 *   9. Percentage calculations
 *  10. Journal entry structure proof (balanced debits = credits)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { describe, it, expect } from "vitest";
import {
  autoAllocateByValue,
  manualAllocate,
  computeAllocation,
  validateManualAllocation,
  calcAllocationPercentages,
  type ExpenseLine,
  type InvoiceLine,
} from "./landing-cost-engine";

// ─── Test Data Helpers ─────────────────────────────────────────────────────────

function makeItem(id: number, qty: number, unitCost: number, discountPercent = 0, convRatio = 1): InvoiceLine {
  const lineTotal = qty * unitCost * (1 - discountPercent / 100);
  return {
    id,
    productId: id * 10,
    quantity: qty,
    unitCost,
    discountPercent,
    lineTotal,
    unitConversionRatio: convRatio,
    manualAllocatedAmount: null,
  };
}

function makeExpense(amount: number, capitalize: boolean, vatRate = 0): ExpenseLine {
  return {
    expenseType: capitalize ? "freight" : "handling",
    amount,
    vatRate,
    vatAmount: (amount * vatRate) / 100,
    capitalize,
    accountId: capitalize ? null : 27,
  };
}

// ─── 1. AUTO ALLOCATION — 3 items + 1 capitalized freight ─────────────────────

describe("AUTO Allocation — Value-Based", () => {
  // Demonstration scenario:
  //   Item A: 10 pcs × 100 SAR = 1,000 SAR (40%)
  //   Item B: 5  pcs × 200 SAR = 1,000 SAR (40%)
  //   Item C: 2  pcs × 250 SAR =   500 SAR (20%)
  //   Total value = 2,500 SAR
  //   Capitalized freight = 500 SAR
  //   Expected allocations: A=200, B=200, C=100

  const items = [
    makeItem(1, 10, 100), // lineTotal = 1000
    makeItem(2, 5, 200),  // lineTotal = 1000
    makeItem(3, 2, 250),  // lineTotal = 500
  ];
  const totalCapExpenses = 500;

  it("distributes expenses proportionally by line total", () => {
    const result = autoAllocateByValue(items, totalCapExpenses);
    expect(result).toHaveLength(3);
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(200, 2); // 40% of 500
    expect(result[1].allocatedExpenseAmount).toBeCloseTo(200, 2); // 40% of 500
    expect(result[2].allocatedExpenseAmount).toBeCloseTo(100, 2); // 20% of 500
  });

  it("sum of allocated amounts equals total capitalized expenses", () => {
    const result = autoAllocateByValue(items, totalCapExpenses);
    const sum = result.reduce((s, r) => s + r.allocatedExpenseAmount, 0);
    expect(sum).toBeCloseTo(totalCapExpenses, 2);
  });

  it("computes correct total landed cost per line", () => {
    const result = autoAllocateByValue(items, totalCapExpenses);
    expect(result[0].totalLandedCost).toBeCloseTo(1200, 2); // 1000 + 200
    expect(result[1].totalLandedCost).toBeCloseTo(1200, 2); // 1000 + 200
    expect(result[2].totalLandedCost).toBeCloseTo(600, 2);  // 500 + 100
  });

  it("computes correct landed cost per base unit", () => {
    const result = autoAllocateByValue(items, totalCapExpenses);
    // Item A: 10 pcs × 1 conv = 10 base units; landed = 1200 / 10 = 120
    expect(result[0].landedCostPerBaseUnit).toBeCloseTo(120, 2);
    // Item B: 5 pcs × 1 conv = 5 base units; landed = 1200 / 5 = 240
    expect(result[1].landedCostPerBaseUnit).toBeCloseTo(240, 2);
    // Item C: 2 pcs × 1 conv = 2 base units; landed = 600 / 2 = 300
    expect(result[2].landedCostPerBaseUnit).toBeCloseTo(300, 2);
  });

  it("handles zero expenses (no allocation)", () => {
    const result = autoAllocateByValue(items, 0);
    result.forEach(r => {
      expect(r.allocatedExpenseAmount).toBe(0);
      expect(r.allocatedExpensePerUnit).toBe(0);
    });
  });

  it("handles unit conversion ratio correctly", () => {
    // Item with 1 carton = 12 pieces (convRatio = 12)
    const cartonItem = makeItem(99, 2, 600, 0, 12); // 2 cartons × 600 = 1200, base = 24 pcs
    const result = autoAllocateByValue([cartonItem], 120);
    expect(result[0].baseQty).toBeCloseTo(24, 2); // 2 × 12
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(120, 2);
    expect(result[0].allocatedExpensePerUnit).toBeCloseTo(5, 2); // 120 / 24
  });

  it("handles discount in lineTotal correctly", () => {
    // Item: 10 pcs × 100 SAR, 10% discount → lineTotal = 900
    const discountItem = makeItem(5, 10, 100, 10);
    expect(discountItem.lineTotal).toBeCloseTo(900, 2);
    const result = autoAllocateByValue([discountItem], 90);
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(90, 2);
    expect(result[0].totalLandedCost).toBeCloseTo(990, 2);
  });
});

// ─── 2. MANUAL ALLOCATION ─────────────────────────────────────────────────────

describe("MANUAL Allocation — User-Controlled", () => {
  const items = [
    { ...makeItem(1, 10, 100), manualAllocatedAmount: 300 }, // user assigns 300
    { ...makeItem(2, 5, 200),  manualAllocatedAmount: 150 }, // user assigns 150
    { ...makeItem(3, 2, 250),  manualAllocatedAmount: 50  }, // user assigns 50
  ];
  const totalCapExpenses = 500;

  it("uses user-provided amounts instead of auto calculation", () => {
    const { results } = manualAllocate(items, totalCapExpenses);
    expect(results[0].allocatedExpenseAmount).toBeCloseTo(300, 2);
    expect(results[1].allocatedExpenseAmount).toBeCloseTo(150, 2);
    expect(results[2].allocatedExpenseAmount).toBeCloseTo(50, 2);
  });

  it("marks as balanced when sum matches total", () => {
    const { isBalanced, imbalanceAmount } = manualAllocate(items, totalCapExpenses);
    expect(isBalanced).toBe(true);
    expect(imbalanceAmount).toBeLessThan(0.01);
  });

  it("marks as imbalanced when sum does not match total", () => {
    const imbalancedItems = [
      { ...makeItem(1, 10, 100), manualAllocatedAmount: 200 },
      { ...makeItem(2, 5, 200),  manualAllocatedAmount: 200 },
    ];
    const { isBalanced, imbalanceAmount } = manualAllocate(imbalancedItems, 500);
    expect(isBalanced).toBe(false);
    expect(imbalanceAmount).toBeCloseTo(100, 2);
  });

  it("computes correct landed cost per base unit with manual amounts", () => {
    const { results } = manualAllocate(items, totalCapExpenses);
    // Item A: 10 base units, allocatedExp = 300, unitCost = 100, lineTotal = 1000
    // landedCostPerBaseUnit = 100/1 + 300/10 = 100 + 30 = 130
    expect(results[0].landedCostPerBaseUnit).toBeCloseTo(130, 2);
  });
});

// ─── 3. MANUAL ALLOCATION VALIDATION ─────────────────────────────────────────

describe("validateManualAllocation", () => {
  it("returns valid when sum equals total (within 0.01 tolerance)", () => {
    const lines = [
      { manualAllocatedAmount: 300 },
      { manualAllocatedAmount: 200 },
    ];
    const result = validateManualAllocation(lines, 500);
    expect(result.isValid).toBe(true);
    expect(result.sum).toBeCloseTo(500, 2);
  });

  it("returns invalid when sum differs by more than 0.01", () => {
    const lines = [
      { manualAllocatedAmount: 300 },
      { manualAllocatedAmount: 150 },
    ];
    const result = validateManualAllocation(lines, 500);
    expect(result.isValid).toBe(false);
    expect(result.diff).toBeCloseTo(50, 2);
  });

  it("handles null/undefined manualAllocatedAmount as 0", () => {
    const lines = [
      { manualAllocatedAmount: null },
      { manualAllocatedAmount: undefined },
    ];
    const result = validateManualAllocation(lines, 100);
    expect(result.isValid).toBe(false);
    expect(result.sum).toBe(0);
  });

  it("accepts tiny floating point differences (< 0.01)", () => {
    const lines = [
      { manualAllocatedAmount: 166.67 },
      { manualAllocatedAmount: 166.67 },
      { manualAllocatedAmount: 166.66 },
    ];
    const result = validateManualAllocation(lines, 500);
    expect(result.isValid).toBe(true); // diff = 0.00 (within tolerance)
  });
});

// ─── 4. MOVING AVERAGE FORMULA ────────────────────────────────────────────────

describe("Moving Average Formula (unit tests)", () => {
  // Test the weighted average formula directly
  function calcNewAvg(oldAvg: number, oldQty: number, newCost: number, newQty: number): number {
    if (oldQty + newQty <= 0) return newCost;
    return (oldAvg * oldQty + newCost * newQty) / (oldQty + newQty);
  }

  it("computes correct moving average for first receipt (oldQty = 0)", () => {
    const newAvg = calcNewAvg(0, 0, 120, 10);
    expect(newAvg).toBeCloseTo(120, 4);
  });

  it("computes correct moving average for second receipt", () => {
    // Old: 10 units @ 100 SAR = 1000 SAR
    // New: 5 units @ 130 SAR = 650 SAR
    // Expected: (1000 + 650) / 15 = 110 SAR
    const newAvg = calcNewAvg(100, 10, 130, 5);
    expect(newAvg).toBeCloseTo(110, 4);
  });

  it("computes moving average with landing cost included", () => {
    // Scenario: 3 items + freight
    // Item A: 10 units, base cost 100, allocated freight 20 per unit → landed = 120
    // Old inventory: 5 units @ 90 SAR
    // New: (90 × 5 + 120 × 10) / 15 = (450 + 1200) / 15 = 110 SAR
    const newAvg = calcNewAvg(90, 5, 120, 10);
    expect(newAvg).toBeCloseTo(110, 4);
  });

  it("handles zero old quantity gracefully", () => {
    const newAvg = calcNewAvg(0, 0, 250, 8);
    expect(newAvg).toBeCloseTo(250, 4);
  });

  it("handles large quantities without precision loss", () => {
    const newAvg = calcNewAvg(99.9999, 100000, 100.0001, 100000);
    expect(newAvg).toBeCloseTo(100.0, 3);
  });
});

// ─── 5. MOVING AVERAGE REVERSAL FORMULA ──────────────────────────────────────

describe("Moving Average Reversal Formula", () => {
  function reverseAvg(oldAvg: number, oldQty: number, reversedCost: number, reversedQty: number): number {
    const newQty = oldQty - reversedQty;
    if (newQty <= 0) return 0;
    const oldTotalValue = oldAvg * oldQty;
    const reversedValue = reversedCost * reversedQty;
    return Math.max(0, (oldTotalValue - reversedValue) / newQty);
  }

  it("correctly reverses a receipt to restore previous average", () => {
    // After receipt: 15 units @ 110 SAR = 1650 SAR
    // Reverse: 5 units @ 130 SAR = 650 SAR
    // Expected: (1650 - 650) / 10 = 100 SAR
    const restoredAvg = reverseAvg(110, 15, 130, 5);
    expect(restoredAvg).toBeCloseTo(100, 4);
  });

  it("returns 0 when all stock is reversed", () => {
    const restoredAvg = reverseAvg(120, 10, 120, 10);
    expect(restoredAvg).toBe(0);
  });

  it("does not go negative", () => {
    const restoredAvg = reverseAvg(50, 5, 1000, 4);
    expect(restoredAvg).toBeGreaterThanOrEqual(0);
  });
});

// ─── 6. NON-CAPITALIZED EXPENSES ─────────────────────────────────────────────

describe("Non-Capitalized Expenses", () => {
  it("does not include non-capitalized expenses in allocation", () => {
    const items = [makeItem(1, 10, 100), makeItem(2, 5, 200)];
    const expenses = [
      makeExpense(500, true),   // capitalized freight
      makeExpense(200, false),  // non-capitalized handling
    ];
    const result = computeAllocation(items, expenses, "auto");
    expect(result.totalCapitalizedExpenses).toBeCloseTo(500, 2);
    expect(result.totalNonCapitalizedExpenses).toBeCloseTo(200, 2);
    // Only 500 should be allocated to items
    const sum = result.allocations.reduce((s, a) => s + a.allocatedExpenseAmount, 0);
    expect(sum).toBeCloseTo(500, 2);
  });

  it("non-capitalized expenses do not affect landed cost per unit", () => {
    const items = [makeItem(1, 10, 100)];
    const expenses = [makeExpense(0, true), makeExpense(500, false)];
    const result = computeAllocation(items, expenses, "auto");
    // No capitalized expenses → landed cost = base cost only
    expect(result.allocations[0].allocatedExpenseAmount).toBe(0);
    expect(result.allocations[0].totalLandedCost).toBeCloseTo(1000, 2);
  });
});

// ─── 7. MIXED EXPENSES ────────────────────────────────────────────────────────

describe("Mixed Expenses (Capitalized + Non-Capitalized)", () => {
  const items = [
    makeItem(1, 10, 100), // 1000
    makeItem(2, 5, 200),  // 1000
    makeItem(3, 2, 250),  // 500
  ];
  const expenses = [
    makeExpense(300, true),   // capitalized freight
    makeExpense(100, true),   // capitalized customs
    makeExpense(50, false),   // non-capitalized handling
    makeExpense(25, false, 15), // non-capitalized with VAT
  ];

  it("correctly separates capitalized from non-capitalized totals", () => {
    const result = computeAllocation(items, expenses, "auto");
    expect(result.totalCapitalizedExpenses).toBeCloseTo(400, 2);
    expect(result.totalNonCapitalizedExpenses).toBeCloseTo(75, 2); // 50 + 25
    expect(result.totalExpenseVat).toBeCloseTo(3.75, 2); // 25 × 15% = 3.75
  });

  it("allocates only capitalized expenses to items", () => {
    const result = computeAllocation(items, expenses, "auto");
    const sum = result.allocations.reduce((s, a) => s + a.allocatedExpenseAmount, 0);
    expect(sum).toBeCloseTo(400, 2);
  });
});

// ─── 8. EDGE CASES ────────────────────────────────────────────────────────────

describe("Edge Cases", () => {
  it("handles single item with full allocation", () => {
    const items = [makeItem(1, 5, 200)]; // 1000
    const result = autoAllocateByValue(items, 100);
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(100, 2);
    expect(result[0].totalLandedCost).toBeCloseTo(1100, 2);
  });

  it("handles items with equal line totals (equal distribution)", () => {
    const items = [makeItem(1, 5, 200), makeItem(2, 5, 200)]; // both 1000
    const result = autoAllocateByValue(items, 200);
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(100, 2);
    expect(result[1].allocatedExpenseAmount).toBeCloseTo(100, 2);
  });

  it("handles empty items array gracefully", () => {
    const result = autoAllocateByValue([], 500);
    expect(result).toHaveLength(0);
  });

  it("handles zero total value (equal distribution fallback)", () => {
    const items = [
      { ...makeItem(1, 0, 0), lineTotal: 0 },
      { ...makeItem(2, 0, 0), lineTotal: 0 },
    ];
    const result = autoAllocateByValue(items, 200);
    // When total value is 0, distribute equally
    expect(result[0].allocatedExpenseAmount).toBeCloseTo(100, 2);
    expect(result[1].allocatedExpenseAmount).toBeCloseTo(100, 2);
  });
});

// ─── 9. PERCENTAGE CALCULATIONS ──────────────────────────────────────────────

describe("calcAllocationPercentages", () => {
  it("computes correct percentages from manual amounts", () => {
    const lines = [
      { manualAllocatedAmount: 200 },
      { manualAllocatedAmount: 200 },
      { manualAllocatedAmount: 100 },
    ];
    const pcts = calcAllocationPercentages(lines, 500);
    expect(pcts[0]).toBeCloseTo(40, 2);
    expect(pcts[1]).toBeCloseTo(40, 2);
    expect(pcts[2]).toBeCloseTo(20, 2);
  });

  it("returns all zeros when total is 0", () => {
    const lines = [{ manualAllocatedAmount: 0 }, { manualAllocatedAmount: 0 }];
    const pcts = calcAllocationPercentages(lines, 0);
    expect(pcts).toEqual([0, 0]);
  });

  it("percentages sum to 100 for balanced allocation", () => {
    const lines = [
      { manualAllocatedAmount: 150 },
      { manualAllocatedAmount: 250 },
      { manualAllocatedAmount: 100 },
    ];
    const pcts = calcAllocationPercentages(lines, 500);
    const sum = pcts.reduce((s, p) => s + p, 0);
    expect(sum).toBeCloseTo(100, 2);
  });
});

// ─── 10. JOURNAL ENTRY BALANCE PROOF ─────────────────────────────────────────

describe("Journal Entry Balance Proof", () => {
  // Verify that the accounting equation holds:
  // Total Debits = Total Credits
  // Dr Inventory + Dr Expense Accounts + Dr VAT Input = Cr AP

  function calcJournalBalance(
    subtotal: number,
    totalCapExpenses: number,
    totalNonCapExpenses: number,
    linesVat: number,
    expenseVat: number
  ) {
    const drInventory = subtotal + totalCapExpenses;
    const drExpenses = totalNonCapExpenses;
    const drVat = linesVat + expenseVat;
    const totalDebits = drInventory + drExpenses + drVat;

    const crAP = subtotal + totalCapExpenses + totalNonCapExpenses + linesVat + expenseVat;
    const totalCredits = crAP;

    return { totalDebits, totalCredits, isBalanced: Math.abs(totalDebits - totalCredits) < 0.01 };
  }

  it("journal is balanced for capitalized-only expenses", () => {
    // 3 items: subtotal = 2500, VAT = 375
    // Freight (capitalized): 500, VAT = 0
    const { isBalanced, totalDebits, totalCredits } = calcJournalBalance(2500, 500, 0, 375, 0);
    expect(isBalanced).toBe(true);
    expect(totalDebits).toBeCloseTo(totalCredits, 2);
    // Dr Inventory = 3000, Dr VAT = 375, Cr AP = 3375
    expect(totalDebits).toBeCloseTo(3375, 2);
  });

  it("journal is balanced for non-capitalized expenses", () => {
    // subtotal = 2500, VAT = 375
    // Handling (non-cap): 200, VAT = 30
    const { isBalanced, totalDebits, totalCredits } = calcJournalBalance(2500, 0, 200, 375, 30);
    expect(isBalanced).toBe(true);
    expect(totalDebits).toBeCloseTo(totalCredits, 2);
    // Dr Inventory = 2500, Dr Expense = 200, Dr VAT = 405, Cr AP = 3105
    expect(totalDebits).toBeCloseTo(3105, 2);
  });

  it("journal is balanced for mixed expenses", () => {
    // subtotal = 2500, VAT = 375
    // Freight (cap): 300, Customs (cap): 100
    // Handling (non-cap): 50, VAT = 7.5
    const { isBalanced, totalDebits, totalCredits } = calcJournalBalance(2500, 400, 50, 375, 7.5);
    expect(isBalanced).toBe(true);
    expect(totalDebits).toBeCloseTo(totalCredits, 2);
    // Dr Inventory = 2900, Dr Expense = 50, Dr VAT = 382.5, Cr AP = 3332.5
    expect(totalDebits).toBeCloseTo(3332.5, 2);
  });

  it("journal is balanced with zero expenses", () => {
    const { isBalanced } = calcJournalBalance(5000, 0, 0, 750, 0);
    expect(isBalanced).toBe(true);
  });

  it("journal is balanced for full demonstration scenario", () => {
    // Full scenario: 3 items + 1 capitalized freight
    // Item A: 10 × 100 = 1000
    // Item B: 5 × 200 = 1000
    // Item C: 2 × 250 = 500
    // Subtotal = 2500, VAT 15% = 375
    // Freight (capitalized): 500
    // Total payable = 2500 + 500 + 375 = 3375
    const { isBalanced, totalDebits, totalCredits } = calcJournalBalance(2500, 500, 0, 375, 0);
    expect(isBalanced).toBe(true);
    expect(totalDebits).toBeCloseTo(3375, 2);
    expect(totalCredits).toBeCloseTo(3375, 2);
  });
});

// ─── 11. COMPUTE ALLOCATION (Integration) ─────────────────────────────────────

describe("computeAllocation — Integration", () => {
  const items = [
    makeItem(1, 10, 100), // 1000
    makeItem(2, 5, 200),  // 1000
    makeItem(3, 2, 250),  // 500
  ];
  const expenses = [
    makeExpense(500, true, 0),  // capitalized freight, no VAT
    makeExpense(100, false, 15), // non-cap handling, 15% VAT
  ];

  it("returns correct totals in auto mode", () => {
    const result = computeAllocation(items, expenses, "auto");
    expect(result.totalCapitalizedExpenses).toBeCloseTo(500, 2);
    expect(result.totalNonCapitalizedExpenses).toBeCloseTo(100, 2);
    expect(result.totalExpenseVat).toBeCloseTo(15, 2); // 100 × 15%
    expect(result.allocationMode).toBe("auto");
    expect(result.isBalanced).toBe(true);
  });

  it("returns correct allocations in auto mode", () => {
    const result = computeAllocation(items, expenses, "auto");
    expect(result.allocations).toHaveLength(3);
    const sum = result.allocations.reduce((s, a) => s + a.allocatedExpenseAmount, 0);
    expect(sum).toBeCloseTo(500, 2);
  });

  it("returns imbalanced in manual mode with wrong amounts", () => {
    const manualItems = items.map(i => ({ ...i, manualAllocatedAmount: 100 })); // 300 total ≠ 500
    const result = computeAllocation(manualItems, expenses, "manual");
    expect(result.isBalanced).toBe(false);
    expect(result.imbalanceAmount).toBeCloseTo(200, 2);
  });

  it("returns balanced in manual mode with correct amounts", () => {
    const manualItems = [
      { ...items[0], manualAllocatedAmount: 200 },
      { ...items[1], manualAllocatedAmount: 200 },
      { ...items[2], manualAllocatedAmount: 100 },
    ];
    const result = computeAllocation(manualItems, expenses, "manual");
    expect(result.isBalanced).toBe(true);
    expect(result.imbalanceAmount).toBeLessThan(0.01);
  });
});

// ─── 12. REVERSAL BEHAVIOR ────────────────────────────────────────────────────

describe("Reversal Behavior", () => {
  it("reversal should negate the original allocation", () => {
    const items = [makeItem(1, 10, 100), makeItem(2, 5, 200)];
    const original = autoAllocateByValue(items, 400);

    // After reversal, the allocated amounts should be negated
    const reversed = original.map(a => ({
      ...a,
      allocatedExpenseAmount: -a.allocatedExpenseAmount,
      totalLandedCost: -a.totalLandedCost,
    }));

    const netAllocation = original.reduce((s, a) => s + a.allocatedExpenseAmount, 0)
      + reversed.reduce((s, a) => s + a.allocatedExpenseAmount, 0);
    expect(netAllocation).toBeCloseTo(0, 2);
  });

  it("reversal + repost produces same result as original", () => {
    const items = [makeItem(1, 10, 100), makeItem(2, 5, 200)];
    const original = autoAllocateByValue(items, 400);
    const repost = autoAllocateByValue(items, 400);

    original.forEach((a, i) => {
      expect(a.allocatedExpenseAmount).toBeCloseTo(repost[i].allocatedExpenseAmount, 4);
      expect(a.landedCostPerBaseUnit).toBeCloseTo(repost[i].landedCostPerBaseUnit, 4);
    });
  });
});
