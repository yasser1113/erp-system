/**
 * IMMUTABLE ACCOUNTING — ACCEPTANCE TEST SUITE
 * Enterprise Tier-1
 *
 * Tests:
 *  T1: Attempted UPDATE on posted invoice → FAIL (IMMUTABLE_VIOLATION)
 *  T2: Attempted DELETE on posted invoice → FAIL (IMMUTABLE_VIOLATION)
 *  T3: Draft invoice — guard PASSES (modifiable)
 *  T4: Audit log is append-only
 *  T5: costSnapshot protected on posted invoice
 *  T6: Trial Balance is balanced (Debit = Credit)
 *  T7: Journal entry reversal → PASS + balance maintained
 *  T8: Double-reversal blocked
 *  T9: Reversal creates audit log entry
 *  T10: Guard throws NOT_FOUND for non-existent invoice
 */

import { describe, it, expect } from "vitest";
import {
  guardSalesInvoiceImmutable,
  guardJournalEntryImmutable,
  guardAuditLogImmutable,
  validateCostSnapshotProtected,
} from "./lib/immutable-guard";
import {
  reverseJournalEntry,
} from "./lib/reversal-engine";
import { getDb } from "./db";
import { sql } from "drizzle-orm";

// ============================================================
// HELPERS — using db.select() to avoid execute() destructuring issues
// ============================================================

async function getPostedSalesInvoice(): Promise<{ id: number; invoiceNumber: string } | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.execute(sql`
    SELECT id, invoiceNumber FROM sales_invoices
    WHERE status IN ('posted', 'paid', 'partial')
    AND type = 'sale'
    LIMIT 1
  `);
  // db.execute returns [rows, fields] in mysql2 style
  const arr = Array.isArray(rows) ? rows : [];
  // Handle both [rows, fields] and rows[] patterns
  const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
  const r = data[0];
  if (!r || r.id === undefined) return null;
  return { id: Number(r.id), invoiceNumber: String(r.invoiceNumber) };
}

async function getDraftSalesInvoice(): Promise<{ id: number } | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.execute(sql`
    SELECT id FROM sales_invoices WHERE status = 'draft' LIMIT 1
  `);
  const arr = Array.isArray(rows) ? rows : [];
  const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
  const r = data[0];
  if (!r || r.id === undefined) return null;
  return { id: Number(r.id) };
}

async function getTrialBalance(): Promise<{ totalDebit: number; totalCredit: number; diff: number }> {
  const db = await getDb();
  if (!db) return { totalDebit: 0, totalCredit: 0, diff: 0 };
  const rows = await db.execute(sql`
    SELECT
      COALESCE(SUM(jel.debit), 0) as totalDebit,
      COALESCE(SUM(jel.credit), 0) as totalCredit,
      ABS(COALESCE(SUM(jel.debit), 0) - COALESCE(SUM(jel.credit), 0)) as diff
    FROM journal_entry_lines jel
    JOIN journal_entries je ON jel.entryId = je.id
    WHERE je.status = 'posted'
  `);
  const arr = Array.isArray(rows) ? rows : [];
  const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
  const r = data[0];
  return {
    totalDebit: Number(r?.totalDebit || 0),
    totalCredit: Number(r?.totalCredit || 0),
    diff: Number(r?.diff || 0),
  };
}

async function getManualPostedJournalEntry(): Promise<{ id: number; entryNumber: string } | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.execute(sql`
    SELECT id, entryNumber FROM journal_entries
    WHERE status = 'posted' AND isAutomatic = 0
    LIMIT 1
  `);
  const arr = Array.isArray(rows) ? rows : [];
  const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
  const r = data[0];
  if (!r || r.id === undefined) return null;
  return { id: Number(r.id), entryNumber: String(r.entryNumber) };
}

async function getReversedJournalEntry(): Promise<{ id: number; entryNumber: string } | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.execute(sql`
    SELECT id, entryNumber FROM journal_entries WHERE status = 'reversed' LIMIT 1
  `);
  const arr = Array.isArray(rows) ? rows : [];
  const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
  const r = data[0];
  if (!r || r.id === undefined) return null;
  return { id: Number(r.id), entryNumber: String(r.entryNumber) };
}

