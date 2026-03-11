/**
 * landing-cost-engine.ts
 * ──────────────────────────────────────────────────────────────────────────────
 * ERP Purchase Landing Cost Engine — Enterprise Mode
 *
 * Responsibilities:
 *  1. Allocate additional expenses (freight, customs, insurance, etc.) to invoice
 *     lines using AUTO (value-based) or MANUAL (user-controlled) modes.
 *  2. Compute total landed cost per line = base cost + allocated expense.
 *  3. Update Moving Average cost in products table using base-unit quantities.
 *  4. Generate balanced journal entries:
 *       - Capitalized expense  → Dr Inventory  / Cr AP (or Cash)
 *       - Non-capitalized exp  → Dr Expense Acct / Cr AP (or Cash)
 *  5. Enforce integrity: allocation totals must equal total capitalized expenses
 *     before posting is allowed.
 *  6. Full audit trail for every allocation decision.
 * ──────────────────────────────────────────────────────────────────────────────
 */

import { getDb } from "./db";
import { eq, sql } from "drizzle-orm";
import {
  purchaseInvoices,
  purchaseInvoiceLines,
  purchaseExpenseLines,
  inventory,
} from "../drizzle/schema";
import {
  createJournalEntry,
  getNextJournalNumber,
  writeAuditLog,
} from "./accounting-engine";

// ─── Account IDs (from Chart of Accounts seed) ────────────────────────────────
const ACCOUNTS = {
  INVENTORY:   6,   // 1104 - المخزون
  PAYABLES:    13,  // 2101 - ذمم دائنة - موردين
  CASH:        3,   // 1101 - الصندوق
  BANK:        4,   // 1102 - البنك
  VAT_INPUT:   90007,  // 1106 - ضريبة المدخلات القابلة للاسترداد (NOT 2102 which is VAT output/payable)
  FREIGHT_EXP: 27,  // 5105 - مصاريف شحن (non-capitalized fallback)
};

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface ExpenseLine {
  id?: number;
  expenseType: string;
  description?: string;
  amount: number;
  vatRate: number;
  vatAmount: number;
  capitalize: boolean;
  accountId?: number | null; // GL account for non-capitalized
}

export interface InvoiceLine {
  id: number;
  productId: number;
  quantity: number;           // in purchase unit
  unitCost: number;           // per purchase unit
  discountPercent: number;
  lineTotal: number;          // net after discount, before VAT
  unitConversionRatio: number; // purchase unit → base unit
  manualAllocatedAmount?: number | null; // user override in manual mode
}

export interface AllocationResult {
  lineId: number;
  productId: number;
  allocatedExpenseAmount: number;   // total allocated expense for this line
  allocatedExpensePerUnit: number;  // per BASE unit
  totalLandedCost: number;          // lineTotal + allocatedExpenseAmount
  landedCostPerBaseUnit: number;    // effective cost per base unit
  baseQty: number;
}

export interface LandingCostResult {
  allocations: AllocationResult[];
  totalCapitalizedExpenses: number;
  totalNonCapitalizedExpenses: number;
  totalExpenseVat: number;
  allocationMode: "auto" | "manual";
  isBalanced: boolean;
  imbalanceAmount: number;
}

// ─── Core Allocation Engine ────────────────────────────────────────────────────

/**
 * AUTO allocation: distribute capitalized expenses proportionally by line total.
 */
