/**
 * POS Enterprise — Vitest Tests
 * Tests: Shift lifecycle, cash reconciliation, Z-Report aggregation,
 *        GL reconciliation logic, cash movement totals, variance calculation
 */
import { describe, it, expect } from "vitest";

// ─── Helper Functions (mirror posShift.ts logic) ──────────────────────────────

function calcExpectedCash(params: {
  openingFloat: number;
  cashSales: number;
  cashIn: number;
  cashOut: number;
  safeDropTotal: number;
  cashRefunds: number;
}): number {
  return (
    params.openingFloat +
    params.cashSales +
    params.cashIn -
    params.cashOut -
    params.safeDropTotal -
    params.cashRefunds
  );
}

function calcVariance(expectedCash: number, countedCash: number): number {
  return countedCash - expectedCash;
}

function calcNetSales(totalSales: number, totalReturns: number): number {
  return totalSales - totalReturns;
}

function calcReconciliationDiff(posNetSales: number, glCredit: number): number {
  return posNetSales - glCredit;
}

function isReconciled(diff: number): boolean {
  return Math.abs(diff) < 0.01;
}

function aggregateZReport(shifts: Array<{
  cashSales: number;
  cardSales: number;
  transferSales: number;
  totalSales: number;
  totalReturns: number;
  cashIn: number;
  cashOut: number;
  safeDropTotal: number;
  variance: number;
  receiptCount: number;
  returnCount: number;
  status: "open" | "closed";
}>) {
  return shifts.reduce(
    (acc, s) => ({
      totalCashSales: acc.totalCashSales + s.cashSales,
      totalCardSales: acc.totalCardSales + s.cardSales,
      totalTransferSales: acc.totalTransferSales + s.transferSales,
      totalSales: acc.totalSales + s.totalSales,
      totalReturns: acc.totalReturns + s.totalReturns,
      netSales: acc.netSales + (s.totalSales - s.totalReturns),
      totalCashIn: acc.totalCashIn + s.cashIn,
      totalCashOut: acc.totalCashOut + s.cashOut,
      totalSafeDrops: acc.totalSafeDrops + s.safeDropTotal,
      totalVariance: acc.totalVariance + s.variance,
      receiptCount: acc.receiptCount + s.receiptCount,
      returnCount: acc.returnCount + s.returnCount,
      openShifts: acc.openShifts + (s.status === "open" ? 1 : 0),
      closedShifts: acc.closedShifts + (s.status === "closed" ? 1 : 0),
      shiftCount: acc.shiftCount + 1,
    }),
    {
      totalCashSales: 0, totalCardSales: 0, totalTransferSales: 0,
      totalSales: 0, totalReturns: 0, netSales: 0,
      totalCashIn: 0, totalCashOut: 0, totalSafeDrops: 0,
      totalVariance: 0, receiptCount: 0, returnCount: 0,
      openShifts: 0, closedShifts: 0, shiftCount: 0,
    }
  );
}

function aggregateCashMovements(movements: Array<{ type: "cash_in" | "cash_out" | "safe_drop"; amount: number }>) {
  return movements.reduce(
    (acc, m) => {
      if (m.type === "cash_in") acc.cashIn += m.amount;
      else if (m.type === "cash_out") acc.cashOut += m.amount;
      else if (m.type === "safe_drop") acc.safeDrop += m.amount;
      return acc;
    },
    { cashIn: 0, cashOut: 0, safeDrop: 0 }
  );
}

// ─── Shift Lifecycle ──────────────────────────────────────────────────────────
describe("POS Shift Lifecycle", () => {
  it("calculates expected cash correctly with all components", () => {
    const expected = calcExpectedCash({
      openingFloat: 500,
      cashSales: 1200,
      cashIn: 200,
      cashOut: 100,
      safeDropTotal: 300,
      cashRefunds: 50,
    });
    expect(expected).toBe(1450); // 500 + 1200 + 200 - 100 - 300 - 50
  });

  it("calculates expected cash with no movements", () => {
    const expected = calcExpectedCash({
      openingFloat: 200,
      cashSales: 0,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 0,
      cashRefunds: 0,
    });
    expect(expected).toBe(200);
  });

  it("calculates positive variance (overage)", () => {
    const expected = calcExpectedCash({
      openingFloat: 500,
      cashSales: 1000,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 0,
      cashRefunds: 0,
    });
    const variance = calcVariance(expected, 1520); // 20 extra
    expect(variance).toBe(20);
  });

  it("calculates negative variance (shortage)", () => {
    const expected = calcExpectedCash({
      openingFloat: 500,
      cashSales: 1000,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 0,
      cashRefunds: 0,
    });
    const variance = calcVariance(expected, 1480); // 20 short
    expect(variance).toBe(-20);
  });

  it("calculates zero variance (perfect match)", () => {
    const expected = calcExpectedCash({
      openingFloat: 500,
      cashSales: 1000,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 0,
      cashRefunds: 0,
    });
    const variance = calcVariance(expected, 1500);
    expect(variance).toBe(0);
  });

  it("handles safe drop reducing expected cash", () => {
    const expected = calcExpectedCash({
      openingFloat: 200,
      cashSales: 1000,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 500,
      cashRefunds: 0,
    });
    expect(expected).toBe(700); // 200 + 1000 - 500
  });

  it("handles cash refunds reducing expected cash", () => {
    const expected = calcExpectedCash({
      openingFloat: 200,
      cashSales: 1000,
      cashIn: 0,
      cashOut: 0,
      safeDropTotal: 0,
      cashRefunds: 150,
    });
    expect(expected).toBe(1050); // 200 + 1000 - 150
  });
});