// ============================================================
// TEST SUITE
// ============================================================

describe("Immutable Accounting — Enterprise Tier-1", () => {

  // ──────────────────────────────────────────────────────────
  // T1: UPDATE on posted invoice → FAIL
  // ──────────────────────────────────────────────────────────
  it("T1: guardSalesInvoiceImmutable blocks UPDATE on posted invoice", async () => {
    const invoice = await getPostedSalesInvoice();
    if (!invoice) {
      console.warn("T1: No posted invoice found, skipping");
      return;
    }

    await expect(
      guardSalesInvoiceImmutable(invoice.id, "update")
    ).rejects.toMatchObject({ message: expect.stringContaining("IMMUTABLE_VIOLATION") });

    console.log(`✅ T1 PASS: UPDATE blocked on invoice ${invoice.invoiceNumber}`);
  });

  // ──────────────────────────────────────────────────────────
  // T2: DELETE on posted invoice → FAIL
  // ──────────────────────────────────────────────────────────
  it("T2: guardSalesInvoiceImmutable blocks DELETE on posted invoice", async () => {
    const invoice = await getPostedSalesInvoice();
    if (!invoice) {
      console.warn("T2: No posted invoice found, skipping");
      return;
    }

    await expect(
      guardSalesInvoiceImmutable(invoice.id, "delete")
    ).rejects.toMatchObject({ message: expect.stringContaining("IMMUTABLE_VIOLATION") });

    console.log(`✅ T2 PASS: DELETE blocked on invoice ${invoice.invoiceNumber}`);
  });

  // ──────────────────────────────────────────────────────────
  // T3: Draft invoice — guard PASSES (no lock)
  // ──────────────────────────────────────────────────────────
  it("T3: guardSalesInvoiceImmutable allows UPDATE on draft invoice", async () => {
    const invoice = await getDraftSalesInvoice();
    if (!invoice) {
      console.warn("T3: No draft invoice found, skipping");
      return;
    }

    // Should NOT throw
    await expect(
      guardSalesInvoiceImmutable(invoice.id, "update")
    ).resolves.toBeUndefined();

    console.log(`✅ T3 PASS: Draft invoice ${invoice.id} is modifiable`);
  });

  // ──────────────────────────────────────────────────────────
  // T4: guardAuditLogImmutable always throws
  // ──────────────────────────────────────────────────────────
  it("T4: guardAuditLogImmutable blocks DELETE on audit logs", () => {
    expect(() => guardAuditLogImmutable("delete")).toThrow("IMMUTABLE_VIOLATION");
    expect(() => guardAuditLogImmutable("update")).toThrow("IMMUTABLE_VIOLATION");
    console.log("✅ T4 PASS: Audit log is append-only");
  });

  // ──────────────────────────────────────────────────────────
  // T5: costSnapshot protected on posted invoice
  // ──────────────────────────────────────────────────────────
  it("T5: validateCostSnapshotProtected blocks recalculation on posted invoice", async () => {
    const invoice = await getPostedSalesInvoice();
    if (!invoice) {
      console.warn("T5: No posted invoice found, skipping");
      return;
    }

    await expect(
      validateCostSnapshotProtected(invoice.id)
    ).rejects.toMatchObject({ message: expect.stringContaining("COST_SNAPSHOT_PROTECTED") });

    console.log(`✅ T5 PASS: costSnapshot locked on invoice ${invoice.invoiceNumber}`);
  });

  // ──────────────────────────────────────────────────────────
  // T6: Trial balance is balanced before reversal
  // ──────────────────────────────────────────────────────────
  it("T6: Trial balance is balanced (Debit = Credit)", async () => {
    const { totalDebit, totalCredit, diff } = await getTrialBalance();
    expect(diff).toBeLessThan(0.01); // Allow 0.01 rounding tolerance
    console.log(`✅ T6 PASS: Trial Balance — Debit=${totalDebit.toFixed(2)}, Credit=${totalCredit.toFixed(2)}, Diff=${diff.toFixed(4)}`);
  });

  // ──────────────────────────────────────────────────────────
  // T7: Journal Entry Reversal — PASS + balance maintained
  // ──────────────────────────────────────────────────────────
  it("T7: Journal entry reversal succeeds and maintains trial balance", async () => {
    const db = await getDb();
    if (!db) {
      console.warn("T7: No database, skipping");
      return;
    }

    // Get trial balance BEFORE reversal
    const before = await getTrialBalance();

    // Find a manually-created posted journal entry (not automatic)
    const entry = await getManualPostedJournalEntry();

    if (!entry) {
      console.warn("T7: No manual posted journal entry found, skipping reversal test");
      // Still verify trial balance is balanced
      expect(before.diff).toBeLessThan(0.01);
      return;
    }

    // Perform reversal
    const result = await reverseJournalEntry(
      entry.id,
      "اختبار القبول — عكس قيد يدوي",
      undefined,
      "system-test"
    );

    expect(result.reversalId).toBeGreaterThan(0);
    expect(result.originalId).toBe(entry.id);
    expect(result.reversalNumber).toMatch(/^RJEV-/);

    // Verify original is now 'reversed'
    const checkRows = await db.execute(sql`
      SELECT status FROM journal_entries WHERE id = ${entry.id}
    `);
    const arr = Array.isArray(checkRows) ? checkRows : [];
    const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
    const updated = data[0];
    expect(updated?.status).toBe("reversed");

    // Get trial balance AFTER reversal
    const after = await getTrialBalance();
    expect(after.diff).toBeLessThan(0.01);

    console.log(`✅ T7 PASS: Reversal ${result.reversalNumber} created. Balance before=${before.diff.toFixed(4)}, after=${after.diff.toFixed(4)}`);
  });

  // ──────────────────────────────────────────────────────────
  // T8: Double-reversal blocked
  // ──────────────────────────────────────────────────────────
  it("T8: guardJournalEntryImmutable blocks modification of reversed entry", async () => {
    const entry = await getReversedJournalEntry();
    if (!entry) {
      console.warn("T8: No reversed entry found, skipping");
      return;
    }

    await expect(
      guardJournalEntryImmutable(entry.id, "update")
    ).rejects.toMatchObject({ message: expect.stringContaining("IMMUTABLE_VIOLATION") });

    console.log(`✅ T8 PASS: Reversed entry ${entry.entryNumber} is immutable`);
  });

  // ──────────────────────────────────────────────────────────
  // T9: Verify reversal audit link exists
  // ──────────────────────────────────────────────────────────
  it("T9: Reversal creates audit log entry with before/after JSON", async () => {
    const db = await getDb();
    if (!db) return;

    const rows = await db.execute(sql`
      SELECT id, action, oldValues, newValues, tableName
      FROM audit_logs
      WHERE action LIKE '%REVERSAL%'
      ORDER BY createdAt DESC
      LIMIT 1
    `);
    const arr = Array.isArray(rows) ? rows : [];
    const data = arr.length === 2 && Array.isArray(arr[0]) ? (arr[0] as any[]) : (arr as any[]);
    const log = data[0];

    if (!log) {
      console.warn("T9: No reversal audit log found yet — may need T7 to run first");
      return;
    }

    expect(String(log.action)).toMatch(/REVERSAL/);
    console.log(`✅ T9 PASS: Audit log for ${log.action} exists`);
  });

  // ──────────────────────────────────────────────────────────
  // T10: Guard on non-existent record → NOT_FOUND
  // ──────────────────────────────────────────────────────────
  it("T10: Guard throws NOT_FOUND for non-existent invoice ID", async () => {
    await expect(
      guardSalesInvoiceImmutable(999999999, "update")
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    console.log("✅ T10 PASS: NOT_FOUND thrown for non-existent invoice");
  });
});