export function autoAllocateByValue(
  lines: InvoiceLine[],
  totalCapitalizedExpenses: number
): AllocationResult[] {
  if (lines.length === 0) return [];
  if (totalCapitalizedExpenses <= 0) {
    return lines.map(l => ({
      lineId: l.id,
      productId: l.productId,
      allocatedExpenseAmount: 0,
      allocatedExpensePerUnit: 0,
      totalLandedCost: l.lineTotal,
      landedCostPerBaseUnit: l.unitCost * (1 - l.discountPercent / 100),
      baseQty: l.quantity * l.unitConversionRatio,
    }));
  }

  const totalValue = lines.reduce((s, l) => s + l.lineTotal, 0);

  return lines.map(l => {
    const baseQty = l.quantity * l.unitConversionRatio;
    const allocatedExpenseAmount =
      totalValue > 0
        ? (l.lineTotal / totalValue) * totalCapitalizedExpenses
        : totalCapitalizedExpenses / lines.length;

    const totalLandedCost = l.lineTotal + allocatedExpenseAmount;
    const allocatedExpensePerUnit = baseQty > 0 ? allocatedExpenseAmount / baseQty : 0;
    const unitCostAfterDiscount = l.unitCost * (1 - l.discountPercent / 100);
    const landedCostPerBaseUnit = unitCostAfterDiscount / l.unitConversionRatio + allocatedExpensePerUnit;

    return {
      lineId: l.id,
      productId: l.productId,
      allocatedExpenseAmount,
      allocatedExpensePerUnit,
      totalLandedCost,
      landedCostPerBaseUnit,
      baseQty,
    };
  });
}

/**
 * MANUAL allocation: use user-provided amounts (manualAllocatedAmount).
 * Validates that sum equals totalCapitalizedExpenses.
 */
export function manualAllocate(
  lines: InvoiceLine[],
  totalCapitalizedExpenses: number
): { results: AllocationResult[]; isBalanced: boolean; imbalanceAmount: number } {
  const results: AllocationResult[] = lines.map(l => {
    const baseQty = l.quantity * l.unitConversionRatio;
    const allocatedExpenseAmount = l.manualAllocatedAmount ?? 0;
    const totalLandedCost = l.lineTotal + allocatedExpenseAmount;
    const allocatedExpensePerUnit = baseQty > 0 ? allocatedExpenseAmount / baseQty : 0;
    const unitCostAfterDiscount = l.unitCost * (1 - l.discountPercent / 100);
    const landedCostPerBaseUnit = unitCostAfterDiscount / l.unitConversionRatio + allocatedExpensePerUnit;

    return {
      lineId: l.id,
      productId: l.productId,
      allocatedExpenseAmount,
      allocatedExpensePerUnit,
      totalLandedCost,
      landedCostPerBaseUnit,
      baseQty,
    };
  });

  const allocatedSum = results.reduce((s, r) => s + r.allocatedExpenseAmount, 0);
  const imbalanceAmount = Math.abs(allocatedSum - totalCapitalizedExpenses);
  const isBalanced = imbalanceAmount < 0.01; // tolerance: 1 halala

  return { results, isBalanced, imbalanceAmount };
}

/**
 * Main allocation function: chooses AUTO or MANUAL based on mode.
 */
export function computeAllocation(
  lines: InvoiceLine[],
  expenses: ExpenseLine[],
  mode: "auto" | "manual"
): LandingCostResult {
  const capitalizedExpenses = expenses.filter(e => e.capitalize);
  const nonCapitalizedExpenses = expenses.filter(e => !e.capitalize);

  const totalCapitalizedExpenses = capitalizedExpenses.reduce((s, e) => s + e.amount, 0);
  const totalNonCapitalizedExpenses = nonCapitalizedExpenses.reduce((s, e) => s + e.amount, 0);
  const totalExpenseVat = expenses.reduce((s, e) => s + e.vatAmount, 0);

  let allocations: AllocationResult[];
  let isBalanced = true;
  let imbalanceAmount = 0;

  if (mode === "manual") {
    const manualResult = manualAllocate(lines, totalCapitalizedExpenses);
    allocations = manualResult.results;
    isBalanced = manualResult.isBalanced;
    imbalanceAmount = manualResult.imbalanceAmount;
  } else {
    allocations = autoAllocateByValue(lines, totalCapitalizedExpenses);
  }

  return {
    allocations,
    totalCapitalizedExpenses,
    totalNonCapitalizedExpenses,
    totalExpenseVat,
    allocationMode: mode,
    isBalanced,
    imbalanceAmount,
  };
}

// ─── Moving Average Update ─────────────────────────────────────────────────────

/**
 * Update Moving Average cost for a product after receiving stock.
 * Uses base-unit quantities throughout.
 */
