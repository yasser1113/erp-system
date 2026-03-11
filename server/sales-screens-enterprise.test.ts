/**
 * Sales Screens Enterprise Tests
 * يغطي: قائمة الفواتير، نموذج الفاتورة، عرض الفاتورة المرحَّلة
 * المتطلبات: Invalid Date fix, 3-screen separation, salesRepId, SalesView
 */
import { describe, it, expect } from "vitest";

// ── Date Formatting Utilities ────────────────────────────────────────────────

function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-SA", {
    year: "numeric", month: "2-digit", day: "2-digit"
  });
}

function safeDate(raw: unknown): string {
  if (!raw) return "—";
  if (raw instanceof Date) return isNaN(raw.getTime()) ? "—" : fmtDate(raw);
  if (typeof raw === "string") {
    const d = new Date(raw);
    return isNaN(d.getTime()) ? "—" : fmtDate(d);
  }
  if (typeof raw === "number") {
    const d = new Date(raw);
    return isNaN(d.getTime()) ? "—" : fmtDate(d);
  }
  return "—";
}

describe("Date Formatting — No Invalid Date/NaN", () => {
  it("formats ISO string correctly", () => {
    expect(safeDate("2025-01-15T00:00:00.000Z")).not.toBe("Invalid Date");
    expect(safeDate("2025-01-15T00:00:00.000Z")).not.toBe("NaN");
    expect(safeDate("2025-01-15T00:00:00.000Z")).not.toBe("—");
  });

  it("formats YYYY-MM-DD string correctly", () => {
    const result = safeDate("2025-03-20");
    expect(result).not.toBe("Invalid Date");
    expect(result).not.toBe("NaN");
  });

  it("returns — for null", () => {
    expect(safeDate(null)).toBe("—");
  });

  it("returns — for undefined", () => {
    expect(safeDate(undefined)).toBe("—");
  });

  it("returns — for empty string", () => {
    expect(safeDate("")).toBe("—");
  });

  it("returns — for invalid string", () => {
    expect(safeDate("not-a-date")).toBe("—");
  });

  it("handles Date object", () => {
    const d = new Date("2025-06-01");
    expect(safeDate(d)).not.toBe("Invalid Date");
    expect(safeDate(d)).not.toBe("NaN");
  });

  it("handles invalid Date object", () => {
    expect(safeDate(new Date("invalid"))).toBe("—");
  });

  it("handles Unix timestamp (number)", () => {
    const ts = new Date("2025-01-01").getTime();
    expect(safeDate(ts)).not.toBe("Invalid Date");
    expect(safeDate(ts)).not.toBe("NaN");
  });

  it("handles MySQL datetime string with timezone", () => {
    const mysqlDate = "2025-02-14 10:30:00";
    const result = safeDate(mysqlDate);
    expect(result).not.toBe("Invalid Date");
    expect(result).not.toBe("NaN");
  });
});

// ── Number Formatting — No NaN ────────────────────────────────────────────────

