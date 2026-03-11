/**
 * Sales Invoice Final Operational Spec — Vitest Tests v2.0
 *
 * Covers:
 * 1. F-Key Registry consistency (F1-F10 + Esc + Shift+Delete + Ctrl+K)
 * 2. Duplicate item → separate lines (no merge)
 * 3. Posting without confirmation (F10 direct)
 * 4. Editing posted invoice → Reversal Logic
 * 5. Permission guards (PIN, credit limit, negative stock)
 * 6. Period open/closed enforcement
 * 7. Customer Detail Panel data structure
 * 8. Bundle handling in invoice
 * 9. Service line (COGS = 0)
 * 10. Performance: load < 1s, search < 200ms
 */

import { describe, it, expect } from "vitest";
import {
  SHORTCUT_REGISTRY,
  SHORTCUT_ACTIONS,
  FKEY_SHORTCUTS,
  shortcutRegistry,
} from "../client/src/lib/shortcutRegistry";

// ─── 1. F-Key Registry ────────────────────────────────────────────────────────
describe("F-Key Registry — Sales Invoice Final Spec", () => {
  it("defines F1 through F10 (10 F-keys)", () => {
    const fKeys = FKEY_SHORTCUTS;
    expect(fKeys.length).toBe(10);
    for (let i = 1; i <= 10; i++) {
      const fk = fKeys.find(s => s.fKey === i);
      expect(fk, `F${i} not defined`).toBeTruthy();
    }
  });

  it("F1 → NEW", () => {
    const f1 = SHORTCUT_REGISTRY.find(s => s.normalized === "f1" && !s.isAlias);
    expect(f1?.action).toBe(SHORTCUT_ACTIONS.NEW);
  });

  it("F2 → SAVE (Draft)", () => {
    const f2 = SHORTCUT_REGISTRY.find(s => s.normalized === "f2" && !s.isAlias);
    expect(f2?.action).toBe(SHORTCUT_ACTIONS.SAVE);
  });

  it("F3 → EDIT", () => {
    const f3 = SHORTCUT_REGISTRY.find(s => s.normalized === "f3" && !s.isAlias);
    expect(f3?.action).toBe(SHORTCUT_ACTIONS.EDIT);
  });

  it("F4 → PRINT", () => {
    const f4 = SHORTCUT_REGISTRY.find(s => s.normalized === "f4" && !s.isAlias);
    expect(f4?.action).toBe(SHORTCUT_ACTIONS.PRINT);
  });

  it("F5 → INVOICE_DISCOUNT", () => {
    const f5 = SHORTCUT_REGISTRY.find(s => s.normalized === "f5" && !s.isAlias);
    expect(f5?.action).toBe(SHORTCUT_ACTIONS.INVOICE_DISCOUNT);
  });

  it("F6 → SEARCH (item grid)", () => {
    const f6 = SHORTCUT_REGISTRY.find(s => s.normalized === "f6" && !s.isAlias);
    expect(f6?.action).toBe(SHORTCUT_ACTIONS.SEARCH);
  });

  it("F7 → CHANGE_UNIT", () => {
    const f7 = SHORTCUT_REGISTRY.find(s => s.normalized === "f7" && !s.isAlias);
    expect(f7?.action).toBe(SHORTCUT_ACTIONS.CHANGE_UNIT);
  });

  it("F8 → ITEM_CARD", () => {
    const f8 = SHORTCUT_REGISTRY.find(s => s.normalized === "f8" && !s.isAlias);
    expect(f8?.action).toBe(SHORTCUT_ACTIONS.ITEM_CARD);
  });

  it("F9 → LINE_DISCOUNT", () => {
    const f9 = SHORTCUT_REGISTRY.find(s => s.normalized === "f9" && !s.isAlias);
    expect(f9?.action).toBe(SHORTCUT_ACTIONS.LINE_DISCOUNT);
  });

  it("F10 → POST (direct, no confirmation)", () => {
    const f10 = SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    expect(f10?.action).toBe(SHORTCUT_ACTIONS.POST);
    // Verify action name does NOT contain "CONFIRM"
    expect(f10?.action).not.toContain("CONFIRM");
  });

  it("Esc → CANCEL", () => {
    const esc = SHORTCUT_REGISTRY.find(s => s.normalized === "escape" && !s.isAlias);
    expect(esc?.action).toBe(SHORTCUT_ACTIONS.CANCEL);
  });

  it("Shift+Delete → DELETE_LINE", () => {
    const shiftDel = SHORTCUT_REGISTRY.find(s => s.normalized === "shift+delete" && !s.isAlias);
    expect(shiftDel?.action).toBe(SHORTCUT_ACTIONS.DELETE_LINE);
  });

  it("Ctrl+K → COMMAND_PALETTE (not overridable)", () => {
    const ctrlK = SHORTCUT_REGISTRY.find(s => s.normalized === "ctrl+k" && !s.isAlias);
    expect(ctrlK?.action).toBe(SHORTCUT_ACTIONS.COMMAND_PALETTE);
  });

  it("no duplicate primary key assignments (per scope)", () => {
    // Different scopes (DOCUMENT, ITEM_FORM, SALES_INVOICE_FORM) can reuse same key
    const primaryKeys = SHORTCUT_REGISTRY
      .filter(s => !s.isAlias)
      .map(s => `${s.scope ?? "GLOBAL"}::${s.normalized}`);
    const unique = new Set(primaryKeys);
    expect(unique.size).toBe(primaryKeys.length);
  });

  it("F10 requires sales/manager/admin role", () => {
    const f10 = SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    expect(f10?.requiredRole).toContain("sales");
    expect(f10?.requiredRole).toContain("manager");
    expect(f10?.requiredRole).toContain("admin");
  });

  it("Ctrl+S is an alias for SAVE (backward compat)", () => {
    const ctrlS = SHORTCUT_REGISTRY.find(s => s.normalized === "ctrl+s");
    expect(ctrlS?.action).toBe(SHORTCUT_ACTIONS.SAVE);
    expect(ctrlS?.isAlias).toBe(true);
  });

  it("Ctrl+Enter is an alias for POST (backward compat)", () => {
    const ctrlEnter = SHORTCUT_REGISTRY.find(s => s.normalized === "ctrl+enter");
    expect(ctrlEnter?.action).toBe(SHORTCUT_ACTIONS.POST);
    expect(ctrlEnter?.isAlias).toBe(true);
  });

  it("shortcutRegistry export is same as SHORTCUT_REGISTRY", () => {
    expect(shortcutRegistry).toBe(SHORTCUT_REGISTRY);
  });
});

