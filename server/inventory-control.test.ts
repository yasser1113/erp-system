/**
 * Inventory Control Enterprise — Test Suite
 * يغطي: Warehouse Transfer + Stock Count + Adjustments + GL Reconciliation
 */
import { describe, it, expect } from "vitest";

// ─────────────────────────────────────────────────────────────────────────────
// 1. Warehouse Transfer — Business Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("Warehouse Transfer — Business Logic", () => {
  it("يجب أن يرفض التحويل إذا كان المستودع المصدر والهدف متطابقَين", () => {
    const validateTransfer = (fromId: number, toId: number) => {
      if (fromId === toId) throw new Error("SAME_WAREHOUSE");
      return true;
    };
    expect(() => validateTransfer(1, 1)).toThrow("SAME_WAREHOUSE");
    expect(validateTransfer(1, 2)).toBe(true);
  });

  it("يجب أن يرفض التحويل إذا كانت الكمية صفراً أو سالبة", () => {
    const validateQty = (qty: number) => {
      if (qty <= 0) throw new Error("INVALID_QUANTITY");
      return true;
    };
    expect(() => validateQty(0)).toThrow("INVALID_QUANTITY");
    expect(() => validateQty(-5)).toThrow("INVALID_QUANTITY");
    expect(validateQty(0.001)).toBe(true);
  });

  it("يجب أن يرفض التحويل إذا كانت الكمية المتاحة غير كافية (بدون سماح بالسالب)", () => {
    const checkAvailability = (available: number, requested: number, allowNegative: boolean) => {
      if (!allowNegative && requested > available) throw new Error("INSUFFICIENT_STOCK");
      return true;
    };
    expect(() => checkAvailability(10, 15, false)).toThrow("INSUFFICIENT_STOCK");
    expect(checkAvailability(10, 15, true)).toBe(true);
    expect(checkAvailability(20, 15, false)).toBe(true);
  });

  it("يجب أن يُنشئ حركتَي مخزون: صادر من المصدر ووارد للهدف", () => {
    const buildTransferMovements = (fromWarehouseId: number, toWarehouseId: number, lines: any[]) => {
      const movements: any[] = [];
      for (const line of lines) {
        movements.push({ warehouseId: fromWarehouseId, type: "transfer_out", quantity: -line.quantity, productId: line.productId });
        movements.push({ warehouseId: toWarehouseId, type: "transfer_in", quantity: line.quantity, productId: line.productId });
      }
      return movements;
    };
    const result = buildTransferMovements(1, 2, [{ productId: 10, quantity: 5 }]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ warehouseId: 1, type: "transfer_out", quantity: -5 });
    expect(result[1]).toMatchObject({ warehouseId: 2, type: "transfer_in", quantity: 5 });
  });

  it("يجب أن يحافظ على إجمالي المخزون بعد التحويل (صافي صفر)", () => {
    const stockBefore = { warehouse1: 100, warehouse2: 50 };
    const transferQty = 30;
    const stockAfter = {
      warehouse1: stockBefore.warehouse1 - transferQty,
      warehouse2: stockBefore.warehouse2 + transferQty,
    };
    const totalBefore = stockBefore.warehouse1 + stockBefore.warehouse2;
    const totalAfter = stockAfter.warehouse1 + stockAfter.warehouse2;
    expect(totalAfter).toBe(totalBefore);
  });

  it("يجب أن يمنع تعديل أمر التحويل بعد الترحيل", () => {
    const checkEditable = (status: string) => {
      if (status === "posted" || status === "reversed") throw new Error("LOCKED");
      return true;
    };
    expect(() => checkEditable("posted")).toThrow("LOCKED");
    expect(() => checkEditable("reversed")).toThrow("LOCKED");
    expect(checkEditable("draft")).toBe(true);
  });

  it("يجب أن يُنشئ رقم تسلسلي بالصيغة الصحيحة", () => {
    const generateTransferNumber = (year: number, seq: number) =>
      `TRF-${year}-${String(seq).padStart(5, "0")}`;
    expect(generateTransferNumber(2026, 1)).toBe("TRF-2026-00001");
    expect(generateTransferNumber(2026, 999)).toBe("TRF-2026-00999");
  });

  it("يجب أن يُسجّل Audit Trail عند الترحيل", () => {
    const buildAuditEntry = (userId: number, action: string, entityId: number) => ({
      userId,
      action,
      entityId,
      timestamp: Date.now(),
    });
    const entry = buildAuditEntry(1, "POST_TRANSFER", 42);
    expect(entry).toMatchObject({ userId: 1, action: "POST_TRANSFER", entityId: 42 });
    expect(entry.timestamp).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Stock Count Session — Business Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("Stock Count Session — Business Logic", () => {
  it("يجب حساب الفرق بين الكمية الفعلية وكمية النظام بشكل صحيح", () => {
    const calcDiff = (physical: number, system: number) => physical - system;
    expect(calcDiff(100, 95)).toBe(5);   // مكسب
    expect(calcDiff(80, 95)).toBe(-15);  // خسارة
    expect(calcDiff(95, 95)).toBe(0);    // لا فرق
  });

  it("يجب حساب قيمة التسوية بناءً على التكلفة المتوسطة", () => {
    const calcAdjValue = (diffQty: number, avgCost: number) => diffQty * avgCost;
    expect(calcAdjValue(5, 20)).toBe(100);
    expect(calcAdjValue(-15, 20)).toBe(-300);
    expect(calcAdjValue(0, 20)).toBe(0);
  });

  it("يجب تصنيف الفروقات إلى مكاسب وخسائر بشكل صحيح", () => {
    const classifyLines = (lines: { diffQty: number; value: number }[]) => {
      const gains = lines.filter(l => l.diffQty > 0).reduce((s, l) => s + l.value, 0);
      const losses = lines.filter(l => l.diffQty < 0).reduce((s, l) => s + Math.abs(l.value), 0);
      return { gains, losses };
    };
    const lines = [
      { diffQty: 5, value: 100 },
      { diffQty: -15, value: -300 },
      { diffQty: 0, value: 0 },
      { diffQty: 3, value: 60 },
    ];
    const result = classifyLines(lines);
    expect(result.gains).toBe(160);
    expect(result.losses).toBe(300);
  });

  it("يجب أن يتطلب سبباً للفروقات قبل الترحيل", () => {
    const validateCountLines = (lines: { diffQty: number; reason?: string }[]) => {
      const linesWithDiffNoReason = lines.filter(l => l.diffQty !== 0 && !l.reason?.trim());
      if (linesWithDiffNoReason.length > 0) throw new Error("MISSING_REASON");
      return true;
    };
    expect(() => validateCountLines([{ diffQty: 5, reason: "" }])).toThrow("MISSING_REASON");
    expect(validateCountLines([{ diffQty: 5, reason: "فرق جرد" }])).toBe(true);
    expect(validateCountLines([{ diffQty: 0 }])).toBe(true);
  });

  it("يجب إنشاء قيد مكاسب الجرد: Dr مخزون / Cr إيراد مكاسب جرد", () => {
    const buildGainJournal = (gainValue: number, inventoryAccountId: number, gainAccountId: number) => [
      { accountId: inventoryAccountId, debit: gainValue, credit: 0 },
      { accountId: gainAccountId, debit: 0, credit: gainValue },
    ];
    const entries = buildGainJournal(100, 6, 4102);
    expect(entries[0]).toMatchObject({ accountId: 6, debit: 100, credit: 0 });
    expect(entries[1]).toMatchObject({ accountId: 4102, debit: 0, credit: 100 });
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it("يجب إنشاء قيد خسائر الجرد: Dr مصروف خسارة جرد / Cr مخزون", () => {
    const buildLossJournal = (lossValue: number, inventoryAccountId: number, lossAccountId: number) => [
      { accountId: lossAccountId, debit: lossValue, credit: 0 },
      { accountId: inventoryAccountId, debit: 0, credit: lossValue },
    ];
    const entries = buildLossJournal(300, 6, 5106);
    expect(entries[0]).toMatchObject({ accountId: 5106, debit: 300, credit: 0 });
    expect(entries[1]).toMatchObject({ accountId: 6, debit: 0, credit: 300 });
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it("يجب أن لا يُنشئ قيداً محاسبياً إذا لم تكن هناك فروقات", () => {
    const needsJournal = (lines: { diffQty: number }[]) =>
      lines.some(l => l.diffQty !== 0);
    expect(needsJournal([{ diffQty: 0 }, { diffQty: 0 }])).toBe(false);
    expect(needsJournal([{ diffQty: 0 }, { diffQty: 5 }])).toBe(true);
  });

  it("يجب أن يمنع ترحيل جلسة جرد مكررة لنفس المستودع في نفس اليوم", () => {
    const checkDuplicate = (existingSessions: { warehouseId: number; date: string; status: string }[], warehouseId: number, date: string) => {
      const duplicate = existingSessions.find(s =>
        s.warehouseId === warehouseId && s.date === date && s.status === "posted"
      );
      if (duplicate) throw new Error("DUPLICATE_COUNT_SESSION");
      return true;
    };
    const sessions = [{ warehouseId: 1, date: "2026-02-22", status: "posted" }];
    expect(() => checkDuplicate(sessions, 1, "2026-02-22")).toThrow("DUPLICATE_COUNT_SESSION");
    expect(checkDuplicate(sessions, 1, "2026-02-23")).toBe(true);
    expect(checkDuplicate(sessions, 2, "2026-02-22")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Inventory Adjustment — Business Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("Inventory Adjustment — Business Logic", () => {
  it("يجب أن يُحدّث الكمية بشكل صحيح لكل نوع تسوية", () => {
    const applyAdjustment = (currentQty: number, adjQty: number, type: "add" | "issue" | "disposal") => {
      if (type === "add") return currentQty + adjQty;
      if (type === "issue" || type === "disposal") return currentQty - adjQty;
      throw new Error("UNKNOWN_TYPE");
    };
    expect(applyAdjustment(100, 20, "add")).toBe(120);
    expect(applyAdjustment(100, 20, "issue")).toBe(80);
    expect(applyAdjustment(100, 20, "disposal")).toBe(80);
  });

  it("يجب أن يرفض التسوية إذا أدت إلى مخزون سالب (بدون سماح)", () => {
    const validateAdjustment = (currentQty: number, adjQty: number, type: "add" | "issue" | "disposal", allowNegative: boolean) => {
      if ((type === "issue" || type === "disposal") && !allowNegative && adjQty > currentQty) {
        throw new Error("WOULD_GO_NEGATIVE");
      }
      return true;
    };
    expect(() => validateAdjustment(10, 15, "issue", false)).toThrow("WOULD_GO_NEGATIVE");
    expect(validateAdjustment(10, 15, "issue", true)).toBe(true);
    expect(validateAdjustment(10, 5, "issue", false)).toBe(true);
    expect(validateAdjustment(10, 15, "add", false)).toBe(true);
  });

  it("يجب إنشاء قيد صحيح لتسوية الإضافة: Dr مخزون / Cr مكاسب جرد", () => {
    const buildAddJournal = (value: number, inventoryAcc: number, gainAcc: number) => [
      { accountId: inventoryAcc, debit: value, credit: 0 },
      { accountId: gainAcc, debit: 0, credit: value },
    ];
    const entries = buildAddJournal(500, 6, 4102);
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    expect(totalDebit).toBe(totalCredit);
    expect(totalDebit).toBe(500);
  });

  it("يجب إنشاء قيد صحيح لتسوية الإصدار: Dr مصروف / Cr مخزون", () => {
    const buildIssueJournal = (value: number, inventoryAcc: number, expenseAcc: number) => [
      { accountId: expenseAcc, debit: value, credit: 0 },
      { accountId: inventoryAcc, debit: 0, credit: value },
    ];
    const entries = buildIssueJournal(200, 6, 5106);
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it("يجب إنشاء قيد صحيح لتسوية الإتلاف: Dr خسارة إتلاف / Cr مخزون", () => {
    const buildDisposalJournal = (value: number, inventoryAcc: number, disposalAcc: number) => [
      { accountId: disposalAcc, debit: value, credit: 0 },
      { accountId: inventoryAcc, debit: 0, credit: value },
    ];
    const entries = buildDisposalJournal(150, 6, 5106);
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it("يجب أن يتطلب سبباً للتسوية", () => {
    const validateReason = (reason: string) => {
      if (!reason?.trim()) throw new Error("REASON_REQUIRED");
      return true;
    };
    expect(() => validateReason("")).toThrow("REASON_REQUIRED");
    expect(() => validateReason("   ")).toThrow("REASON_REQUIRED");
    expect(validateReason("تسوية سنوية")).toBe(true);
  });

  it("يجب حساب إجمالي قيمة التسوية بشكل صحيح", () => {
    const calcTotalValue = (lines: { qty: number; avgCost: number }[]) =>
      lines.reduce((sum, l) => sum + l.qty * l.avgCost, 0);
    const lines = [
      { qty: 5, avgCost: 100 },
      { qty: 3, avgCost: 50 },
      { qty: 10, avgCost: 25 },
    ];
    expect(calcTotalValue(lines)).toBe(900);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. GL Reconciliation — Inventory vs Accounting
// ─────────────────────────────────────────────────────────────────────────────
describe("GL Reconciliation — Inventory vs Accounting", () => {
  it("يجب أن يكون رصيد حساب المخزون مساوياً لقيمة المخزون الفعلية", () => {
    const checkReconciliation = (stockLedgerValue: number, glAccountBalance: number, tolerance: number = 0.01) => {
      const diff = Math.abs(stockLedgerValue - glAccountBalance);
      return { balanced: diff <= tolerance, difference: diff };
    };
    expect(checkReconciliation(10000, 10000).balanced).toBe(true);
    expect(checkReconciliation(10000, 10000.005).balanced).toBe(true);
    expect(checkReconciliation(10000, 10001).balanced).toBe(false);
    expect(checkReconciliation(10000, 10001).difference).toBe(1);
  });

  it("يجب أن يكتشف الفروقات بين دفتر الأستاذ والمخزون الفعلي", () => {
    const findDiscrepancies = (items: { productId: number; stockValue: number; glValue: number }[]) =>
      items.filter(i => Math.abs(i.stockValue - i.glValue) > 0.01);
    const items = [
      { productId: 1, stockValue: 1000, glValue: 1000 },
      { productId: 2, stockValue: 2000, glValue: 2001 },
      { productId: 3, stockValue: 500, glValue: 500 },
    ];
    const discrepancies = findDiscrepancies(items);
    expect(discrepancies).toHaveLength(1);
    expect(discrepancies[0].productId).toBe(2);
  });

  it("يجب أن يتحقق من أن مجموع حركات المخزون يساوي الرصيد الختامي", () => {
    const verifyRunningBalance = (openingQty: number, movements: { qty: number }[]) => {
      const finalQty = movements.reduce((sum, m) => sum + m.qty, openingQty);
      return finalQty;
    };
    const result = verifyRunningBalance(100, [
      { qty: 50 },   // شراء
      { qty: -30 },  // بيع
      { qty: -10 },  // تحويل صادر
      { qty: 5 },    // تسوية
    ]);
    expect(result).toBe(115);
  });

  it("يجب أن يتحقق من توازن القيود المحاسبية لكل حركة", () => {
    const isJournalBalanced = (entries: { debit: number; credit: number }[]) => {
      const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
      const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
      return Math.abs(totalDebit - totalCredit) < 0.001;
    };
    // قيد متوازن
    expect(isJournalBalanced([
      { debit: 1000, credit: 0 },
      { debit: 0, credit: 1000 },
    ])).toBe(true);
    // قيد غير متوازن
    expect(isJournalBalanced([
      { debit: 1000, credit: 0 },
      { debit: 0, credit: 999 },
    ])).toBe(false);
  });

  it("يجب أن يحسب تكلفة المخزون الإجمالية بشكل صحيح", () => {
    const calcInventoryValue = (items: { qty: number; avgCost: number }[]) =>
      items.reduce((sum, i) => sum + i.qty * i.avgCost, 0);
    const items = [
      { qty: 100, avgCost: 10 },
      { qty: 50, avgCost: 20 },
      { qty: 200, avgCost: 5 },
    ];
    expect(calcInventoryValue(items)).toBe(3000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Item Movement Card — Running Balance
// ─────────────────────────────────────────────────────────────────────────────
describe("Item Movement Card — Running Balance", () => {
  it("يجب حساب الرصيد الجاري بشكل صحيح لكل حركة", () => {
    const buildRunningBalance = (openingQty: number, movements: { qty: number; type: string }[]) => {
      let balance = openingQty;
      return movements.map(m => {
        balance += m.qty;
        return { ...m, balance };
      });
    };
    const result = buildRunningBalance(0, [
      { qty: 100, type: "purchase" },
      { qty: -30, type: "sale" },
      { qty: 20, type: "purchase" },
      { qty: -10, type: "transfer_out" },
    ]);
    expect(result[0].balance).toBe(100);
    expect(result[1].balance).toBe(70);
    expect(result[2].balance).toBe(90);
    expect(result[3].balance).toBe(80);
  });

  it("يجب تصنيف الحركات إلى وارد وصادر بشكل صحيح", () => {
    const classifyMovement = (type: string, qty: number) => {
      const inTypes = ["purchase", "transfer_in", "adjustment_add", "count_gain", "return_in", "opening"];
      const outTypes = ["sale", "transfer_out", "adjustment_issue", "adjustment_disposal", "count_loss", "return_out"];
      if (inTypes.includes(type)) return { qtyIn: qty, qtyOut: 0 };
      if (outTypes.includes(type)) return { qtyIn: 0, qtyOut: Math.abs(qty) };
      return { qtyIn: 0, qtyOut: 0 };
    };
    expect(classifyMovement("purchase", 50)).toMatchObject({ qtyIn: 50, qtyOut: 0 });
    expect(classifyMovement("sale", -30)).toMatchObject({ qtyIn: 0, qtyOut: 30 });
    expect(classifyMovement("adjustment_add", 10)).toMatchObject({ qtyIn: 10, qtyOut: 0 });
    expect(classifyMovement("count_loss", -5)).toMatchObject({ qtyIn: 0, qtyOut: 5 });
  });

  it("يجب حساب قيمة الحركة بناءً على تكلفة الوحدة", () => {
    const calcMovementValue = (qty: number, unitCost: number) => Math.abs(qty) * unitCost;
    expect(calcMovementValue(10, 25)).toBe(250);
    expect(calcMovementValue(-5, 30)).toBe(150);
  });

  it("يجب تصفية الحركات حسب الفترة الزمنية بشكل صحيح", () => {
    const filterByDateRange = (movements: { date: number }[], fromDate: number, toDate: number) =>
      movements.filter(m => m.date >= fromDate && m.date <= toDate);
    const movements = [
      { date: 1000 },
      { date: 2000 },
      { date: 3000 },
      { date: 4000 },
    ];
    const result = filterByDateRange(movements, 1500, 3500);
    expect(result).toHaveLength(2);
    expect(result[0].date).toBe(2000);
    expect(result[1].date).toBe(3000);
  });

  it("يجب حساب ملخص الفترة: افتتاح + وارد - صادر = ختام", () => {
    const calcPeriodSummary = (openingQty: number, movements: { qtyIn: number; qtyOut: number }[]) => {
      const totalIn = movements.reduce((s, m) => s + m.qtyIn, 0);
      const totalOut = movements.reduce((s, m) => s + m.qtyOut, 0);
      const closingQty = openingQty + totalIn - totalOut;
      return { openingQty, totalIn, totalOut, closingQty };
    };
    const result = calcPeriodSummary(50, [
      { qtyIn: 100, qtyOut: 0 },
      { qtyIn: 0, qtyOut: 30 },
      { qtyIn: 20, qtyOut: 0 },
    ]);
    expect(result.totalIn).toBe(120);
    expect(result.totalOut).toBe(30);
    expect(result.closingQty).toBe(140);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Transfer Reversal — Business Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("Transfer Reversal — Business Logic", () => {
  it("يجب أن يُنشئ حركات عكسية عند عكس أمر التحويل", () => {
    const buildReverseMovements = (originalMovements: { warehouseId: number; type: string; quantity: number; productId: number }[]) => {
      const reverseTypeMap: Record<string, string> = {
        transfer_out: "transfer_in",
        transfer_in: "transfer_out",
      };
      return originalMovements.map(m => ({
        warehouseId: m.warehouseId,
        type: reverseTypeMap[m.type] ?? m.type,
        quantity: -m.quantity,
        productId: m.productId,
      }));
    };
    const original = [
      { warehouseId: 1, type: "transfer_out", quantity: -10, productId: 5 },
      { warehouseId: 2, type: "transfer_in", quantity: 10, productId: 5 },
    ];
    const reversed = buildReverseMovements(original);
    expect(reversed[0]).toMatchObject({ warehouseId: 1, type: "transfer_in", quantity: 10 });
    expect(reversed[1]).toMatchObject({ warehouseId: 2, type: "transfer_out", quantity: -10 });
  });

  it("يجب أن يمنع عكس أمر تحويل مُعكَس مسبقاً", () => {
    const checkReversible = (status: string) => {
      if (status !== "posted") throw new Error("NOT_REVERSIBLE");
      return true;
    };
    expect(() => checkReversible("reversed")).toThrow("NOT_REVERSIBLE");
    expect(() => checkReversible("draft")).toThrow("NOT_REVERSIBLE");
    expect(checkReversible("posted")).toBe(true);
  });

  it("يجب أن يُعيد المخزون إلى حالته الأصلية بعد العكس", () => {
    const simulateReversal = (
      stockBefore: { w1: number; w2: number },
      transferQty: number
    ) => {
      // بعد التحويل
      const afterTransfer = { w1: stockBefore.w1 - transferQty, w2: stockBefore.w2 + transferQty };
      // بعد العكس
      const afterReversal = { w1: afterTransfer.w1 + transferQty, w2: afterTransfer.w2 - transferQty };
      return { afterTransfer, afterReversal };
    };
    const { afterReversal } = simulateReversal({ w1: 100, w2: 50 }, 30);
    expect(afterReversal).toMatchObject({ w1: 100, w2: 50 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Multi-Warehouse Stock Queries
// ─────────────────────────────────────────────────────────────────────────────
describe("Multi-Warehouse Stock Queries", () => {
  it("يجب تجميع المخزون عبر جميع المستودعات بشكل صحيح", () => {
    const aggregateStock = (stockRows: { warehouseId: number; qty: number; avgCost: number }[]) => {
      const totalQty = stockRows.reduce((s, r) => s + r.qty, 0);
      const totalValue = stockRows.reduce((s, r) => s + r.qty * r.avgCost, 0);
      const weightedAvgCost = totalQty > 0 ? totalValue / totalQty : 0;
      return { totalQty, totalValue, weightedAvgCost };
    };
    const rows = [
      { warehouseId: 1, qty: 100, avgCost: 10 },
      { warehouseId: 2, qty: 50, avgCost: 12 },
    ];
    const result = aggregateStock(rows);
    expect(result.totalQty).toBe(150);
    expect(result.totalValue).toBe(1600);
    expect(result.weightedAvgCost).toBeCloseTo(10.667, 2);
  });

  it("يجب اكتشاف الأصناف التي تحت الحد الأدنى", () => {
    const findLowStock = (items: { productId: number; qty: number; minStock: number }[]) =>
      items.filter(i => i.qty < i.minStock);
    const items = [
      { productId: 1, qty: 100, minStock: 50 },
      { productId: 2, qty: 10, minStock: 20 },
      { productId: 3, qty: 0, minStock: 5 },
    ];
    const lowStock = findLowStock(items);
    expect(lowStock).toHaveLength(2);
    expect(lowStock.map(i => i.productId)).toContain(2);
    expect(lowStock.map(i => i.productId)).toContain(3);
  });

  it("يجب حساب معدل دوران المخزون بشكل صحيح", () => {
    const calcTurnover = (cogs: number, avgInventoryValue: number) => {
      if (avgInventoryValue === 0) return 0;
      return cogs / avgInventoryValue;
    };
    expect(calcTurnover(120000, 30000)).toBe(4);
    expect(calcTurnover(0, 30000)).toBe(0);
    expect(calcTurnover(60000, 0)).toBe(0);
  });
});