export async function updateMovingAverage(
  productId: number,
  receivedBaseQty: number,
  landedCostPerBaseUnit: number
): Promise<{ oldAvg: number; newAvg: number; oldQty: number; newQty: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Use inventory table (per warehouse) — we use warehouseId=1 (main) for moving average
  // The moving average is stored in inventory.avgCost and quantity in inventory.quantity
  const [inv] = await db
    .select({ avgCost: inventory.avgCost, quantity: inventory.quantity })
    .from(inventory)
    .where(eq(inventory.productId, productId))
    .limit(1);

  const oldAvg = parseFloat(inv?.avgCost ?? "0");
  const oldQty = parseFloat(inv?.quantity ?? "0");
  const newQty = oldQty + receivedBaseQty;

  let newAvg: number;
  if (newQty <= 0) {
    newAvg = landedCostPerBaseUnit;
  } else {
    newAvg = (oldAvg * oldQty + landedCostPerBaseUnit * receivedBaseQty) / newQty;
  }

  if (inv) {
    // Update existing inventory record
    await db
      .update(inventory)
      .set({
        avgCost: String(newAvg.toFixed(6)),
        quantity: String(newQty.toFixed(4)),
      })
      .where(eq(inventory.productId, productId));
  }

  return { oldAvg, newAvg, oldQty, newQty };
}

// ─── Accounting Posting ────────────────────────────────────────────────────────

export interface LandingCostPostingInput {
  invoiceId: number;
  invoiceNumber: string;
  supplierId: number;
  paymentMethod: string;
  allocations: AllocationResult[];
  expenses: ExpenseLine[];
  totalCapitalizedExpenses: number;
  totalNonCapitalizedExpenses: number;
  totalExpenseVat: number;
  subtotal: number;
  linesVatTotal: number;
  createdBy?: number;
}

/**
 * Generate balanced journal entries for a purchase invoice with landing costs.
 *
 * Structure:
 *   Dr Inventory (subtotal + capitalized expenses)
 *   Dr Expense Accounts (non-capitalized expenses)
 *   Dr VAT Input (lines VAT + expense VAT)
 *   Cr AP / Cash / Bank (total payable)
 */
export async function postLandingCostJournalEntry(
  input: LandingCostPostingInput
): Promise<number> {
  const entryNumber = await getNextJournalNumber("PUR");
  const isCash = input.paymentMethod === "cash" || input.paymentMethod === "card";
  const isBank = input.paymentMethod === "bank" || input.paymentMethod === "transfer";
  const creditAccountId = isCash ? ACCOUNTS.CASH : isBank ? ACCOUNTS.BANK : ACCOUNTS.PAYABLES;

  const lines = [];

  // ── Debit: Inventory (lines subtotal + capitalized expenses) ──────────────
  const inventoryDebit = input.subtotal + input.totalCapitalizedExpenses;
  if (inventoryDebit > 0) {
    lines.push({
      accountId: ACCOUNTS.INVENTORY,
      description: `استلام بضاعة + مصاريف مرسملة - فاتورة ${input.invoiceNumber}`,
      debit: inventoryDebit,
      credit: 0,
    });
  }

  // ── Debit: Non-Capitalized Expense Accounts ───────────────────────────────
  const nonCapExpenses = input.expenses.filter(e => !e.capitalize);
  for (const exp of nonCapExpenses) {
    if (exp.amount > 0) {
      lines.push({
        accountId: exp.accountId ?? ACCOUNTS.FREIGHT_EXP,
        description: `${exp.expenseType} - ${exp.description ?? ""} - فاتورة ${input.invoiceNumber}`,
        debit: exp.amount,
        credit: 0,
      });
    }
  }

  // ── Debit: VAT Input (lines + expenses) ──────────────────────────────────
  const totalVat = input.linesVatTotal + input.totalExpenseVat;
  if (totalVat > 0) {
    lines.push({
      accountId: ACCOUNTS.VAT_INPUT,
      description: `ضريبة القيمة المضافة على المشتريات والمصاريف - ${input.invoiceNumber}`,
      debit: totalVat,
      credit: 0,
    });
  }

  // ── Credit: AP / Cash / Bank ──────────────────────────────────────────────
  const totalCredit =
    input.subtotal +
    input.totalCapitalizedExpenses +
    input.totalNonCapitalizedExpenses +
    totalVat;

  lines.push({
    accountId: creditAccountId,
    description: isCash
      ? `دفع نقدي - فاتورة مشتريات ${input.invoiceNumber}`
      : `ذمم دائنة - موردين - فاتورة مشتريات ${input.invoiceNumber}`,
    debit: 0,
    credit: totalCredit,
    partyType: "supplier" as const,
    partyId: input.supplierId,
  });

  return createJournalEntry({
    entryNumber,
    description: `ترحيل فاتورة مشتريات مع تكاليف الإنزال ${input.invoiceNumber}`,
    referenceType: "purchase_invoice",
    referenceId: input.invoiceId,
    lines,
    createdBy: input.createdBy,
    autoPost: true,
  });
}