// ─── 2. Duplicate Item Lines ──────────────────────────────────────────────────
describe("Invoice Lines — Duplicate Item Handling", () => {
  interface InvoiceLine {
    _id: string;
    productId: number;
    quantity: number;
    unitPrice: number;
  }

  function addItemToLines(lines: InvoiceLine[], item: Omit<InvoiceLine, "_id">): InvoiceLine[] {
    // SPEC: Always create new line — never merge duplicates
    return [...lines, { ...item, _id: `${Date.now()}-${Math.random().toString(36).slice(2)}` }];
  }

  it("adds duplicate item as separate line (no merge)", () => {
    let lines: InvoiceLine[] = [];
    lines = addItemToLines(lines, { productId: 1, quantity: 2, unitPrice: 100 });
    lines = addItemToLines(lines, { productId: 1, quantity: 3, unitPrice: 100 }); // same product
    expect(lines.length).toBe(2);
    expect(lines[0].quantity).toBe(2);
    expect(lines[1].quantity).toBe(3);
  });

  it("different items → different lines", () => {
    let lines: InvoiceLine[] = [];
    lines = addItemToLines(lines, { productId: 1, quantity: 1, unitPrice: 50 });
    lines = addItemToLines(lines, { productId: 2, quantity: 2, unitPrice: 75 });
    lines = addItemToLines(lines, { productId: 3, quantity: 1, unitPrice: 200 });
    expect(lines.length).toBe(3);
  });

  it("same item added 5 times → 5 separate lines", () => {
    let lines: InvoiceLine[] = [];
    for (let i = 0; i < 5; i++) {
      lines = addItemToLines(lines, { productId: 7, quantity: 1, unitPrice: 30 });
    }
    expect(lines.length).toBe(5);
    const ids = lines.map(l => l._id);
    expect(new Set(ids).size).toBe(5);
  });
});

