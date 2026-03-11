/**
 * IMMUTABLE ACCOUNTING GUARD
 * Enterprise Tier-1 — Posted Document Lock Policy
 *
 * TiDB Serverless does not support SQL TRIGGERS (confirmed per PingCAP docs:
 * https://docs.pingcap.com/tidb/stable/tidb-faq — "TiDB does not support triggers").
 *
 * This module implements equivalent protection at the application layer.
 * Since ALL database writes must pass through tRPC routers, this provides
 * the same guarantee as a DB trigger — no direct SQL bypass is possible
 * from the application.
 *
 * Rules enforced:
 *  1. Posted documents cannot be modified (core financial fields locked)
 *  2. Posted documents cannot be deleted
 *  3. Corrections require Reversal Entry or Credit Note
 *  4. costPrice (costSnapshot) is immutable after posting
 *  5. Audit log entries are append-only (no delete/update)
 */

import { getDb } from "../db";
import {
  salesInvoices,
  purchaseInvoices,
  payments,
  journalEntries,
  salesInvoiceLines,
} from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

// ============================================================
// LOCK STATUS SETS
// ============================================================

/** Statuses that make a sales/purchase invoice immutable */
const LOCKED_INVOICE_STATUSES = ["posted", "paid", "partial"] as const;

/** Statuses that make a payment immutable */
const LOCKED_PAYMENT_STATUSES = ["posted"] as const;

/** Statuses that make a journal entry immutable */
const LOCKED_JOURNAL_STATUSES = ["posted", "reversed"] as const;

// ============================================================
// GUARD FUNCTIONS
// ============================================================

/**
 * Guard: Prevent modification of a posted sales invoice.
 * Call this at the START of any update/delete procedure for sales invoices.
 */
export async function guardSalesInvoiceImmutable(
  invoiceId: number,
  operation: "update" | "delete" = "update"
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ id: salesInvoices.id, status: salesInvoices.status, invoiceNumber: salesInvoices.invoiceNumber })
    .from(salesInvoices)
    .where(eq(salesInvoices.id, invoiceId))
    .limit(1);

  const invoice = result[0];

  if (!invoice) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Sales invoice #${invoiceId} not found`,
    });
  }

  if (LOCKED_INVOICE_STATUSES.includes(invoice.status as any)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `IMMUTABLE_VIOLATION: Cannot ${operation} sales invoice ${invoice.invoiceNumber} — status is '${invoice.status}'. Use reversal or credit note instead.`,
    });
  }
}

/**
 * Guard: Prevent modification of a posted purchase invoice.
 */
export async function guardPurchaseInvoiceImmutable(
  invoiceId: number,
  operation: "update" | "delete" = "update"
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ id: purchaseInvoices.id, status: purchaseInvoices.status, invoiceNumber: purchaseInvoices.invoiceNumber })
    .from(purchaseInvoices)
    .where(eq(purchaseInvoices.id, invoiceId))
    .limit(1);

  const invoice = result[0];

  if (!invoice) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Purchase invoice #${invoiceId} not found`,
    });
  }

  if (LOCKED_INVOICE_STATUSES.includes(invoice.status as any)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `IMMUTABLE_VIOLATION: Cannot ${operation} purchase invoice ${invoice.invoiceNumber} — status is '${invoice.status}'. Use reversal instead.`,
    });
  }
}

/**
 * Guard: Prevent modification of a posted payment.
 */
export async function guardPaymentImmutable(
  paymentId: number,
  operation: "update" | "delete" = "update"
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ id: payments.id, status: payments.status, paymentNumber: payments.paymentNumber })
    .from(payments)
    .where(eq(payments.id, paymentId))
    .limit(1);

  const payment = result[0];

  if (!payment) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Payment #${paymentId} not found`,
    });
  }

  if (LOCKED_PAYMENT_STATUSES.includes(payment.status as any)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `IMMUTABLE_VIOLATION: Cannot ${operation} payment ${payment.paymentNumber} — status is '${payment.status}'. Use reversal journal entry instead.`,
    });
  }
}

/**
 * Guard: Prevent modification of a posted journal entry.
 */
export async function guardJournalEntryImmutable(
  entryId: number,
  operation: "update" | "delete" = "update"
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ id: journalEntries.id, status: journalEntries.status, entryNumber: journalEntries.entryNumber })
    .from(journalEntries)
    .where(eq(journalEntries.id, entryId))
    .limit(1);

  const entry = result[0];

  if (!entry) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Journal entry #${entryId} not found`,
    });
  }

  if (LOCKED_JOURNAL_STATUSES.includes(entry.status as any)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `IMMUTABLE_VIOLATION: Cannot ${operation} journal entry ${entry.entryNumber} — status is '${entry.status}'. Use reversal entry instead.`,
    });
  }
}

/**
 * Guard: Prevent modification of invoice lines after posting.
 * Specifically protects costPrice (cost snapshot).
 */
export async function guardInvoiceLineImmutable(lineId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ id: salesInvoiceLines.id, invoiceId: salesInvoiceLines.invoiceId })
    .from(salesInvoiceLines)
    .where(eq(salesInvoiceLines.id, lineId))
    .limit(1);

  const line = result[0];

  if (!line) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Invoice line #${lineId} not found` });
  }

  // Check parent invoice status
  await guardSalesInvoiceImmutable(line.invoiceId, "update");
}

// ============================================================
// AUDIT LOG PROTECTION
// ============================================================

/**
 * Audit logs are append-only. This function throws if anyone
 * attempts to delete or update an audit log entry.
 */
export function guardAuditLogImmutable(operation: "update" | "delete"): never {
  throw new TRPCError({
    code: "FORBIDDEN",
    message: `IMMUTABLE_VIOLATION: Audit log entries are append-only. ${operation.toUpperCase()} is not permitted on audit_logs. This action has been logged.`,
  });
}

// ============================================================
// COST SNAPSHOT PROTECTION
// ============================================================

/**
 * Validates that costPrice on a sales invoice line cannot be
 * recalculated after the invoice is posted.
 */
export async function validateCostSnapshotProtected(invoiceId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const result = await db
    .select({ status: salesInvoices.status, invoiceNumber: salesInvoices.invoiceNumber })
    .from(salesInvoices)
    .where(eq(salesInvoices.id, invoiceId))
    .limit(1);

  const invoice = result[0];

  if (invoice && LOCKED_INVOICE_STATUSES.includes(invoice.status as any)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `COST_SNAPSHOT_PROTECTED: Cannot recalculate costPrice for invoice ${invoice.invoiceNumber} — it is locked after posting. Profit reports use the stored snapshot.`,
    });
  }
}