// ─── Full Posting Orchestrator ─────────────────────────────────────────────────

export interface PostPurchaseWithLandingCostInput {
  invoiceId: number;
  invoiceNumber: string;
  supplierId: number;
  warehouseId: number;
  paymentMethod: string;
  allocationMode: "auto" | "manual";
  lines: InvoiceLine[];
  expenses: ExpenseLine[];
  subtotal: number;
  linesVatTotal: number;
  createdBy?: number;
}

export interface PostPurchaseResult {
  journalEntryId: number;
  allocationResult: LandingCostResult;
  movingAverageUpdates: Array<{
    productId: number;
    oldAvg: number;
    newAvg: number;
    oldQty: number;
    newQty: number;
  }>;
  costSnapshots: Array<{ lineId: number; costSnapshot: number }>;
}

/**
 * Full orchestration:
 * 1. Compute allocation (auto or manual)
 * 2. Validate balance (throw if manual and imbalanced)
 * 3. Update Moving Average for each stock line
 * 4. Save cost snapshots and allocated expense amounts to DB
 * 5. Post journal entry
 * 6. Write audit log
 */
export async function postPurchaseWithLandingCost(
  input: PostPurchaseWithLandingCostInput
): Promise<PostPurchaseResult> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 1. Compute allocation
  const allocationResult = computeAllocation(input.lines, input.expenses, input.allocationMode);

  // 2. Validate balance
  if (!allocationResult.isBalanced) {
    throw new Error(
      `عدم توازن التخصيص اليدوي: الفرق = ${allocationResult.imbalanceAmount.toFixed(2)} ريال. ` +
      `يجب أن يساوي مجموع المبالغ المخصصة إجمالي المصاريف المرسملة (${allocationResult.totalCapitalizedExpenses.toFixed(2)} ريال).`
    );
  }

  // 3. Update Moving Average + save cost snapshots
  const movingAverageUpdates = [];
  const costSnapshots = [];

  for (const alloc of allocationResult.allocations) {
    // Update moving average
    const maUpdate = await updateMovingAverage(
      alloc.productId,
      alloc.baseQty,
      alloc.landedCostPerBaseUnit
    );
    movingAverageUpdates.push({ productId: alloc.productId, ...maUpdate });

    // 4. Save allocation data to purchase_invoice_lines
    await db
      .update(purchaseInvoiceLines)
      .set({
        allocatedExpenses: String(alloc.allocatedExpenseAmount.toFixed(4)),
        allocatedExpensePerUnit: String(alloc.allocatedExpensePerUnit.toFixed(6)),
        costSnapshot: String(alloc.landedCostPerBaseUnit.toFixed(4)),
      })
      .where(eq(purchaseInvoiceLines.id, alloc.lineId));

    costSnapshots.push({
      lineId: alloc.lineId,
      costSnapshot: alloc.landedCostPerBaseUnit,
    });
  }

  // 5. Post journal entry
  const journalEntryId = await postLandingCostJournalEntry({
    invoiceId: input.invoiceId,
    invoiceNumber: input.invoiceNumber,
    supplierId: input.supplierId,
    paymentMethod: input.paymentMethod,
    allocations: allocationResult.allocations,
    expenses: input.expenses,
    totalCapitalizedExpenses: allocationResult.totalCapitalizedExpenses,
    totalNonCapitalizedExpenses: allocationResult.totalNonCapitalizedExpenses,
    totalExpenseVat: allocationResult.totalExpenseVat,
    subtotal: input.subtotal,
    linesVatTotal: input.linesVatTotal,
    createdBy: input.createdBy,
  });

  // 6. Update invoice allocationMode
  await db
    .update(purchaseInvoices)
    .set({ allocationMode: input.allocationMode })
    .where(eq(purchaseInvoices.id, input.invoiceId));

  // 7. Audit log
  await writeAuditLog({
    userId: input.createdBy ?? 0,
    action: "POST_PURCHASE_LANDING_COST",
    tableName: "purchase_invoices",
    recordId: input.invoiceId,
    newValues: {
      allocationMode: input.allocationMode,
      totalCapitalizedExpenses: allocationResult.totalCapitalizedExpenses,
      totalNonCapitalizedExpenses: allocationResult.totalNonCapitalizedExpenses,
      journalEntryId,
      allocations: allocationResult.allocations.map(a => ({
        lineId: a.lineId,
        productId: a.productId,
        allocatedExpenseAmount: a.allocatedExpenseAmount,
        landedCostPerBaseUnit: a.landedCostPerBaseUnit,
      })),
    },
  });

  return {
    journalEntryId,
    allocationResult,
    movingAverageUpdates,
    costSnapshots,
  };
}

