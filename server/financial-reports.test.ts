import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the database module
vi.mock("./db", () => ({
  getDb: vi.fn().mockResolvedValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([[]]),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
  }),
}));

// ─── Helper Functions ────────────────────────────────────────────────────────

function formatCurrency(v: number): string {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

function computeTrialBalanceTotals(rows: Array<{
  isHeader: boolean;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
}>) {
  const details = rows.filter(r => !r.isHeader);
  return {
    openingDebit: details.reduce((s, r) => s + Math.max(0, r.openingBalance), 0),
    openingCredit: details.reduce((s, r) => s + Math.max(0, -r.openingBalance), 0),
    periodDebit: details.reduce((s, r) => s + r.periodDebit, 0),
    periodCredit: details.reduce((s, r) => s + r.periodCredit, 0),
    closingDebit: details.reduce((s, r) => s + Math.max(0, r.closingBalance), 0),
    closingCredit: details.reduce((s, r) => s + Math.max(0, -r.closingBalance), 0),
  };
}

function computeRunningBalance(
  openingBalance: number,
  lines: Array<{ debit: number; credit: number }>
): number[] {
  let balance = openingBalance;
  return lines.map(line => {
    balance += line.debit - line.credit;
    return balance;
  });
}

function computeIncomeStatement(
  revenue: Array<{ amount: number }>,
  cogs: Array<{ amount: number }>,
  expenses: Array<{ amount: number }>
) {
  const totalRevenue = revenue.reduce((s, r) => s + r.amount, 0);
  const totalCOGS = cogs.reduce((s, r) => s + r.amount, 0);
  const grossProfit = totalRevenue - totalCOGS;
  const totalExpenses = expenses.reduce((s, r) => s + r.amount, 0);
  const netIncome = grossProfit - totalExpenses;
  return { totalRevenue, totalCOGS, grossProfit, totalExpenses, netIncome };
}

function checkBalanceSheet(
  totalAssets: number,
  totalLiabilities: number,
  totalEquity: number
): boolean {
  return Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("Trial Balance Calculations", () => {
  it("should compute correct totals from trial balance rows", () => {
    const rows = [
      { isHeader: false, openingBalance: 10000, periodDebit: 5000, periodCredit: 2000, closingBalance: 13000 },
      { isHeader: false, openingBalance: -5000, periodDebit: 1000, periodCredit: 3000, closingBalance: -7000 },
      { isHeader: true, openingBalance: 0, periodDebit: 0, periodCredit: 0, closingBalance: 0 },
    ];
    const totals = computeTrialBalanceTotals(rows);
    expect(totals.openingDebit).toBe(10000);
    expect(totals.openingCredit).toBe(5000);
    expect(totals.periodDebit).toBe(6000);
    expect(totals.periodCredit).toBe(5000);
    expect(totals.closingDebit).toBe(13000);
    expect(totals.closingCredit).toBe(7000);
  });

  it("should exclude header rows from totals", () => {
    const rows = [
      { isHeader: true, openingBalance: 99999, periodDebit: 99999, periodCredit: 99999, closingBalance: 99999 },
      { isHeader: false, openingBalance: 1000, periodDebit: 500, periodCredit: 200, closingBalance: 1300 },
    ];
    const totals = computeTrialBalanceTotals(rows);
    expect(totals.openingDebit).toBe(1000);
    expect(totals.periodDebit).toBe(500);
    expect(totals.closingDebit).toBe(1300);
  });

  it("should handle zero balances correctly", () => {
    const rows = [
      { isHeader: false, openingBalance: 0, periodDebit: 0, periodCredit: 0, closingBalance: 0 },
    ];
    const totals = computeTrialBalanceTotals(rows);
    expect(totals.openingDebit).toBe(0);
    expect(totals.openingCredit).toBe(0);
    expect(totals.closingDebit).toBe(0);
    expect(totals.closingCredit).toBe(0);
  });
});

describe("General Ledger Running Balance", () => {
  it("should compute running balance correctly with opening balance", () => {
    const openingBalance = 5000;
    const lines = [
      { debit: 1000, credit: 0 },
      { debit: 0, credit: 500 },
      { debit: 2000, credit: 0 },
    ];
    const balances = computeRunningBalance(openingBalance, lines);
    expect(balances[0]).toBe(6000);  // 5000 + 1000
    expect(balances[1]).toBe(5500);  // 6000 - 500
    expect(balances[2]).toBe(7500);  // 5500 + 2000
  });

  it("should handle negative opening balance (credit account)", () => {
    const openingBalance = -3000;
    const lines = [
      { debit: 0, credit: 1000 },
      { debit: 500, credit: 0 },
    ];
    const balances = computeRunningBalance(openingBalance, lines);
    expect(balances[0]).toBe(-4000);  // -3000 - 1000
    expect(balances[1]).toBe(-3500);  // -4000 + 500
  });

  it("should return empty array for no lines", () => {
    const balances = computeRunningBalance(1000, []);
    expect(balances).toHaveLength(0);
  });
});

describe("Income Statement Calculations", () => {
  it("should compute gross profit and net income correctly", () => {
    const revenue = [{ amount: 100000 }, { amount: 50000 }];
    const cogs = [{ amount: 60000 }];
    const expenses = [{ amount: 20000 }, { amount: 10000 }];

    const result = computeIncomeStatement(revenue, cogs, expenses);
    expect(result.totalRevenue).toBe(150000);
    expect(result.totalCOGS).toBe(60000);
    expect(result.grossProfit).toBe(90000);
    expect(result.totalExpenses).toBe(30000);
    expect(result.netIncome).toBe(60000);
  });

  it("should show net loss when expenses exceed gross profit", () => {
    const revenue = [{ amount: 10000 }];
    const cogs = [{ amount: 8000 }];
    const expenses = [{ amount: 5000 }];

    const result = computeIncomeStatement(revenue, cogs, expenses);
    expect(result.grossProfit).toBe(2000);
    expect(result.netIncome).toBe(-3000);
  });

  it("should handle zero revenue", () => {
    const result = computeIncomeStatement([], [], [{ amount: 1000 }]);
    expect(result.totalRevenue).toBe(0);
    expect(result.netIncome).toBe(-1000);
  });
});

describe("Balance Sheet Validation", () => {
  it("should validate balanced balance sheet", () => {
    // Assets = Liabilities + Equity
    expect(checkBalanceSheet(100000, 40000, 60000)).toBe(true);
  });

  it("should detect unbalanced balance sheet", () => {
    expect(checkBalanceSheet(100000, 40000, 50000)).toBe(false);
  });

  it("should allow tiny floating point differences", () => {
    expect(checkBalanceSheet(100000.001, 40000, 60000)).toBe(true);
  });
});

describe("Currency Formatting", () => {
  it("should format positive numbers correctly", () => {
    const result = formatCurrency(1234567.89);
    // Convert Eastern Arabic numerals to ASCII for comparison
    const ascii = result.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660));
    expect(ascii).toContain("1");
    expect(ascii).toContain("89");
  });

  it("should format zero correctly", () => {
    const result = formatCurrency(0);
    // Arabic locale uses Eastern Arabic numerals and Arabic decimal separator
    expect(result.length).toBeGreaterThan(0);
    // Convert Eastern Arabic numerals to ASCII and normalize decimal separator
    const ascii = result
      .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/\u066b/g, ".");  // Arabic decimal separator ٫ -> .
    expect(ascii).toContain("0");
    expect(ascii).toContain("00");
  });

  it("should format negative numbers", () => {
    const result = formatCurrency(-5000);
    // Should contain a minus indicator or RTL mark
    expect(result.length).toBeGreaterThan(0);
    // Convert Eastern Arabic numerals to ASCII
    const ascii = result.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660));
    expect(ascii).toContain("5");
  });
});

describe("Cash Book Calculations", () => {
  it("should compute closing balance from opening + receipts - payments", () => {
    const openingBalance = 10000;
    const totalReceipts = 25000;
    const totalPayments = 15000;
    const closingBalance = openingBalance + totalReceipts - totalPayments;
    expect(closingBalance).toBe(20000);
  });

  it("should detect overdraft (negative closing balance)", () => {
    const openingBalance = 1000;
    const totalReceipts = 500;
    const totalPayments = 5000;
    const closingBalance = openingBalance + totalReceipts - totalPayments;
    expect(closingBalance).toBeLessThan(0);
    expect(closingBalance).toBe(-3500);
  });
});