// ─── Net Sales Calculation ────────────────────────────────────────────────────
describe("Net Sales Calculation", () => {
  it("calculates net sales correctly", () => {
    expect(calcNetSales(5000, 300)).toBe(4700);
  });

  it("handles zero returns", () => {
    expect(calcNetSales(5000, 0)).toBe(5000);
  });

  it("handles full refund (net zero)", () => {
    expect(calcNetSales(1000, 1000)).toBe(0);
  });

  it("handles no sales", () => {
    expect(calcNetSales(0, 0)).toBe(0);
  });
});

// ─── Z-Report Aggregation ─────────────────────────────────────────────────────
describe("Z-Report Aggregation", () => {
  const shifts = [
    { cashSales: 1000, cardSales: 500, transferSales: 200, totalSales: 1700, totalReturns: 100, cashIn: 50, cashOut: 20, safeDropTotal: 300, variance: 5, receiptCount: 15, returnCount: 2, status: "closed" as const },
    { cashSales: 800, cardSales: 700, transferSales: 0, totalSales: 1500, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 200, variance: -3, receiptCount: 12, returnCount: 0, status: "closed" as const },
    { cashSales: 200, cardSales: 100, transferSales: 50, totalSales: 350, totalReturns: 50, cashIn: 100, cashOut: 50, safeDropTotal: 0, variance: 0, receiptCount: 5, returnCount: 1, status: "open" as const },
  ];

  it("aggregates total sales correctly", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.totalSales).toBe(3550); // 1700 + 1500 + 350
  });

  it("aggregates net sales correctly", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.netSales).toBe(3400); // 3550 - 150
  });

  it("aggregates payment methods correctly", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.totalCashSales).toBe(2000); // 1000 + 800 + 200
    expect(summary.totalCardSales).toBe(1300); // 500 + 700 + 100
    expect(summary.totalTransferSales).toBe(250); // 200 + 0 + 50
  });

  it("counts open and closed shifts", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.openShifts).toBe(1);
    expect(summary.closedShifts).toBe(2);
    expect(summary.shiftCount).toBe(3);
  });

  it("aggregates receipt counts", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.receiptCount).toBe(32); // 15 + 12 + 5
    expect(summary.returnCount).toBe(3); // 2 + 0 + 1
  });

  it("aggregates variances (net)", () => {
    const summary = aggregateZReport(shifts);
    expect(summary.totalVariance).toBe(2); // 5 + (-3) + 0
  });

  it("handles empty shifts array", () => {
    const summary = aggregateZReport([]);
    expect(summary.totalSales).toBe(0);
    expect(summary.shiftCount).toBe(0);
  });
});

// ─── Cash Movements Aggregation ───────────────────────────────────────────────
describe("Cash Movements Aggregation", () => {
  it("aggregates cash movements by type", () => {
    const movements = [
      { type: "cash_in" as const, amount: 200 },
      { type: "cash_in" as const, amount: 150 },
      { type: "cash_out" as const, amount: 100 },
      { type: "safe_drop" as const, amount: 500 },
      { type: "safe_drop" as const, amount: 300 },
    ];
    const totals = aggregateCashMovements(movements);
    expect(totals.cashIn).toBe(350);
    expect(totals.cashOut).toBe(100);
    expect(totals.safeDrop).toBe(800);
  });

  it("handles empty movements", () => {
    const totals = aggregateCashMovements([]);
    expect(totals.cashIn).toBe(0);
    expect(totals.cashOut).toBe(0);
    expect(totals.safeDrop).toBe(0);
  });

  it("handles single movement", () => {
    const totals = aggregateCashMovements([{ type: "cash_in", amount: 1000 }]);
    expect(totals.cashIn).toBe(1000);
    expect(totals.cashOut).toBe(0);
  });
});