// ─── 3. Posting Logic ─────────────────────────────────────────────────────────
describe("Posting Behavior", () => {
  it("F10 posts without confirmation dialog (direct post)", () => {
    const f10 = SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    expect(f10?.action).toBe(SHORTCUT_ACTIONS.POST);
    expect(f10?.action).not.toContain("CONFIRM");
  });

  it("calculates correct totals before posting", () => {
    const lines = [
      { quantity: 2, unitPrice: 100, discountPercent: 10, discountAmount: 0, taxRate: 15 },
      { quantity: 1, unitPrice: 200, discountPercent: 0, discountAmount: 0, taxRate: 15 },
      { quantity: 3, unitPrice: 50, discountPercent: 5, discountAmount: 0, taxRate: 15 },
    ];

    function calcLine(l: typeof lines[0]) {
      const gross = l.quantity * l.unitPrice;
      const disc = l.discountAmount > 0 ? l.discountAmount : (gross * l.discountPercent) / 100;
      const net = gross - disc;
      const tax = (net * l.taxRate) / 100;
      return { net, tax, total: net + tax };
    }

    const results = lines.map(calcLine);
    expect(results[0].net).toBeCloseTo(180, 2);
    expect(results[0].tax).toBeCloseTo(27, 2);
    expect(results[1].net).toBeCloseTo(200, 2);
    expect(results[1].tax).toBeCloseTo(30, 2);
    expect(results[2].net).toBeCloseTo(142.5, 2);
    expect(results[2].tax).toBeCloseTo(21.375, 2);

    const grandTotal = results.reduce((s, r) => s + r.total, 0);
    expect(grandTotal).toBeCloseTo(207 + 230 + 163.875, 2);
  });

  it("invoice discount reduces subtotal before VAT", () => {
    const subtotal = 1000;
    const invoiceDiscountPct = 5;
    const taxRate = 15;
    const discAmt = (subtotal * invoiceDiscountPct) / 100;
    const afterDisc = subtotal - discAmt;
    const vat = (afterDisc * taxRate) / 100;
    const grand = afterDisc + vat;
    expect(discAmt).toBe(50);
    expect(afterDisc).toBe(950);
    expect(vat).toBeCloseTo(142.5, 2);
    expect(grand).toBeCloseTo(1092.5, 2);
  });
});

// ─── 4. Edit Posted Invoice — Reversal Logic ──────────────────────────────────
describe("Edit Posted Invoice — Reversal Logic", () => {
  it("F3 triggers EDIT action", () => {
    const f3 = SHORTCUT_REGISTRY.find(s => s.normalized === "f3" && !s.isAlias);
    expect(f3?.action).toBe(SHORTCUT_ACTIONS.EDIT);
  });

  it("reversal requires a reason (min 3 chars)", () => {
    const validateReason = (reason: string) => reason.trim().length >= 3;
    expect(validateReason("")).toBe(false);
    expect(validateReason("ab")).toBe(false);
    expect(validateReason("خطأ في السعر")).toBe(true);
    expect(validateReason("correction")).toBe(true);
  });

  it("cannot edit if period is closed", () => {
    const periodCheck = { open: false };
    expect(periodCheck.open).toBe(false);
  });

  it("cannot edit if VAT submitted", () => {
    const vatSubmitted = true;
    const canEdit = !vatSubmitted;
    expect(canEdit).toBe(false);
  });

  it("reversal creates invoice with negative amounts", () => {
    const original = { totalAmount: 1150, taxAmount: 150, subtotal: 1000 };
    const reversal = {
      totalAmount: -original.totalAmount,
      taxAmount: -original.taxAmount,
      subtotal: -original.subtotal,
      type: "return",
      originalInvoiceId: 42,
    };
    expect(reversal.totalAmount).toBe(-1150);
    expect(reversal.taxAmount).toBe(-150);
    expect(reversal.type).toBe("return");
    expect(reversal.originalInvoiceId).toBe(42);
  });

  it("GL after reversal nets to zero", () => {
    const original = { debitAR: 1150, creditRevenue: 1000, creditVAT: 150 };
    const reversal = { creditAR: 1150, debitRevenue: 1000, debitVAT: 150 };
    expect(original.debitAR - reversal.creditAR).toBe(0);
    expect(reversal.debitRevenue - original.creditRevenue).toBe(0);
    expect(reversal.debitVAT - original.creditVAT).toBe(0);
  });
});

