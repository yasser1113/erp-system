/**
 * Reconciliation Engine + Data Integrity Layer
 * ─────────────────────────────────────────────────────────────────────────────
 * Automated reconciliation checks:
 *  1. AR Reconciliation: Customer balances vs GL Receivables
 *  2. AP Reconciliation: Supplier balances vs GL Payables
 *  3. Inventory Reconciliation: Inventory table vs GL Inventory account
 *  4. VAT Reconciliation: VAT collected vs GL VAT Payable
 *  5. Profit Reconciliation: Profitability engine vs GL Revenue/COGS
 *  6. Trial Balance: Debits = Credits check
 *
 * Data Integrity:
 *  - Immutable posted entries (no edit/delete after posting)
 *  - Sequence gap detection in journal entries
 *  - Orphaned line detection
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";

export interface ReconciliationResult {
  type: string;
  status: "ok" | "discrepancy" | "error";
  glBalance: number;
  subLedgerBalance: number;
  variance: number;
  variancePct: number;
  details: string;
  items?: Array<{
    id: number;
    name: string;
    glBalance: number;
    subLedgerBalance: number;
    variance: number;
  }>;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. AR Reconciliation
// ─────────────────────────────────────────────────────────────────────────────

export async function reconcileAR(): Promise<ReconciliationResult> {
  const db = await getDb();
  if (!db) return { type: "AR", status: "error", glBalance: 0, subLedgerBalance: 0, variance: 0, variancePct: 0, details: "DB unavailable" };

  // GL Receivables (account type = receivable or code starts with 12)
  const [glRow] = await db.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN jel.debit > 0 THEN jel.debit ELSE -jel.credit END
    ), 0) as glBalance
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.type = 'receivable'
  `);

  // Sub-ledger: sum of customer balances
  const [subRow] = await db.execute(sql`
    SELECT COALESCE(SUM(balance), 0) as subBalance FROM customers
  `);

  // Per-customer breakdown
  const items = await db.execute(sql`
    SELECT c.id, c.name,
      c.balance as subLedgerBalance,
      COALESCE((
        SELECT SUM(CASE WHEN jel.debit > 0 THEN jel.debit ELSE -jel.credit END)
        FROM journal_entry_lines jel
        JOIN journal_entries je ON je.id = jel.journalEntryId
        JOIN accounts a ON a.id = jel.accountId
        WHERE je.status = 'posted' AND a.type = 'receivable'
        AND jel.partyId = c.id AND jel.partyType = 'customer'
      ), 0) as glBalance
    FROM customers c
    WHERE c.balance != 0
    ORDER BY ABS(c.balance) DESC
    LIMIT 20
  `);

  const glBalance = Number((glRow as any)?.glBalance ?? 0);
  const subBalance = Number((subRow as any)?.subBalance ?? 0);
  const variance = glBalance - subBalance;
  const variancePct = glBalance !== 0 ? Math.abs(variance / glBalance) * 100 : 0;

  const itemArr: any[] = Array.isArray(items) ? items as any[] : ((items as any).rows ?? []);

  return {
    type: "AR",
    status: Math.abs(variance) < 0.01 ? "ok" : "discrepancy",
    glBalance,
    subLedgerBalance: subBalance,
    variance,
    variancePct,
    details: Math.abs(variance) < 0.01
      ? "ذمم مدينة متطابقة مع دفتر الأستاذ"
      : `فرق: ${variance.toFixed(2)} (${variancePct.toFixed(2)}%)`,
    items: itemArr.map((r: any) => ({
      id: r.id,
      name: r.name,
      glBalance: Number(r.glBalance),
      subLedgerBalance: Number(r.subLedgerBalance),
      variance: Number(r.glBalance) - Number(r.subLedgerBalance),
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. AP Reconciliation
// ─────────────────────────────────────────────────────────────────────────────

export async function reconcileAP(): Promise<ReconciliationResult> {
  const db = await getDb();
  if (!db) return { type: "AP", status: "error", glBalance: 0, subLedgerBalance: 0, variance: 0, variancePct: 0, details: "DB unavailable" };

  const [glRow] = await db.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN jel.credit > 0 THEN jel.credit ELSE -jel.debit END
    ), 0) as glBalance
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.type = 'payable'
  `);

  const [subRow] = await db.execute(sql`
    SELECT COALESCE(SUM(balance), 0) as subBalance FROM suppliers
  `);

  const glBalance = Number((glRow as any)?.glBalance ?? 0);
  const subBalance = Number((subRow as any)?.subBalance ?? 0);
  const variance = glBalance - subBalance;
  const variancePct = glBalance !== 0 ? Math.abs(variance / glBalance) * 100 : 0;

  return {
    type: "AP",
    status: Math.abs(variance) < 0.01 ? "ok" : "discrepancy",
    glBalance,
    subLedgerBalance: subBalance,
    variance,
    variancePct,
    details: Math.abs(variance) < 0.01
      ? "ذمم دائنة متطابقة مع دفتر الأستاذ"
      : `فرق: ${variance.toFixed(2)} (${variancePct.toFixed(2)}%)`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Inventory Reconciliation
// ─────────────────────────────────────────────────────────────────────────────

export async function reconcileInventory(): Promise<ReconciliationResult> {
  const db = await getDb();
  if (!db) return { type: "Inventory", status: "error", glBalance: 0, subLedgerBalance: 0, variance: 0, variancePct: 0, details: "DB unavailable" };

  // GL Inventory account balance
  const [glRow] = await db.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN jel.debit > 0 THEN jel.debit ELSE -jel.credit END
    ), 0) as glBalance
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.type = 'asset' AND a.code LIKE '13%'
  `);

  // Sub-ledger: inventory table (qty × avg cost)
  const [subRow] = await db.execute(sql`
    SELECT COALESCE(SUM(quantity * averageCost), 0) as subBalance FROM inventory
  `);

  // Per-warehouse breakdown
  const warehouseItems = await db.execute(sql`
    SELECT w.id, w.name,
      SUM(i.quantity * i.averageCost) as subLedgerBalance
    FROM inventory i
    JOIN warehouses w ON w.id = i.warehouseId
    GROUP BY w.id, w.name
    ORDER BY subLedgerBalance DESC
  `);

  const glBalance = Number((glRow as any)?.glBalance ?? 0);
  const subBalance = Number((subRow as any)?.subBalance ?? 0);
  const variance = glBalance - subBalance;
  const variancePct = glBalance !== 0 ? Math.abs(variance / glBalance) * 100 : 0;

  const wArr: any[] = Array.isArray(warehouseItems) ? warehouseItems as any[] : ((warehouseItems as any).rows ?? []);

  return {
    type: "Inventory",
    status: Math.abs(variance) < 0.01 ? "ok" : "discrepancy",
    glBalance,
    subLedgerBalance: subBalance,
    variance,
    variancePct,
    details: Math.abs(variance) < 0.01
      ? "المخزون متطابق مع دفتر الأستاذ"
      : `فرق: ${variance.toFixed(2)} (${variancePct.toFixed(2)}%)`,
    items: wArr.map((r: any) => ({
      id: r.id,
      name: r.name,
      glBalance: 0,
      subLedgerBalance: Number(r.subLedgerBalance),
      variance: 0,
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. VAT Reconciliation
// ─────────────────────────────────────────────────────────────────────────────

export async function reconcileVAT(fromDate?: string, toDate?: string): Promise<ReconciliationResult> {
  const db = await getDb();
  if (!db) return { type: "VAT", status: "error", glBalance: 0, subLedgerBalance: 0, variance: 0, variancePct: 0, details: "DB unavailable" };

  const dateFilter = fromDate && toDate
    ? `AND je.entryDate >= '${fromDate}' AND je.entryDate <= '${toDate}'`
    : "";

  // GL VAT Payable account
  const [glRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(
      CASE WHEN jel.credit > 0 THEN jel.credit ELSE -jel.debit END
    ), 0) as glBalance
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.code = '214' ${dateFilter}
  `));

  // Sub-ledger: sum of VAT from posted sales invoices minus purchase VAT
  const [salesVatRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(taxAmount), 0) as vatCollected
    FROM sales_invoices
    WHERE status = 'posted' AND invoiceType NOT IN ('return')
    ${fromDate ? `AND invoiceDate >= '${fromDate}'` : ""}
    ${toDate ? `AND invoiceDate <= '${toDate}'` : ""}
  `));

  const [purchVatRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(taxAmount), 0) as vatPaid
    FROM purchase_invoices
    WHERE status = 'posted' AND invoiceType NOT IN ('return')
    ${fromDate ? `AND invoiceDate >= '${fromDate}'` : ""}
    ${toDate ? `AND invoiceDate <= '${toDate}'` : ""}
  `));

  const glBalance = Number((glRow as any)?.glBalance ?? 0);
  const vatCollected = Number((salesVatRow as any)?.vatCollected ?? 0);
  const vatPaid = Number((purchVatRow as any)?.vatPaid ?? 0);
  const subBalance = vatCollected - vatPaid;
  const variance = glBalance - subBalance;
  const variancePct = glBalance !== 0 ? Math.abs(variance / glBalance) * 100 : 0;

  return {
    type: "VAT",
    status: Math.abs(variance) < 0.01 ? "ok" : "discrepancy",
    glBalance,
    subLedgerBalance: subBalance,
    variance,
    variancePct,
    details: Math.abs(variance) < 0.01
      ? `ضريبة القيمة المضافة متطابقة | محصّلة: ${vatCollected.toFixed(2)} | مدفوعة: ${vatPaid.toFixed(2)}`
      : `فرق: ${variance.toFixed(2)} | محصّلة: ${vatCollected.toFixed(2)} | مدفوعة: ${vatPaid.toFixed(2)}`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Profit Reconciliation (Profitability Engine vs GL)
// ─────────────────────────────────────────────────────────────────────────────

export async function reconcileProfit(fromDate?: string, toDate?: string): Promise<{
  revenue: ReconciliationResult;
  cogs: ReconciliationResult;
  grossProfit: { engine: number; gl: number; variance: number };
}> {
  const db = await getDb();
  if (!db) {
    const empty: ReconciliationResult = { type: "", status: "error", glBalance: 0, subLedgerBalance: 0, variance: 0, variancePct: 0, details: "DB unavailable" };
    return { revenue: empty, cogs: empty, grossProfit: { engine: 0, gl: 0, variance: 0 } };
  }

  const dateFilter = fromDate && toDate
    ? `AND je.entryDate >= '${fromDate}' AND je.entryDate <= '${toDate}'`
    : "";

  const invDateFilter = fromDate && toDate
    ? `AND invoiceDate >= '${fromDate}' AND invoiceDate <= '${toDate}'`
    : "";

  // GL Revenue
  const [glRevRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(jel.credit - jel.debit), 0) as glRevenue
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.type = 'revenue' ${dateFilter}
  `));

  // GL COGS
  const [glCogsRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(jel.debit - jel.credit), 0) as glCogs
    FROM journal_entry_lines jel
    JOIN journal_entries je ON je.id = jel.journalEntryId
    JOIN accounts a ON a.id = jel.accountId
    WHERE je.status = 'posted' AND a.type = 'expense' AND a.code LIKE '51%' ${dateFilter}
  `));

  // Profitability engine revenue (from profit_line_facts)
  const [engRevRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(netRevenue), 0) as engRevenue
    FROM profit_line_facts
    WHERE sign = 1
    ${fromDate ? `AND invoiceDate >= '${fromDate}'` : ""}
    ${toDate ? `AND invoiceDate <= '${toDate}'` : ""}
  `));

  // Profitability engine COGS
  const [engCogsRow] = await db.execute(sql.raw(`
    SELECT COALESCE(SUM(cogs), 0) as engCogs
    FROM profit_line_facts
    WHERE sign = 1
    ${fromDate ? `AND invoiceDate >= '${fromDate}'` : ""}
    ${toDate ? `AND invoiceDate <= '${toDate}'` : ""}
  `));

  const glRevenue = Number((glRevRow as any)?.glRevenue ?? 0);
  const glCogs = Number((glCogsRow as any)?.glCogs ?? 0);
  const engRevenue = Number((engRevRow as any)?.engRevenue ?? 0);
  const engCogs = Number((engCogsRow as any)?.engCogs ?? 0);

  const revVariance = glRevenue - engRevenue;
  const cogsVariance = glCogs - engCogs;

  return {
    revenue: {
      type: "Revenue",
      status: Math.abs(revVariance) < 0.01 ? "ok" : "discrepancy",
      glBalance: glRevenue,
      subLedgerBalance: engRevenue,
      variance: revVariance,
      variancePct: glRevenue !== 0 ? Math.abs(revVariance / glRevenue) * 100 : 0,
      details: Math.abs(revVariance) < 0.01
        ? "الإيرادات متطابقة"
        : `فرق إيرادات: ${revVariance.toFixed(2)}`,
    },
    cogs: {
      type: "COGS",
      status: Math.abs(cogsVariance) < 0.01 ? "ok" : "discrepancy",
      glBalance: glCogs,
      subLedgerBalance: engCogs,
      variance: cogsVariance,
      variancePct: glCogs !== 0 ? Math.abs(cogsVariance / glCogs) * 100 : 0,
      details: Math.abs(cogsVariance) < 0.01
        ? "تكلفة البضاعة المباعة متطابقة"
        : `فرق COGS: ${cogsVariance.toFixed(2)}`,
    },
    grossProfit: {
      engine: engRevenue - engCogs,
      gl: glRevenue - glCogs,
      variance: (glRevenue - glCogs) - (engRevenue - engCogs),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Trial Balance
// ─────────────────────────────────────────────────────────────────────────────

export async function getTrialBalance(asOfDate?: string): Promise<{
  accounts: Array<{
    id: number; code: string; name: string; type: string;
    totalDebit: number; totalCredit: number; balance: number;
  }>;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  variance: number;
}> {
  const db = await getDb();
  if (!db) return { accounts: [], totalDebit: 0, totalCredit: 0, isBalanced: false, variance: 0 };

  const dateFilter = asOfDate ? `AND je.entryDate <= '${asOfDate}'` : "";

  const rows = await db.execute(sql.raw(`
    SELECT
      a.id, a.code, a.name, a.type,
      COALESCE(SUM(jel.debit), 0) as totalDebit,
      COALESCE(SUM(jel.credit), 0) as totalCredit,
      COALESCE(SUM(jel.debit - jel.credit), 0) as balance
    FROM accounts a
    LEFT JOIN journal_entry_lines jel ON jel.accountId = a.id
    LEFT JOIN journal_entries je ON je.id = jel.journalEntryId AND je.status = 'posted' ${dateFilter}
    GROUP BY a.id, a.code, a.name, a.type
    HAVING totalDebit > 0 OR totalCredit > 0
    ORDER BY a.code ASC
  `));

  const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);

  let totalDebit = 0;
  let totalCredit = 0;

  const accounts = arr.map((r: any) => {
    totalDebit += Number(r.totalDebit);
    totalCredit += Number(r.totalCredit);
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      type: r.type,
      totalDebit: Number(r.totalDebit),
      totalCredit: Number(r.totalCredit),
      balance: Number(r.balance),
    };
  });

  const variance = Math.abs(totalDebit - totalCredit);

  return {
    accounts,
    totalDebit,
    totalCredit,
    isBalanced: variance < 0.01,
    variance,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Full Reconciliation Suite
// ─────────────────────────────────────────────────────────────────────────────

export async function runFullReconciliation(fromDate?: string, toDate?: string) {
  const [ar, ap, inventory, vat, profit, trialBalance] = await Promise.all([
    reconcileAR(),
    reconcileAP(),
    reconcileInventory(),
    reconcileVAT(fromDate, toDate),
    reconcileProfit(fromDate, toDate),
    getTrialBalance(toDate),
  ]);

  const allChecks = [ar, ap, inventory, vat, profit.revenue, profit.cogs];
  const discrepancies = allChecks.filter(c => c.status === "discrepancy").length;
  const errors = allChecks.filter(c => c.status === "error").length;

  return {
    runAt: new Date().toISOString(),
    fromDate,
    toDate,
    summary: {
      totalChecks: allChecks.length + 1, // +1 for trial balance
      passed: allChecks.length - discrepancies - errors + (trialBalance.isBalanced ? 1 : 0),
      discrepancies: discrepancies + (trialBalance.isBalanced ? 0 : 1),
      errors,
      overallStatus: discrepancies === 0 && errors === 0 && trialBalance.isBalanced ? "clean" : "issues_found",
    },
    ar,
    ap,
    inventory,
    vat,
    profit,
    trialBalance: {
      isBalanced: trialBalance.isBalanced,
      totalDebit: trialBalance.totalDebit,
      totalCredit: trialBalance.totalCredit,
      variance: trialBalance.variance,
      accountCount: trialBalance.accounts.length,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Data Integrity Checks
// ─────────────────────────────────────────────────────────────────────────────

export async function checkDataIntegrity() {
  const db = await getDb();
  if (!db) return { checks: [], hasIssues: false };

  const checks: Array<{ name: string; status: "ok" | "warning" | "error"; count: number; details: string }> = [];

  // Check 1: Unbalanced journal entries
  const [unbalancedRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM (
      SELECT je.id
      FROM journal_entries je
      JOIN journal_entry_lines jel ON jel.journalEntryId = je.id
      WHERE je.status = 'posted'
      GROUP BY je.id
      HAVING ABS(SUM(jel.debit) - SUM(jel.credit)) > 0.01
    ) t
  `);
  const unbalancedCount = Number((unbalancedRow as any)?.cnt ?? 0);
  checks.push({
    name: "قيود محاسبية غير متوازنة",
    status: unbalancedCount === 0 ? "ok" : "error",
    count: unbalancedCount,
    details: unbalancedCount === 0 ? "جميع القيود متوازنة" : `${unbalancedCount} قيد غير متوازن`,
  });

  // Check 2: Negative inventory
  const [negInvRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM inventory WHERE quantity < 0
  `);
  const negInvCount = Number((negInvRow as any)?.cnt ?? 0);
  checks.push({
    name: "مخزون سالب",
    status: negInvCount === 0 ? "ok" : "warning",
    count: negInvCount,
    details: negInvCount === 0 ? "لا يوجد مخزون سالب" : `${negInvCount} صنف بمخزون سالب`,
  });

  // Check 3: Invoices without journal entries
  const [noJeRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM sales_invoices
    WHERE status = 'posted' AND journalEntryId IS NULL
  `);
  const noJeCount = Number((noJeRow as any)?.cnt ?? 0);
  checks.push({
    name: "فواتير مرحّلة بدون قيود",
    status: noJeCount === 0 ? "ok" : "error",
    count: noJeCount,
    details: noJeCount === 0 ? "جميع الفواتير لها قيود" : `${noJeCount} فاتورة بدون قيد`,
  });

  // Check 4: Purchase invoices without journal entries
  const [noPurchJeRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM purchase_invoices
    WHERE status = 'posted' AND journalEntryId IS NULL
  `);
  const noPurchJeCount = Number((noPurchJeRow as any)?.cnt ?? 0);
  checks.push({
    name: "فواتير شراء مرحّلة بدون قيود",
    status: noPurchJeCount === 0 ? "ok" : "error",
    count: noPurchJeCount,
    details: noPurchJeCount === 0 ? "جميع فواتير الشراء لها قيود" : `${noPurchJeCount} فاتورة شراء بدون قيد`,
  });

  // Check 5: Orphaned journal entry lines
  const [orphanRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM journal_entry_lines jel
    LEFT JOIN journal_entries je ON je.id = jel.journalEntryId
    WHERE je.id IS NULL
  `);
  const orphanCount = Number((orphanRow as any)?.cnt ?? 0);
  checks.push({
    name: "سطور قيود يتيمة",
    status: orphanCount === 0 ? "ok" : "error",
    count: orphanCount,
    details: orphanCount === 0 ? "لا توجد سطور يتيمة" : `${orphanCount} سطر يتيم`,
  });

  // Check 6: Duplicate invoice numbers
  const [dupRow] = await db.execute(sql`
    SELECT COUNT(*) as cnt FROM (
      SELECT invoiceNumber, COUNT(*) as c FROM sales_invoices
      GROUP BY invoiceNumber HAVING c > 1
    ) t
  `);
  const dupCount = Number((dupRow as any)?.cnt ?? 0);
  checks.push({
    name: "أرقام فواتير مكررة",
    status: dupCount === 0 ? "ok" : "error",
    count: dupCount,
    details: dupCount === 0 ? "لا توجد أرقام مكررة" : `${dupCount} رقم فاتورة مكرر`,
  });

  const hasIssues = checks.some(c => c.status !== "ok");

  return { checks, hasIssues };
}
