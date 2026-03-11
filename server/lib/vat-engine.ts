/**
 * VAT Engine — Saudi Arabia ZATCA-compliant
 * Supports: Standard (15%), Zero-rated, Exempt, Out-of-scope
 * Handles: Per-line VAT calculation, GL posting, VAT validation, VAT Net
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ─── Types ────────────────────────────────────────────────────────────────────

export type VatType = "standard" | "zero" | "exempt" | "out_of_scope";

export interface VatLineInput {
  lineTotal: number;       // line total before VAT (net amount)
  vatType: VatType;
  vatRate?: number;        // override rate (default 15 for standard)
}

export interface VatLineResult {
  netAmount: number;
  vatRate: number;
  vatAmount: number;
  grossAmount: number;     // netAmount + vatAmount
  vatType: VatType;
}

export interface VatInvoiceSummary {
  subtotal: number;        // sum of all net amounts
  vatOutput: number;       // total VAT on standard lines
  vatExempt: number;       // total of exempt lines (no VAT)
  vatZero: number;         // total of zero-rated lines
  vatOutOfScope: number;   // total of out-of-scope lines
  totalAmount: number;     // subtotal + vatOutput
}

export interface VatSettings {
  defaultVatRate: number;
  sellerName: string;
  sellerVatNumber: string;
  sellerAddress: string;
}

// ─── Core Calculation ─────────────────────────────────────────────────────────

/**
 * Calculate VAT for a single invoice line.
 * Standard: VAT = netAmount × rate / 100
 * Zero / Exempt / Out-of-scope: VAT = 0
 */
export function calculateLineVat(input: VatLineInput): VatLineResult {
  const { lineTotal, vatType, vatRate = 15 } = input;
  const net = Math.round(lineTotal * 10000) / 10000;

  let rate = 0;
  let vat = 0;

  if (vatType === "standard") {
    rate = vatRate;
    vat = Math.round(net * rate / 100 * 10000) / 10000;
  }
  // zero, exempt, out_of_scope → vat = 0, rate = 0

  return {
    netAmount: net,
    vatRate: rate,
    vatAmount: vat,
    grossAmount: Math.round((net + vat) * 10000) / 10000,
    vatType,
  };
}

/**
 * Summarise VAT across all invoice lines.
 */
export function summariseInvoiceVat(lines: VatLineResult[]): VatInvoiceSummary {
  let subtotal = 0;
  let vatOutput = 0;
  let vatExempt = 0;
  let vatZero = 0;
  let vatOutOfScope = 0;

  for (const l of lines) {
    subtotal += l.netAmount;
    if (l.vatType === "standard") vatOutput += l.vatAmount;
    else if (l.vatType === "exempt") vatExempt += l.netAmount;
    else if (l.vatType === "zero") vatZero += l.netAmount;
    else if (l.vatType === "out_of_scope") vatOutOfScope += l.netAmount;
  }

  return {
    subtotal: Math.round(subtotal * 10000) / 10000,
    vatOutput: Math.round(vatOutput * 10000) / 10000,
    vatExempt: Math.round(vatExempt * 10000) / 10000,
    vatZero: Math.round(vatZero * 10000) / 10000,
    vatOutOfScope: Math.round(vatOutOfScope * 10000) / 10000,
    totalAmount: Math.round((subtotal + vatOutput) * 10000) / 10000,
  };
}

/**
 * Validate that stored VAT totals match recalculated values.
 * Returns null if valid, error message if mismatch.
 */
export function validateVatTotals(
  stored: { vatTotal: number; totalAmount: number; subtotal: number },
  calculated: VatInvoiceSummary,
  tolerance = 0.01
): string | null {
  const vatDiff = Math.abs(stored.vatTotal - calculated.vatOutput);
  const totalDiff = Math.abs(stored.totalAmount - calculated.totalAmount);

  if (vatDiff > tolerance) {
    return `VAT mismatch: stored=${stored.vatTotal}, calculated=${calculated.vatOutput}, diff=${vatDiff}`;
  }
  if (totalDiff > tolerance) {
    return `Total mismatch: stored=${stored.totalAmount}, calculated=${calculated.totalAmount}, diff=${totalDiff}`;
  }
  return null;
}

// ─── GL Integration ───────────────────────────────────────────────────────────

/**
 * Get VAT account IDs from the chart of accounts.
 */
export async function getVatAccountIds(): Promise<{
  vatOutputId: number | null;
  vatInputId: number | null;
  vatNetId: number | null;
}> {
  const db = await getDb();
  if (!db) return { vatOutputId: null, vatInputId: null, vatNetId: null };
  const [rows] = await db.execute(sql`SELECT id, code FROM accounts WHERE code IN ('2102','2103','2104') AND isActive = 1`) as any;

  const map: Record<string, number> = {};
  for (const r of rows) map[r.code] = r.id;

  return {
    vatOutputId: map["2102"] ?? null,  // VAT Output (Cr on sales)
    vatInputId: map["2103"] ?? null,   // VAT Input  (Dr on purchases)
    vatNetId: map["2104"] ?? null,     // VAT Net Payable
  };
}

/**
 * Build GL lines for VAT on a sales invoice.
 * Dr: Accounts Receivable / Cash
 * Cr: Revenue accounts (per line)
 * Cr: VAT Output (2102)
 */