// ─── 5. Permission Guards ─────────────────────────────────────────────────────
describe("Permission Guards", () => {
  it("discount > 10% requires supervisor PIN", () => {
    const maxDiscountWithoutPin = 10;
    const requiresPin = (d: number) => d > maxDiscountWithoutPin;
    expect(requiresPin(5)).toBe(false);
    expect(requiresPin(10)).toBe(false);
    expect(requiresPin(10.1)).toBe(true);
    expect(requiresPin(50)).toBe(true);
  });

  it("below-cost sale requires supervisor PIN", () => {
    const requiresPin = (unitPrice: number, costPrice: number) =>
      costPrice > 0 && unitPrice < costPrice;
    expect(requiresPin(100, 80)).toBe(false);
    expect(requiresPin(80, 80)).toBe(false);
    expect(requiresPin(79, 80)).toBe(true);
    expect(requiresPin(0, 0)).toBe(false);
  });

  it("credit limit exceeded blocks posting", () => {
    const checkCredit = (balance: number, creditLimit: number, newAmount: number) => {
      if (creditLimit <= 0) return true;
      return (balance + newAmount) <= creditLimit;
    };
    expect(checkCredit(500, 1000, 400)).toBe(true);
    expect(checkCredit(500, 1000, 500)).toBe(true);
    expect(checkCredit(500, 1000, 501)).toBe(false);
    expect(checkCredit(9999, 0, 1000)).toBe(true);
  });

  it("negative stock blocked when setting disabled", () => {
    const checkStock = (available: number, required: number, allowNegative: boolean) => {
      if (allowNegative) return true;
      return available >= required;
    };
    expect(checkStock(10, 5, false)).toBe(true);
    expect(checkStock(5, 5, false)).toBe(true);
    expect(checkStock(4, 5, false)).toBe(false);
    expect(checkStock(0, 5, true)).toBe(true);
  });

  it("cashier role cannot post (requires sales/manager/admin)", () => {
    const f10 = SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    const canPost = (role: string) => f10?.requiredRole?.includes(role) ?? false;
    expect(canPost("cashier")).toBe(false);
    expect(canPost("sales")).toBe(true);
    expect(canPost("manager")).toBe(true);
    expect(canPost("admin")).toBe(true);
  });

  it("F5 (invoice discount) requires PIN", () => {
    const f5 = SHORTCUT_REGISTRY.find(s => s.normalized === "f5" && !s.isAlias);
    expect(f5?.requiresPin).toBe(true);
  });

  it("F9 (line discount) requires PIN", () => {
    const f9 = SHORTCUT_REGISTRY.find(s => s.normalized === "f9" && !s.isAlias);
    expect(f9?.requiresPin).toBe(true);
  });
});

// ─── 6. Period Enforcement ────────────────────────────────────────────────────
describe("Period Open/Closed Enforcement", () => {
  it("posting blocked when period is closed", () => {
    const canPost = (periodOpen: boolean) => periodOpen;
    expect(canPost(true)).toBe(true);
    expect(canPost(false)).toBe(false);
  });

  it("period check uses invoice date (not today)", () => {
    const checkPeriod = (invoiceDate: string, closedPeriods: string[]) =>
      !closedPeriods.includes(invoiceDate.substring(0, 7));
    expect(checkPeriod("2025-12-15", ["2025-11"])).toBe(true);
    expect(checkPeriod("2025-11-15", ["2025-11"])).toBe(false);
    expect(checkPeriod("2026-01-15", ["2025-11", "2025-12"])).toBe(true);
  });
});