// ─── Reversal Support ──────────────────────────────────────────────────────────

/**
 * Reverse Moving Average update when reversing a purchase invoice.
 * Subtracts the received quantity and reverts the weighted average.
 */
export async function reverseMovingAverage(
  productId: number,
  reversedBaseQty: number,
  reversedLandedCostPerUnit: number
): Promise<{ oldAvg: number; newAvg: number; oldQty: number; newQty: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [inv] = await db
    .select({ avgCost: inventory.avgCost, quantity: inventory.quantity })
    .from(inventory)
    .where(eq(inventory.productId, productId))
    .limit(1);

  const oldAvg = parseFloat(inv?.avgCost ?? "0");
  const oldQty = parseFloat(inv?.quantity ?? "0");
  const newQty = oldQty - reversedBaseQty;

  let newAvg: number;
  if (newQty <= 0) {
    newAvg = 0;
  } else {
    const oldTotalValue = oldAvg * oldQty;
    const reversedValue = reversedLandedCostPerUnit * reversedBaseQty;
    newAvg = (oldTotalValue - reversedValue) / newQty;
    if (newAvg < 0) newAvg = 0;
  }

  if (inv) {
    await db
      .update(inventory)
      .set({
        avgCost: String(newAvg.toFixed(6)),
        quantity: String(Math.max(0, newQty).toFixed(4)),
      })
      .where(eq(inventory.productId, productId));
  }

  return { oldAvg, newAvg, oldQty, newQty };
}

// ─── Utility: Validate Manual Allocation ──────────────────────────────────────

export function validateManualAllocation(
  lines: Array<{ manualAllocatedAmount?: number | null }>,
  totalCapitalizedExpenses: number
): { isValid: boolean; sum: number; diff: number } {
  const sum = lines.reduce((s, l) => s + (l.manualAllocatedAmount ?? 0), 0);
  const diff = Math.abs(sum - totalCapitalizedExpenses);
  return { isValid: diff < 0.01, sum, diff };
}

// ─── Utility: Recalculate Percentages from Amounts ────────────────────────────

export function calcAllocationPercentages(
  lines: Array<{ manualAllocatedAmount?: number | null }>,
  totalCapitalizedExpenses: number
): number[] {
  if (totalCapitalizedExpenses <= 0) return lines.map(() => 0);
  return lines.map(l => ((l.manualAllocatedAmount ?? 0) / totalCapitalizedExpenses) * 100);
}