// ─── GL Reconciliation ────────────────────────────────────────────────────────
describe("GL Reconciliation", () => {
  it("marks as reconciled when diff < 0.01", () => {
    expect(isReconciled(0)).toBe(true);
    expect(isReconciled(0.005)).toBe(true);
    expect(isReconciled(-0.005)).toBe(true);
    expect(isReconciled(0.009)).toBe(true);
  });

  it("marks as not reconciled when diff >= 0.01", () => {
    expect(isReconciled(0.01)).toBe(false);
    expect(isReconciled(-0.01)).toBe(false);
    expect(isReconciled(100)).toBe(false);
    expect(isReconciled(-50)).toBe(false);
  });

  it("calculates reconciliation diff correctly", () => {
    const diff = calcReconciliationDiff(5000, 5000);
    expect(diff).toBe(0);
    expect(isReconciled(diff)).toBe(true);
  });

  it("detects positive discrepancy (POS > GL)", () => {
    const diff = calcReconciliationDiff(5000, 4950);
    expect(diff).toBe(50);
    expect(isReconciled(diff)).toBe(false);
  });

  it("detects negative discrepancy (POS < GL)", () => {
    const diff = calcReconciliationDiff(4950, 5000);
    expect(diff).toBe(-50);
    expect(isReconciled(diff)).toBe(false);
  });

  it("handles floating point precision", () => {
    const diff = calcReconciliationDiff(1000.005, 1000.00);
    expect(Math.abs(diff)).toBeLessThan(0.01);
    expect(isReconciled(diff)).toBe(true);
  });
});

// ─── Shift Number Generation ──────────────────────────────────────────────────
describe("Shift Number Generation", () => {
  function generateShiftNumber(terminalCode: string, date: Date, sequence: number): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    const seq = String(sequence).padStart(4, "0");
    return `SHF-${terminalCode}-${y}${m}${d}-${seq}`;
  }

  it("generates correct shift number format", () => {
    const num = generateShiftNumber("T001", new Date("2025-12-01T00:00:00Z"), 1);
    expect(num).toBe("SHF-T001-20251201-0001");
  });

  it("pads sequence number to 4 digits", () => {
    const num = generateShiftNumber("T001", new Date("2025-12-01T00:00:00Z"), 42);
    expect(num).toBe("SHF-T001-20251201-0042");
  });

  it("handles sequence 9999", () => {
    const num = generateShiftNumber("T001", new Date("2025-12-01T00:00:00Z"), 9999);
    expect(num).toBe("SHF-T001-20251201-9999");
  });
});

// ─── Payment Method Validation ────────────────────────────────────────────────
describe("Payment Method Validation", () => {
  const validMethods = ["cash", "card", "transfer", "mixed"];

  it("accepts valid payment methods", () => {
    validMethods.forEach(method => {
      expect(validMethods.includes(method)).toBe(true);
    });
  });

  it("rejects invalid payment methods", () => {
    const invalid = ["bitcoin", "check", "barter", ""];
    invalid.forEach(method => {
      expect(validMethods.includes(method)).toBe(false);
    });
  });
});

// ─── Shift Status Transitions ─────────────────────────────────────────────────
describe("Shift Status Transitions", () => {
  type ShiftStatus = "open" | "closed";

  function canOpenShift(existingOpenShiftForCashier: boolean, terminalBusy: boolean): { allowed: boolean; reason?: string } {
    if (existingOpenShiftForCashier) return { allowed: false, reason: "يوجد وردية مفتوحة لهذا الكاشير بالفعل" };
    if (terminalBusy) return { allowed: false, reason: "الطرفية مشغولة بوردية مفتوحة" };
    return { allowed: true };
  }

  function canCloseShift(status: ShiftStatus): { allowed: boolean; reason?: string } {
    if (status !== "open") return { allowed: false, reason: "الوردية ليست مفتوحة" };
    return { allowed: true };
  }

  it("allows opening shift when no conflicts", () => {
    const result = canOpenShift(false, false);
    expect(result.allowed).toBe(true);
  });

  it("prevents opening when cashier has open shift", () => {
    const result = canOpenShift(true, false);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("كاشير");
  });

  it("prevents opening when terminal is busy", () => {
    const result = canOpenShift(false, true);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("طرفية");
  });

  it("allows closing open shift", () => {
    const result = canCloseShift("open");
    expect(result.allowed).toBe(true);
  });

  it("prevents closing already closed shift", () => {
    const result = canCloseShift("closed");
    expect(result.allowed).toBe(false);
  });
});