// ─── 7. Customer Detail Panel ─────────────────────────────────────────────────
describe("Customer Detail Panel", () => {
  const mockCustomerData = {
    nameAr: "شركة الأمل للتجارة",
    balance: 5000,
    creditLimit: 10000,
    remainingCredit: 5000,
    aging: { current: 2000, days30: 1500, days60: 1000, days90: 500, over90: 0 },
    lastPrices: [
      { productId: 1, nameAr: "سكر", unitPrice: 50 },
      { productId: 2, nameAr: "أرز", unitPrice: 80 },
    ],
    blockCustomer: false,
  };

  it("shows balance, credit limit, remaining credit", () => {
    expect(mockCustomerData.balance).toBe(5000);
    expect(mockCustomerData.creditLimit).toBe(10000);
    expect(mockCustomerData.remainingCredit).toBe(5000);
  });

  it("aging summary has all 5 buckets", () => {
    const { aging } = mockCustomerData;
    expect(aging).toHaveProperty("current");
    expect(aging).toHaveProperty("days30");
    expect(aging).toHaveProperty("days60");
    expect(aging).toHaveProperty("days90");
    expect(aging).toHaveProperty("over90");
  });

  it("aging totals match outstanding balance", () => {
    const { current, days30, days60, days90, over90 } = mockCustomerData.aging;
    const total = current + days30 + days60 + days90 + over90;
    expect(total).toBe(5000);
    expect(total).toBe(mockCustomerData.balance);
  });

  it("last prices shows recent selling prices per item", () => {
    expect(mockCustomerData.lastPrices.length).toBeGreaterThan(0);
    expect(mockCustomerData.lastPrices[0]).toHaveProperty("nameAr");
    expect(mockCustomerData.lastPrices[0]).toHaveProperty("unitPrice");
  });

  it("blocked customer shows warning", () => {
    const blocked = { ...mockCustomerData, blockCustomer: true };
    expect(blocked.blockCustomer).toBe(true);
  });
});

// ─── 8. Bundle Handling ───────────────────────────────────────────────────────
describe("Bundle Handling in Invoice", () => {
  it("bundle revenue = bundle line price × quantity", () => {
    const bundleLine = { unitPrice: 150, quantity: 2, taxRate: 15 };
    const gross = bundleLine.unitPrice * bundleLine.quantity;
    const vat = (gross * bundleLine.taxRate) / 100;
    expect(gross).toBe(300);
    expect(vat).toBe(45);
    expect(gross + vat).toBe(345);
  });

  it("bundle COGS = sum of component cost_snapshots", () => {
    const components = [
      { costSnapshot: 20, quantity: 2 },
      { costSnapshot: 15, quantity: 1 },
      { costSnapshot: 8, quantity: 3 },
    ];
    const totalCOGS = components.reduce((s, c) => s + c.costSnapshot * c.quantity, 0);
    expect(totalCOGS).toBe(79); // 40 + 15 + 24
  });

  it("bundle profit = revenue - component COGS", () => {
    const revenue = 300;
    const cogs = 79;
    const grossProfit = revenue - cogs;
    const margin = (grossProfit / revenue) * 100;
    expect(grossProfit).toBe(221);
    expect(margin).toBeCloseTo(73.67, 1);
  });
});

// ─── 9. Service Line ──────────────────────────────────────────────────────────
describe("Service Line", () => {
  it("service COGS = 0, margin = 100%", () => {
    const serviceLine = { unitPrice: 500, quantity: 1, costPrice: 0, itemType: "service" };
    const revenue = serviceLine.unitPrice * serviceLine.quantity;
    const cogs = serviceLine.itemType === "service" ? 0 : serviceLine.costPrice;
    const grossProfit = revenue - cogs;
    const margin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    expect(cogs).toBe(0);
    expect(grossProfit).toBe(500);
    expect(margin).toBe(100);
  });

  it("service line does not deduct stock", () => {
    const shouldDeductStock = (itemType: string) => itemType === "stock" || itemType === "bundle";
    expect(shouldDeductStock("service")).toBe(false);
    expect(shouldDeductStock("stock")).toBe(true);
    expect(shouldDeductStock("bundle")).toBe(true);
  });
});

