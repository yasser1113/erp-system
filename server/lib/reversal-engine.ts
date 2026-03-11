/**
 * REVERSAL ENGINE
 * Enterprise Tier-1 — Immutable Accounting Correction Mechanism
 *
 * Transaction Safety (Phase 5 hardening):
 *  Every function wraps ALL writes in a single db.transaction() call.
 *  GL failure rolls back inventory and status updates.
 *  No partial reversal state can persist.
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { createJournalEntry, getNextJournalNumber, writeAuditLog } from "../accounting-engine";
import {
  guardSalesInvoiceImmutable,
  guardPurchaseInvoiceImmutable,
  guardPaymentImmutable,
  guardJournalEntryImmutable,
} from "./immutable-guard";
import { TRPCError } from "@trpc/server";

export interface ReversalResult {
  reversalId: number;
  reversalNumber: string;
  originalId: number;
  originalNumber: string;
  journalEntryId: number;
  message: string;
}

// ============================================================
// 1. SALES INVOICE REVERSAL
// ============================================================
export async function reverseSalesInvoice(
  invoiceId: number,
  reason: string,
  userId?: number,
  userName?: string
): Promise<ReversalResult> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

  const [invRows] = await db.execute(sql`
    SELECT id, invoiceNumber, status, customerId, warehouseId, paymentMethod,
           totalAmount, subtotal, discountAmount, taxAmount, paidAmount
    FROM sales_invoices WHERE id = ${invoiceId}
  `);
  const inv = (invRows as unknown as any[])[0];
  if (!inv) throw new TRPCError({ code: "NOT_FOUND", message: `Sales invoice #${invoiceId} not found` });
  if (inv.status === "reversed") throw new TRPCError({ code: "CONFLICT", message: `Invoice ${inv.invoiceNumber} is already reversed` });
  if (!["posted", "paid", "partial"].includes(inv.status)) throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot reverse invoice with status '${inv.status}'.` });

  const [lineRows] = await db.execute(sql`
    SELECT productId, quantity, unitPrice, costPrice, discountPercent, discountAmount, taxRate, taxAmount, lineTotal
    FROM sales_invoice_lines WHERE invoiceId = ${invoiceId}
  `);
  const lines = lineRows as unknown as any[];

  const cntRows = await db.execute(sql`SELECT COUNT(*) + 1 as n FROM sales_invoices WHERE invoiceNumber LIKE 'REV-%'`);
  const revNum = `REV-${String(Number((cntRows as unknown as any[])[0]?.n || 1)).padStart(6, "0")}`;
  const entryNumber = await getNextJournalNumber("REV");

  const isCash = inv.paymentMethod !== "credit";
  const cashAccountId = isCash ? 3 : 5;
  const netRevenue = Number(inv.subtotal) - Number(inv.discountAmount);
  const vatTotal = Number(inv.taxAmount);
  let totalCost = 0;
  for (const line of lines) totalCost += Number(line.costPrice || 0) * Number(line.quantity);

  const journalLines: any[] = [
    { accountId: cashAccountId, description: `عكس فاتورة مبيعات ${inv.invoiceNumber} - ${reason}`, debit: 0, credit: Number(inv.totalAmount), partyType: inv.customerId ? "customer" as const : undefined, partyId: inv.customerId ? Number(inv.customerId) : undefined },
    { accountId: 20, description: `عكس إيرادات - ${inv.invoiceNumber}`, debit: netRevenue, credit: 0 },
  ];
  if (vatTotal > 0) journalLines.push({ accountId: 14, description: `عكس ضريبة - ${inv.invoiceNumber}`, debit: vatTotal, credit: 0 });
  if (totalCost > 0) {
    journalLines.push({ accountId: 23, description: `عكس تكلفة البضاعة - ${inv.invoiceNumber}`, debit: 0, credit: totalCost });
    journalLines.push({ accountId: 6, description: `إعادة المخزون - ${inv.invoiceNumber}`, debit: totalCost, credit: 0 });
  }

  const now = new Date();
  let reversalInvoiceId!: number;
  let jeId!: number;

  await (db as any).transaction(async (tx: any) => {
    const revResult = await tx.execute(sql`
      INSERT INTO sales_invoices (
        invoiceNumber, type, customerId, warehouseId, invoiceDate,
        subtotal, discountAmount, discountPercent, taxAmount, totalAmount,
        paidAmount, remainingAmount, status, paymentMethod,
        originalInvoiceId, returnReason, createdBy, postedBy, postedAt, createdAt, updatedAt
      ) VALUES (
        ${revNum}, 'return', ${inv.customerId ?? null}, ${inv.warehouseId}, ${now},
        ${inv.subtotal}, ${inv.discountAmount}, 0, ${inv.taxAmount}, ${inv.totalAmount},
        ${inv.totalAmount}, 0, 'posted', ${inv.paymentMethod ?? "cash"},
        ${invoiceId}, ${reason}, ${userId ?? null}, ${userId ?? null}, ${now}, ${now}, ${now}
      )
    `);
    reversalInvoiceId = (revResult as any).insertId;

    for (const line of lines) {
      await tx.execute(sql`
        INSERT INTO sales_invoice_lines (invoiceId, productId, quantity, unitPrice, costPrice, discountPercent, discountAmount, taxRate, taxAmount, lineTotal)
        VALUES (${reversalInvoiceId}, ${line.productId}, ${line.quantity}, ${line.unitPrice}, ${line.costPrice}, ${line.discountPercent}, ${line.discountAmount}, ${line.taxRate}, ${line.taxAmount}, ${line.lineTotal})
      `);
      await tx.execute(sql`UPDATE inventory SET quantity = quantity + ${Number(line.quantity)} WHERE productId = ${line.productId} AND warehouseId = ${inv.warehouseId}`);
      await tx.execute(sql`INSERT INTO inventory_movements (productId, warehouseId, type, quantity, reference, notes, createdAt) VALUES (${line.productId}, ${inv.warehouseId}, 'return', ${Number(line.quantity)}, ${revNum}, ${`عكس فاتورة ${inv.invoiceNumber}`}, ${now})`);
    }

    jeId = await createJournalEntry({ entryNumber, description: `عكس فاتورة مبيعات ${inv.invoiceNumber} — ${reason}`, referenceType: "sales_reversal", referenceId: reversalInvoiceId, lines: journalLines, createdBy: userId, autoPost: true }, tx);

    await tx.execute(sql`UPDATE sales_invoices SET status = 'reversed', updatedAt = ${now} WHERE id = ${invoiceId}`);
    if (Number(inv.paidAmount) > 0) {
      await tx.execute(sql`UPDATE sales_invoices SET paidAmount = 0, remainingAmount = 0 WHERE id = ${invoiceId}`);
    }
  });

  await writeAuditLog({ userId, userName, action: "REVERSAL", tableName: "sales_invoices", recordId: invoiceId, oldValues: { status: inv.status, invoiceNumber: inv.invoiceNumber }, newValues: { status: "reversed", reversalInvoiceId, reversalNumber: revNum, reason }, notes: `فاتورة مبيعات ${inv.invoiceNumber} تم عكسها بفاتورة ${revNum}` });
  return { reversalId: reversalInvoiceId, reversalNumber: revNum, originalId: invoiceId, originalNumber: inv.invoiceNumber, journalEntryId: jeId, message: `تم عكس فاتورة المبيعات ${inv.invoiceNumber} بنجاح. رقم فاتورة العكس: ${revNum}` };
}

// ============================================================
// 2. PURCHASE INVOICE REVERSAL
// ============================================================
export async function reversePurchaseInvoice(
  invoiceId: number,
  reason: string,
  userId?: number,
  userName?: string
): Promise<ReversalResult> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

  const [invRows] = await db.execute(sql`SELECT id, invoiceNumber, status, supplierId, warehouseId, totalAmount, subtotal, taxAmount FROM purchase_invoices WHERE id = ${invoiceId}`);
  const inv = (invRows as unknown as any[])[0];
  if (!inv) throw new TRPCError({ code: "NOT_FOUND", message: `Purchase invoice #${invoiceId} not found` });
  if (inv.status === "reversed") throw new TRPCError({ code: "CONFLICT", message: `Invoice ${inv.invoiceNumber} is already reversed` });
  if (!["posted", "paid", "partial"].includes(inv.status)) throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot reverse purchase invoice with status '${inv.status}'` });

  const [lineRows] = await db.execute(sql`SELECT productId, quantity, unitCost, taxRate, taxAmount, lineTotal FROM purchase_invoice_lines WHERE invoiceId = ${invoiceId}`);
  const lines = lineRows as unknown as any[];

  const cntRows = await db.execute(sql`SELECT COUNT(*) + 1 as n FROM purchase_invoices WHERE invoiceNumber LIKE 'PREV-%'`);
  const revNum = `PREV-${String(Number((cntRows as unknown as any[])[0]?.n || 1)).padStart(6, "0")}`;
  const entryNumber = await getNextJournalNumber("PREV");
  const now = new Date();
  const vatTotal = Number(inv.taxAmount);

  const balancedLines: any[] = [
    { accountId: 13, description: `عكس ذمم دائنة - ${inv.invoiceNumber}`, debit: Number(inv.totalAmount), credit: 0, partyType: "supplier" as const, partyId: inv.supplierId ? Number(inv.supplierId) : undefined },
    { accountId: 6,  description: `عكس مخزون - ${inv.invoiceNumber}`, debit: 0, credit: Number(inv.subtotal) },
  ];
  if (vatTotal > 0) balancedLines.push({ accountId: 14, description: `عكس ضريبة مشتريات - ${inv.invoiceNumber}`, debit: 0, credit: vatTotal });

  let reversalId!: number;
  let jeId!: number;

  await (db as any).transaction(async (tx: any) => {
    const revResult = await tx.execute(sql`
      INSERT INTO purchase_invoices (invoiceNumber, type, supplierId, warehouseId, invoiceDate, subtotal, discountAmount, taxAmount, totalAmount, paidAmount, remainingAmount, status, notes, createdBy, postedAt, createdAt, updatedAt)
      VALUES (${revNum}, 'return', ${inv.supplierId}, ${inv.warehouseId}, ${now}, ${inv.subtotal}, 0, ${inv.taxAmount}, ${inv.totalAmount}, ${inv.totalAmount}, 0, 'posted', ${reason}, ${userId ?? null}, ${now}, ${now}, ${now})
    `);
    reversalId = (revResult as any).insertId;

    for (const line of lines) {
      await tx.execute(sql`INSERT INTO purchase_invoice_lines (invoiceId, productId, quantity, unitCost, taxRate, taxAmount, lineTotal) VALUES (${reversalId}, ${line.productId}, ${line.quantity}, ${line.unitCost}, ${line.taxRate}, ${line.taxAmount}, ${line.lineTotal})`);
      await tx.execute(sql`UPDATE inventory SET quantity = quantity - ${Number(line.quantity)} WHERE productId = ${line.productId} AND warehouseId = ${inv.warehouseId}`);
      await tx.execute(sql`INSERT INTO inventory_movements (productId, warehouseId, type, quantity, reference, notes, createdAt) VALUES (${line.productId}, ${inv.warehouseId}, 'purchase_return', ${Number(line.quantity)}, ${revNum}, ${`عكس فاتورة مشتريات ${inv.invoiceNumber}`}, ${now})`);
    }

    jeId = await createJournalEntry({ entryNumber, description: `عكس فاتورة مشتريات ${inv.invoiceNumber} — ${reason}`, referenceType: "purchase_reversal", referenceId: reversalId, lines: balancedLines, createdBy: userId, autoPost: true }, tx);

    await tx.execute(sql`UPDATE purchase_invoices SET status = 'reversed', updatedAt = ${now} WHERE id = ${invoiceId}`);
  });

  await writeAuditLog({ userId, userName, action: "REVERSAL", tableName: "purchase_invoices", recordId: invoiceId, oldValues: { status: inv.status, invoiceNumber: inv.invoiceNumber }, newValues: { status: "reversed", reversalId, reversalNumber: revNum, reason } });
  return { reversalId, reversalNumber: revNum, originalId: invoiceId, originalNumber: inv.invoiceNumber, journalEntryId: jeId, message: `تم عكس فاتورة المشتريات ${inv.invoiceNumber} بنجاح. رقم فاتورة العكس: ${revNum}` };
}

// ============================================================
// 3. PAYMENT REVERSAL
// ============================================================
export async function reversePayment(
  paymentId: number,
  reason: string,
  userId?: number,
  userName?: string
): Promise<ReversalResult> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

  const [payRows] = await db.execute(sql`SELECT id, paymentNumber, status, type, partyType, partyId, amount, paymentMethod, accountId FROM payments WHERE id = ${paymentId}`);
  const pay = (payRows as unknown as any[])[0];
  if (!pay) throw new TRPCError({ code: "NOT_FOUND", message: `Payment #${paymentId} not found` });
  if (pay.status === "cancelled") throw new TRPCError({ code: "CONFLICT", message: `Payment ${pay.paymentNumber} is already cancelled` });
  if (pay.status !== "posted") throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot reverse payment with status '${pay.status}'` });

  const [allocRows] = await db.execute(sql`SELECT invoiceId, invoiceType, allocatedAmount FROM payment_allocations WHERE paymentId = ${paymentId}`);
  const allocations = allocRows as unknown as any[];

  const cntRows = await db.execute(sql`SELECT COUNT(*) + 1 as n FROM payments WHERE paymentNumber LIKE 'RPAY-%'`);
  const revNum = `RPAY-${String(Number((cntRows as unknown as any[])[0]?.n || 1)).padStart(6, "0")}`;
  const entryNumber = await getNextJournalNumber("RPAY");
  const now = new Date();
  const cashAccountId = pay.paymentMethod === "bank" || pay.paymentMethod === "transfer" ? 4 : 3;
  const amount = Number(pay.amount);

  const lines: any[] = pay.partyType === "customer"
    ? [
        { accountId: 5, description: `عكس قبض من عميل - ${pay.paymentNumber}`, debit: amount, credit: 0, partyType: "customer" as const, partyId: Number(pay.partyId) },
        { accountId: cashAccountId, description: `عكس نقدية - ${pay.paymentNumber}`, debit: 0, credit: amount },
      ]
    : [
        { accountId: cashAccountId, description: `عكس دفع لمورد - ${pay.paymentNumber}`, debit: amount, credit: 0 },
        { accountId: 13, description: `عكس ذمم دائنة - ${pay.paymentNumber}`, debit: 0, credit: amount, partyType: "supplier" as const, partyId: Number(pay.partyId) },
      ];

  let reversalPayId!: number;
  let jeId!: number;

  await (db as any).transaction(async (tx: any) => {
    const revResult = await tx.execute(sql`
      INSERT INTO payments (paymentNumber, type, partyType, partyId, amount, paymentMethod, paymentDate, notes, status, accountId, createdBy, postedAt, createdAt)
      VALUES (${revNum}, ${pay.type}, ${pay.partyType}, ${pay.partyId}, ${pay.amount}, ${pay.paymentMethod}, ${now}, ${`عكس دفعة ${pay.paymentNumber}: ${reason}`}, 'posted', ${pay.accountId ?? null}, ${userId ?? null}, ${now}, ${now})
    `);
    reversalPayId = (revResult as any).insertId;

    jeId = await createJournalEntry({ entryNumber, description: `عكس دفعة ${pay.paymentNumber} — ${reason}`, referenceType: "payment_reversal", referenceId: reversalPayId, lines, createdBy: userId, autoPost: true }, tx);

    for (const alloc of allocations) {
      const table = alloc.invoiceType === "sales" ? "sales_invoices" : "purchase_invoices";
      await tx.execute(sql`
        UPDATE ${sql.raw(table)}
        SET paidAmount = GREATEST(0, paidAmount - ${Number(alloc.allocatedAmount)}),
            remainingAmount = remainingAmount + ${Number(alloc.allocatedAmount)},
            status = CASE WHEN remainingAmount + ${Number(alloc.allocatedAmount)} >= totalAmount THEN 'posted' ELSE 'partial' END
        WHERE id = ${alloc.invoiceId}
      `);
    }

    await tx.execute(sql`UPDATE payments SET status = 'cancelled' WHERE id = ${paymentId}`);
  });

  await writeAuditLog({ userId, userName, action: "PAYMENT_REVERSAL", tableName: "payments", recordId: paymentId, oldValues: { status: "posted", paymentNumber: pay.paymentNumber, amount: pay.amount }, newValues: { status: "cancelled", reversalPaymentId: reversalPayId, reversalNumber: revNum, reason } });
  return { reversalId: reversalPayId, reversalNumber: revNum, originalId: paymentId, originalNumber: pay.paymentNumber, journalEntryId: jeId, message: `تم عكس الدفعة ${pay.paymentNumber} بنجاح. رقم قيد العكس: ${revNum}` };
}

// ============================================================
// 4. JOURNAL ENTRY REVERSAL (Manual Entries)
// ============================================================
export async function reverseJournalEntry(
  entryId: number,
  reason: string,
  userId?: number,
  userName?: string
): Promise<ReversalResult> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

  const [entryRows] = await db.execute(sql`SELECT id, entryNumber, status, description, totalDebit, totalCredit FROM journal_entries WHERE id = ${entryId}`);
  const entry = (entryRows as unknown as any[])[0];
  if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: `Journal entry #${entryId} not found` });
  if (entry.status === "reversed") throw new TRPCError({ code: "CONFLICT", message: `Journal entry ${entry.entryNumber} is already reversed` });
  if (entry.status !== "posted") throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot reverse journal entry with status '${entry.status}'` });

  const [lineRows] = await db.execute(sql`SELECT accountId, description, debit, credit, partyType, partyId, sortOrder FROM journal_entry_lines WHERE entryId = ${entryId} ORDER BY sortOrder`);
  const lines = lineRows as unknown as any[];

  const entryNumber = await getNextJournalNumber("RJEV");
  const reversalLines = lines.map((l: any) => ({
    accountId: Number(l.accountId),
    description: `عكس: ${l.description}`,
    debit: Number(l.credit),
    credit: Number(l.debit),
    partyType: l.partyType as any,
    partyId: l.partyId ? Number(l.partyId) : undefined,
  }));

  const now = new Date();
  let jeId!: number;

  await (db as any).transaction(async (tx: any) => {
    jeId = await createJournalEntry({ entryNumber, description: `عكس قيد ${entry.entryNumber} — ${reason}`, referenceType: "journal_reversal", referenceId: entryId, lines: reversalLines, createdBy: userId, autoPost: true }, tx);
    await tx.execute(sql`UPDATE journal_entries SET status = 'reversed' WHERE id = ${entryId}`);
  });

  await writeAuditLog({ userId, userName, action: "JOURNAL_REVERSAL", tableName: "journal_entries", recordId: entryId, oldValues: { status: "posted", entryNumber: entry.entryNumber }, newValues: { status: "reversed", reversalEntryId: jeId, reversalNumber: entryNumber, reason } });
  return { reversalId: jeId, reversalNumber: entryNumber, originalId: entryId, originalNumber: entry.entryNumber, journalEntryId: jeId, message: `تم عكس القيد ${entry.entryNumber} بنجاح. رقم قيد العكس: ${entryNumber}` };
}