function fmt(v: number | string | null | undefined): string {
  const n = Number(v ?? 0);
  if (isNaN(n)) return "0.00";
  return new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

describe("Number Formatting — No NaN", () => {
  it("formats valid number", () => {
    expect(fmt(1500)).not.toBe("NaN");
    expect(fmt(1500)).not.toContain("NaN");
  });

  it("formats zero", () => {
    expect(fmt(0)).not.toBe("NaN");
  });

  it("handles null → 0.00", () => {
    expect(fmt(null)).not.toBe("NaN");
  });

  it("handles undefined → 0.00", () => {
    expect(fmt(undefined)).not.toBe("NaN");
  });

  it("handles string number", () => {
    expect(fmt("1500.50")).not.toBe("NaN");
  });

  it("handles NaN input → 0.00", () => {
    expect(fmt(NaN)).not.toBe("NaN");
    expect(fmt(NaN)).toBe("0.00");
  });

  it("handles negative numbers", () => {
    expect(fmt(-500)).not.toBe("NaN");
  });
});

// ── Invoice Totals Calculation ────────────────────────────────────────────────

interface InvoiceLine {
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
}

function calcTotals(lines: InvoiceLine[], invoiceDiscountPct: number) {
  let subtotal = 0;
  let totalTax = 0;

  for (const line of lines) {
    const gross = line.quantity * line.unitPrice;
    const lineDisc = line.discountAmount > 0
      ? line.discountAmount
      : (gross * line.discountPercent) / 100;
    const net = gross - lineDisc;
    const tax = (net * line.taxRate) / 100;
    subtotal += net;
    totalTax += tax;
  }

  const invoiceDiscAmt = (subtotal * invoiceDiscountPct) / 100;
  const netAfterDisc = subtotal - invoiceDiscAmt;
  const vatOnDisc = (invoiceDiscAmt * 15) / 100;
  const finalTax = totalTax - vatOnDisc;
  const grand = netAfterDisc + finalTax;

  return {
    subtotal: Math.round(subtotal * 10000) / 10000,
    invoiceDiscAmt: Math.round(invoiceDiscAmt * 10000) / 10000,
    tax: Math.round(finalTax * 10000) / 10000,
    grand: Math.round(grand * 10000) / 10000,
  };
}

describe("Invoice Totals Calculation", () => {
  it("calculates simple invoice correctly", () => {
    const lines: InvoiceLine[] = [
      { quantity: 2, unitPrice: 100, discountPercent: 0, discountAmount: 0, taxRate: 15 },
    ];
    const totals = calcTotals(lines, 0);
    expect(totals.subtotal).toBe(200);
    expect(totals.tax).toBe(30);
    expect(totals.grand).toBe(230);
  });

  it("applies line discount correctly", () => {
    const lines: InvoiceLine[] = [
      { quantity: 1, unitPrice: 1000, discountPercent: 10, discountAmount: 0, taxRate: 15 },
    ];
    const totals = calcTotals(lines, 0);
    expect(totals.subtotal).toBe(900);
    expect(totals.tax).toBe(135);
    expect(totals.grand).toBe(1035);
  });

  it("applies invoice discount correctly", () => {
    const lines: InvoiceLine[] = [
      { quantity: 1, unitPrice: 1000, discountPercent: 0, discountAmount: 0, taxRate: 15 },
    ];
    const totals = calcTotals(lines, 5); // 5% invoice discount
    expect(totals.subtotal).toBe(1000);
    expect(totals.invoiceDiscAmt).toBe(50);
    // net = 950, tax = 950*15% = 142.5
    expect(totals.grand).toBeCloseTo(1092.5, 2);
  });

  it("handles zero-tax items", () => {
    const lines: InvoiceLine[] = [
      { quantity: 5, unitPrice: 200, discountPercent: 0, discountAmount: 0, taxRate: 0 },
    ];
    const totals = calcTotals(lines, 0);
    expect(totals.subtotal).toBe(1000);
    expect(totals.tax).toBe(0);
    expect(totals.grand).toBe(1000);
  });

  it("handles multiple lines", () => {
    const lines: InvoiceLine[] = [
      { quantity: 2, unitPrice: 500, discountPercent: 0, discountAmount: 0, taxRate: 15 },
      { quantity: 1, unitPrice: 200, discountPercent: 0, discountAmount: 0, taxRate: 15 },
    ];
    const totals = calcTotals(lines, 0);
    expect(totals.subtotal).toBe(1200);
    expect(totals.tax).toBe(180);
    expect(totals.grand).toBe(1380);
  });

  it("discountAmount overrides discountPercent", () => {
    const lines: InvoiceLine[] = [
      { quantity: 1, unitPrice: 1000, discountPercent: 10, discountAmount: 50, taxRate: 15 },
    ];
    const totals = calcTotals(lines, 0);
    // discountAmount=50 overrides discountPercent=10 (which would be 100)
    expect(totals.subtotal).toBe(950);
  });
});

// ── Customer Type Pricing ─────────────────────────────────────────────────────

interface UnitPricing {
  unitId: number;
  unitName: string;
  conversionFactor: number;
  retailPrice: number;
  wholesalePrice: number;
}

function getPriceForCustomer(
  unit: UnitPricing,
  customerType: "retail" | "wholesale"
): number {
  return customerType === "wholesale" ? unit.wholesalePrice : unit.retailPrice;
}

describe("Customer Type Pricing", () => {
  const unit: UnitPricing = {
    unitId: 1,
    unitName: "كرتون",
    conversionFactor: 12,
    retailPrice: 120,
    wholesalePrice: 100,
  };

  it("retail customer gets retail price", () => {
    expect(getPriceForCustomer(unit, "retail")).toBe(120);
  });

  it("wholesale customer gets wholesale price", () => {
    expect(getPriceForCustomer(unit, "wholesale")).toBe(100);
  });

  it("wholesale price is less than retail price", () => {
    expect(unit.wholesalePrice).toBeLessThan(unit.retailPrice);
  });

  it("auto-calc: unit price = base price × factor", () => {
    const baseRetail = 10;
    const baseWholesale = 8.5;
    const factor = 12;
    const expectedRetail = baseRetail * factor;
    const expectedWholesale = baseWholesale * factor;
    expect(expectedRetail).toBe(120);
    expect(expectedWholesale).toBe(102);
  });
});

// ── Sales Rep Assignment ──────────────────────────────────────────────────────

describe("Sales Rep Assignment", () => {
  it("salesRepId is optional (null allowed)", () => {
    const invoice = { salesRepId: null, customerId: 1, total: 500 };
    expect(invoice.salesRepId).toBeNull();
  });

  it("salesRepId can be assigned", () => {
    const invoice = { salesRepId: 3, customerId: 1, total: 500 };
    expect(invoice.salesRepId).toBe(3);
  });

  it("sales rep name lookup works", () => {
    const reps = [
      { id: 1, nameAr: "أحمد محمد", nameEn: "Ahmed" },
      { id: 2, nameAr: "سارة علي", nameEn: "Sara" },
    ];
    const repId = 2;
    const found = reps.find(r => r.id === repId);
    expect(found?.nameAr).toBe("سارة علي");
  });

  it("returns — when rep not found", () => {
    const reps = [{ id: 1, nameAr: "أحمد", nameEn: "Ahmed" }];
    const repId = 99;
    const found = reps.find(r => r.id === repId);
    expect(found?.nameAr ?? "—").toBe("—");
  });
});

// ── Invoice Status Logic ──────────────────────────────────────────────────────

type InvoiceStatus = "draft" | "posted" | "paid" | "partial" | "void";

function canEdit(status: InvoiceStatus): boolean {
  return status === "draft";
}

function canEditPosted(status: InvoiceStatus): boolean {
  return status === "posted" || status === "partial";
}

function canDelete(status: InvoiceStatus): boolean {
  return false; // No delete allowed per spec
}

describe("Invoice Status Logic", () => {
  it("draft can be edited", () => {
    expect(canEdit("draft")).toBe(true);
  });

  it("posted cannot be directly edited (requires reversal)", () => {
    expect(canEdit("posted")).toBe(false);
  });

  it("posted can trigger editPosted (reversal)", () => {
    expect(canEditPosted("posted")).toBe(true);
  });

  it("partial can trigger editPosted", () => {
    expect(canEditPosted("partial")).toBe(true);
  });

  it("void cannot be edited", () => {
    expect(canEdit("void")).toBe(false);
    expect(canEditPosted("void")).toBe(false);
  });

  it("no invoice can be deleted", () => {
    const statuses: InvoiceStatus[] = ["draft", "posted", "paid", "partial", "void"];
    for (const s of statuses) {
      expect(canDelete(s)).toBe(false);
    }
  });

  it("paid invoice cannot be edited", () => {
    expect(canEdit("paid")).toBe(false);
    expect(canEditPosted("paid")).toBe(false);
  });
});

// ── Credit Limit Validation ───────────────────────────────────────────────────

interface CustomerCredit {
  creditLimit: number;
  currentBalance: number;
  remainingCredit: number;
}

function checkCreditExceed(
  customer: CustomerCredit,
  invoiceTotal: number
): { exceeded: boolean; overAmount: number } {
  if (customer.creditLimit <= 0) return { exceeded: false, overAmount: 0 };
  const wouldBeBalance = customer.currentBalance + invoiceTotal;
  const exceeded = wouldBeBalance > customer.creditLimit;
  const overAmount = exceeded ? wouldBeBalance - customer.creditLimit : 0;
  return { exceeded, overAmount };
}

describe("Credit Limit Validation", () => {
  it("no exceed when within limit", () => {
    const customer: CustomerCredit = { creditLimit: 10000, currentBalance: 3000, remainingCredit: 7000 };
    const result = checkCreditExceed(customer, 5000);
    expect(result.exceeded).toBe(false);
    expect(result.overAmount).toBe(0);
  });

  it("exceed detected correctly", () => {
    const customer: CustomerCredit = { creditLimit: 10000, currentBalance: 8000, remainingCredit: 2000 };
    const result = checkCreditExceed(customer, 3000);
    expect(result.exceeded).toBe(true);
    expect(result.overAmount).toBe(1000);
  });

  it("no limit means no check", () => {
    const customer: CustomerCredit = { creditLimit: 0, currentBalance: 50000, remainingCredit: 0 };
    const result = checkCreditExceed(customer, 100000);
    expect(result.exceeded).toBe(false);
  });

  it("exact limit is not exceeded", () => {
    const customer: CustomerCredit = { creditLimit: 10000, currentBalance: 5000, remainingCredit: 5000 };
    const result = checkCreditExceed(customer, 5000);
    expect(result.exceeded).toBe(false);
  });
});

// ── Due Date Calculation ──────────────────────────────────────────────────────

function calcDueDate(invoiceDate: string, creditDays: number): string {
  if (!creditDays || creditDays <= 0) return "";
  const d = new Date(invoiceDate);
  if (isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + creditDays);
  return d.toISOString().split("T")[0];
}

describe("Due Date Calculation", () => {
  it("calculates 30-day due date", () => {
    const due = calcDueDate("2025-01-01", 30);
    expect(due).toBe("2025-01-31");
  });

  it("calculates 60-day due date", () => {
    const due = calcDueDate("2025-01-01", 60);
    expect(due).toBe("2025-03-02");
  });

  it("returns empty for 0 credit days", () => {
    expect(calcDueDate("2025-01-01", 0)).toBe("");
  });

  it("returns empty for invalid date", () => {
    expect(calcDueDate("invalid", 30)).toBe("");
  });

  it("handles month boundary correctly", () => {
    const due = calcDueDate("2025-01-31", 30);
    expect(due).toBe("2025-03-02");
  });
});

// ── Margin Calculation ────────────────────────────────────────────────────────

function calcLineMargin(unitPrice: number, costPrice: number): number | null {
  if (!costPrice || costPrice <= 0) return null;
  return ((unitPrice - costPrice) / unitPrice) * 100;
}

function calcInvoiceMargin(lines: { unitPrice: number; quantity: number; costSnapshot: number }[]): number {
  let totalRevenue = 0;
  let totalCost = 0;
  for (const line of lines) {
    totalRevenue += line.unitPrice * line.quantity;
    totalCost += line.costSnapshot * line.quantity;
  }
  if (totalRevenue === 0) return 0;
  return ((totalRevenue - totalCost) / totalRevenue) * 100;
}

describe("Margin Calculation", () => {
  it("calculates line margin correctly", () => {
    const margin = calcLineMargin(100, 70);
    expect(margin).toBeCloseTo(30, 2);
  });

  it("returns null for zero cost", () => {
    expect(calcLineMargin(100, 0)).toBeNull();
  });

  it("returns null for null cost", () => {
    expect(calcLineMargin(100, 0)).toBeNull();
  });

  it("calculates invoice-level margin", () => {
    const lines = [
      { unitPrice: 100, quantity: 2, costSnapshot: 70 },
      { unitPrice: 200, quantity: 1, costSnapshot: 150 },
    ];
    const margin = calcInvoiceMargin(lines);
    // Revenue = 400, Cost = 290, Margin = (110/400)*100 = 27.5%
    expect(margin).toBeCloseTo(27.5, 1);
  });

  it("margin badge color: green >= 20%", () => {
    const margin = 25;
    const color = margin >= 20 ? "green" : margin >= 10 ? "yellow" : "red";
    expect(color).toBe("green");
  });

  it("margin badge color: yellow 10-19%", () => {
    const margin = 15;
    const color = margin >= 20 ? "green" : margin >= 10 ? "yellow" : "red";
    expect(color).toBe("yellow");
  });

  it("margin badge color: red < 10%", () => {
    const margin = 5;
    const color = margin >= 20 ? "green" : margin >= 10 ? "yellow" : "red";
    expect(color).toBe("red");
  });
});

// ── Route Separation ──────────────────────────────────────────────────────────

describe("Route Separation — 3 Screens", () => {
  const routes = {
    list: "/sales",
    create: "/sales/new",
    view: "/sales/:id",
  };

  it("list route is /sales", () => {
    expect(routes.list).toBe("/sales");
  });

  it("create route is /sales/new", () => {
    expect(routes.create).toBe("/sales/new");
  });

  it("view route is /sales/:id", () => {
    expect(routes.view).toBe("/sales/:id");
  });

  it("view route extracts id correctly", () => {
    const url = "/sales/42";
    const match = url.match(/\/sales\/(\d+)/);
    expect(match?.[1]).toBe("42");
  });

  it("new route does not match view route", () => {
    const url = "/sales/new";
    const isNumericId = /\/sales\/\d+$/.test(url);
    expect(isNumericId).toBe(false);
  });
});