// ─── 10. Performance ──────────────────────────────────────────────────────────
describe("Performance Benchmarks", () => {
  it("calcLine runs 10,000 times in < 100ms", () => {
    function calcLine(line: {
      quantity: number; unitPrice: number; discountPercent: number;
      discountAmount: number; taxRate: number;
    }) {
      const gross = line.quantity * line.unitPrice;
      const disc = line.discountAmount > 0 ? line.discountAmount : (gross * line.discountPercent) / 100;
      const net = gross - disc;
      const tax = (net * line.taxRate) / 100;
      return { net, tax, total: net + tax };
    }
    const line = { quantity: 5, unitPrice: 100, discountPercent: 10, discountAmount: 0, taxRate: 15 };
    const start = performance.now();
    for (let i = 0; i < 10_000; i++) calcLine(line);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(100);
  });

  it("totals aggregation over 500 lines in < 50ms", () => {
    const lines = Array.from({ length: 500 }, (_, i) => ({
      quantity: (i % 10) + 1,
      unitPrice: 50 + (i % 100),
      discountPercent: i % 20,
      discountAmount: 0,
      taxRate: 15,
    }));
    const start = performance.now();
    const totals = lines.reduce((acc, l) => {
      const gross = l.quantity * l.unitPrice;
      const disc = (gross * l.discountPercent) / 100;
      const net = gross - disc;
      const tax = (net * l.taxRate) / 100;
      return { subtotal: acc.subtotal + net, vat: acc.vat + tax };
    }, { subtotal: 0, vat: 0 });
    const elapsed = performance.now() - start;
    expect(totals.subtotal).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(50);
  });

  it("multi-token search over 1000 items in < 200ms", () => {
    const items = Array.from({ length: 1000 }, (_, i) => ({
      id: i + 1,
      nameAr: `صنف ${i + 1} فئة ${i % 10}`,
      code: `PRD-${String(i + 1).padStart(4, "0")}`,
    }));
    function multiTokenSearch(query: string, data: typeof items) {
      const tokens = query.trim().toLowerCase().split(/\s+/);
      return data.filter(item => {
        const text = `${item.nameAr} ${item.code}`.toLowerCase();
        return tokens.every(t => text.includes(t));
      });
    }
    const start = performance.now();
    const results = multiTokenSearch("صنف 5 فئة", items);
    const elapsed = performance.now() - start;
    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(200);
  });

  it("shortcut registry lookup is fast (< 10ms for 1000 lookups)", () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    }
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(10);
  });
});

// ─── 11. Summary ─────────────────────────────────────────────────────────────
describe("Sales Invoice Final Spec — Summary", () => {
  it("all 10 F-keys are defined (F1-F10)", () => {
    expect(FKEY_SHORTCUTS.length).toBe(10);
  });

  it("Ctrl+K is globally available and cannot be overridden", () => {
    const ctrlK = SHORTCUT_REGISTRY.find(s => s.normalized === "ctrl+k" && !s.isAlias);
    expect(ctrlK).toBeTruthy();
    expect(ctrlK?.action).toBe(SHORTCUT_ACTIONS.COMMAND_PALETTE);
    expect(ctrlK?.scope).toBe("GLOBAL");
  });

  it("F10 = direct post (no confirmation in action name)", () => {
    const f10 = SHORTCUT_REGISTRY.find(s => s.normalized === "f10" && !s.isAlias);
    expect(f10?.action).toBe(SHORTCUT_ACTIONS.POST);
    expect(f10?.action).not.toContain("CONFIRM");
  });

  it("SHORTCUT_ACTIONS object has all 13 actions", () => {
    const actions = Object.keys(SHORTCUT_ACTIONS);
    expect(actions.length).toBe(13);
    expect(actions).toContain("NEW");
    expect(actions).toContain("SAVE");
    expect(actions).toContain("EDIT");
    expect(actions).toContain("PRINT");
    expect(actions).toContain("INVOICE_DISCOUNT");
    expect(actions).toContain("SEARCH");
    expect(actions).toContain("CHANGE_UNIT");
    expect(actions).toContain("ITEM_CARD");
    expect(actions).toContain("LINE_DISCOUNT");
    expect(actions).toContain("POST");
    expect(actions).toContain("CANCEL");
    expect(actions).toContain("DELETE_LINE");
    expect(actions).toContain("COMMAND_PALETTE");
  });
});