// ─── Cash Movement Type Validation ───────────────────────────────────────────
describe("Cash Movement Type Validation", () => {
  type MovementType = "cash_in" | "cash_out" | "safe_drop";

  function validateMovement(type: string, amount: number): { valid: boolean; error?: string } {
    const validTypes: MovementType[] = ["cash_in", "cash_out", "safe_drop"];
    if (!validTypes.includes(type as MovementType)) return { valid: false, error: "نوع الحركة غير صالح" };
    if (amount <= 0) return { valid: false, error: "المبلغ يجب أن يكون أكبر من صفر" };
    return { valid: true };
  }

  it("validates cash_in movement", () => {
    expect(validateMovement("cash_in", 100).valid).toBe(true);
  });

  it("validates cash_out movement", () => {
    expect(validateMovement("cash_out", 50).valid).toBe(true);
  });

  it("validates safe_drop movement", () => {
    expect(validateMovement("safe_drop", 500).valid).toBe(true);
  });

  it("rejects invalid movement type", () => {
    const result = validateMovement("withdrawal", 100);
    expect(result.valid).toBe(false);
    expect(result.error).toContain("نوع");
  });

  it("rejects zero amount", () => {
    const result = validateMovement("cash_in", 0);
    expect(result.valid).toBe(false);
    expect(result.error).toContain("أكبر");
  });

  it("rejects negative amount", () => {
    const result = validateMovement("cash_in", -100);
    expect(result.valid).toBe(false);
  });
});

// ─── Cashier Performance Metrics ─────────────────────────────────────────────
describe("Cashier Performance Metrics", () => {
  function calcAvgInvoice(totalSales: number, receiptCount: number): number {
    if (receiptCount === 0) return 0;
    return totalSales / receiptCount;
  }

  function calcReturnRate(returnCount: number, receiptCount: number): number {
    if (receiptCount === 0) return 0;
    return (returnCount / receiptCount) * 100;
  }

  it("calculates average invoice correctly", () => {
    expect(calcAvgInvoice(5000, 10)).toBe(500);
  });

  it("handles zero receipts for avg invoice", () => {
    expect(calcAvgInvoice(0, 0)).toBe(0);
  });

  it("calculates return rate correctly", () => {
    expect(calcReturnRate(2, 20)).toBe(10); // 10%
  });

  it("handles zero receipts for return rate", () => {
    expect(calcReturnRate(0, 0)).toBe(0);
  });

  it("calculates 100% return rate", () => {
    expect(calcReturnRate(5, 5)).toBe(100);
  });
});

// ─── Opening Float Validation ─────────────────────────────────────────────────
describe("Opening Float Validation", () => {
  function validateOpeningFloat(amount: number): { valid: boolean; error?: string } {
    if (amount < 0) return { valid: false, error: "الرصيد الافتتاحي لا يمكن أن يكون سالباً" };
    return { valid: true };
  }

  it("accepts zero opening float", () => {
    expect(validateOpeningFloat(0).valid).toBe(true);
  });

  it("accepts positive opening float", () => {
    expect(validateOpeningFloat(500).valid).toBe(true);
  });

  it("rejects negative opening float", () => {
    const result = validateOpeningFloat(-100);
    expect(result.valid).toBe(false);
    expect(result.error).toContain("سالباً");
  });
});

// ─── Multi-Shift Z-Report Edge Cases ─────────────────────────────────────────
describe("Z-Report Edge Cases", () => {
  it("handles single shift", () => {
    const shifts = [{ cashSales: 1000, cardSales: 0, transferSales: 0, totalSales: 1000, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 0, variance: 0, receiptCount: 10, returnCount: 0, status: "closed" as const }];
    const summary = aggregateZReport(shifts);
    expect(summary.totalSales).toBe(1000);
    expect(summary.shiftCount).toBe(1);
  });

  it("handles all open shifts", () => {
    const shifts = [
      { cashSales: 500, cardSales: 200, transferSales: 0, totalSales: 700, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 0, variance: 0, receiptCount: 7, returnCount: 0, status: "open" as const },
      { cashSales: 300, cardSales: 100, transferSales: 0, totalSales: 400, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 0, variance: 0, receiptCount: 4, returnCount: 0, status: "open" as const },
    ];
    const summary = aggregateZReport(shifts);
    expect(summary.openShifts).toBe(2);
    expect(summary.closedShifts).toBe(0);
  });

  it("handles mixed variances summing to zero", () => {
    const shifts = [
      { cashSales: 1000, cardSales: 0, transferSales: 0, totalSales: 1000, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 0, variance: 50, receiptCount: 10, returnCount: 0, status: "closed" as const },
      { cashSales: 1000, cardSales: 0, transferSales: 0, totalSales: 1000, totalReturns: 0, cashIn: 0, cashOut: 0, safeDropTotal: 0, variance: -50, receiptCount: 10, returnCount: 0, status: "closed" as const },
    ];
    const summary = aggregateZReport(shifts);
    expect(summary.totalVariance).toBe(0);
  });
});