export function buildSalesVatGlLines(params: {
  vatOutput: number;
  vatOutputAccountId: number;
  arAccountId: number;
  revenueAccountId: number;
  subtotal: number;
  totalAmount: number;
  branchId: number;
}): Array<{ accountId: number; debit: number; credit: number; description: string; branchId: number }> {
  const lines = [];

  // Dr: AR / Cash — full invoice amount (subtotal + VAT)
  lines.push({
    accountId: params.arAccountId,
    debit: params.totalAmount,
    credit: 0,
    description: "مبيعات — إجمالي الفاتورة شامل الضريبة",
    branchId: params.branchId,
  });

  // Cr: Revenue — net amount (before VAT)
  lines.push({
    accountId: params.revenueAccountId,
    debit: 0,
    credit: params.subtotal,
    description: "إيراد المبيعات (صافي قبل الضريبة)",
    branchId: params.branchId,
  });

  // Cr: VAT Output — only if standard VAT > 0
  if (params.vatOutput > 0) {
    lines.push({
      accountId: params.vatOutputAccountId,
      debit: 0,
      credit: params.vatOutput,
      description: "ضريبة القيمة المضافة — مخرجات (15%)",
      branchId: params.branchId,
    });
  }

  return lines;
}

/**
 * Build GL lines for VAT on a purchase invoice.
 * Dr: Inventory / Expense
 * Dr: VAT Input (2103)
 * Cr: Accounts Payable / Cash
 */
export function buildPurchaseVatGlLines(params: {
  vatInput: number;
  vatInputAccountId: number;
  apAccountId: number;
  inventoryAccountId: number;
  subtotal: number;
  totalAmount: number;
  branchId: number;
}): Array<{ accountId: number; debit: number; credit: number; description: string; branchId: number }> {
  const lines = [];

  // Dr: Inventory — net amount
  lines.push({
    accountId: params.inventoryAccountId,
    debit: params.subtotal,
    credit: 0,
    description: "مشتريات — صافي قبل الضريبة",
    branchId: params.branchId,
  });

  // Dr: VAT Input — only if standard VAT > 0
  if (params.vatInput > 0) {
    lines.push({
      accountId: params.vatInputAccountId,
      debit: params.vatInput,
      credit: 0,
      description: "ضريبة القيمة المضافة — مدخلات (15%)",
      branchId: params.branchId,
    });
  }

  // Cr: AP — full amount
  lines.push({
    accountId: params.apAccountId,
    debit: 0,
    credit: params.totalAmount,
    description: "ذمم دائنة — إجمالي الفاتورة شامل الضريبة",
    branchId: params.branchId,
  });

  return lines;
}

// ─── VAT Net Calculation ──────────────────────────────────────────────────────

/**
 * Calculate VAT Net for a given date range.
 * VAT Net = VAT Output (sales) – VAT Input (purchases)
 * Positive = payable to ZATCA
 * Negative = refund from ZATCA
 */
export async function calculateVatNet(fromDate: string, toDate: string): Promise<{
  vatOutput: number;
  vatInput: number;
  vatNet: number;
  outputInvoiceCount: number;
  inputInvoiceCount: number;
}> {
  const db = await getDb();
  if (!db) return { vatOutput: 0, vatInput: 0, vatNet: 0, outputInvoiceCount: 0, inputInvoiceCount: 0 };

  const [salesRows] = await db.execute(sql`
    SELECT
      COALESCE(SUM(vatOutputAmount), 0) AS vatOutput,
      COUNT(*) AS cnt
    FROM sales_invoices
    WHERE status = 'posted'
      AND invoiceDate >= ${fromDate}
      AND invoiceDate <= ${toDate}
      AND type != 'return'
  `) as any;

  const [returnRows] = await db.execute(sql`
    SELECT COALESCE(SUM(vatOutputAmount), 0) AS vatReturns
    FROM sales_invoices
    WHERE status = 'posted'
      AND invoiceDate >= ${fromDate}
      AND invoiceDate <= ${toDate}
      AND type = 'return'
  `) as any;

  const [purchaseRows] = await db.execute(sql`
    SELECT
      COALESCE(SUM(vatInputAmount), 0) AS vatInput,
      COUNT(*) AS cnt
    FROM purchase_invoices
    WHERE status = 'posted'
      AND invoiceDate >= ${fromDate}
      AND invoiceDate <= ${toDate}
      AND type != 'return'
  `) as any;

  const vatOutput = Number(salesRows[0]?.vatOutput ?? 0) - Number(returnRows[0]?.vatReturns ?? 0);
  const vatInput = Number(purchaseRows[0]?.vatInput ?? 0);
  const vatNet = Math.round((vatOutput - vatInput) * 10000) / 10000;

  return {
    vatOutput: Math.round(vatOutput * 10000) / 10000,
    vatInput: Math.round(vatInput * 10000) / 10000,
    vatNet,
    outputInvoiceCount: Number(salesRows[0]?.cnt ?? 0),
    inputInvoiceCount: Number(purchaseRows[0]?.cnt ?? 0),
  };
}

// ─── Settings Helper ──────────────────────────────────────────────────────────

export async function getVatSettings(): Promise<VatSettings> {
  const db = await getDb();
  if (!db) return { defaultVatRate: 15, sellerName: 'شركة الاختبار للتجارة', sellerVatNumber: '300000000000003', sellerAddress: 'الرياض' };
  const [rows] = await db.execute(sql`
    SELECT \`key\`, value FROM settings
    WHERE \`key\` IN ('default_vat_rate','seller_name_ar','seller_vat_number','seller_address')
  `) as any;

  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  return {
    defaultVatRate: Number(map["default_vat_rate"] ?? 15),
    sellerName: map["seller_name_ar"] ?? "شركة الاختبار للتجارة",
    sellerVatNumber: map["seller_vat_number"] ?? "300000000000003",
    sellerAddress: map["seller_address"] ?? "الرياض، المملكة العربية السعودية",
  };
}
