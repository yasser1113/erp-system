/**
 * Returns & Credit Control Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles:
 *  A) Sales Return (Linked) – reverses revenue, VAT, COGS, inventory
 *  B) Credit Note (Standalone) – reverses revenue & VAT only (no stock)
 *  C) Purchase Return – reverses inventory, VAT input, AP, recalculates moving avg
 *
 * Rules:
 *  - All reversals use original cost_snapshot (never current average)
 *  - Immutable after posting
 *  - Full audit trail
 *  - Profit engine updated on sales return
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";
import {
  createJournalEntry,
  getNextJournalNumber,
  writeAuditLog,
} from "../accounting-engine";

// ─────────────────────────────────────────────────────────────────────────────
// Account IDs (from accounting-engine ACCOUNTS map)
// ─────────────────────────────────────────────────────────────────────────────
const ACCT = {
  CASH:         3,
  BANK:         4,
  RECEIVABLES:  5,
  INVENTORY:    6,
  PAYABLES:    13,
  VAT_PAYABLE: 14,
  REVENUE:     20,
  COGS:        23,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Generate sequential document number
// ─────────────────────────────────────────────────────────────────────────────

async function generateDocNumber(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  prefix: string,
  table: string,
  column: string
): Promise<string> {
  const year = new Date().getFullYear();
  const [result] = await db.execute(sql.raw(
    `SELECT COUNT(*) + 1 as cnt FROM ${table} WHERE ${column} LIKE '${prefix}-${year}-%'`
  ));
  const cnt = Number((result as any).cnt ?? 1);
  return `${prefix}-${year}-${String(cnt).padStart(5, "0")}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Create system alert
// ─────────────────────────────────────────────────────────────────────────────

async function createAlert(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  params: {
    alertType: string;
    severity: "info" | "warning" | "critical";
    entityType?: string;
    entityId?: number;
    message: string;
    details?: object;
    createdBy?: number;
  }
) {
  try {
    await db.execute(sql`
      INSERT INTO system_alerts (alertType, severity, entityType, entityId, message, details, createdBy, createdAt)
      VALUES (${params.alertType}, ${params.severity},
              ${params.entityType ?? null}, ${params.entityId ?? null},
              ${params.message}, ${params.details ? JSON.stringify(params.details) : null},
              ${params.createdBy ?? null}, NOW())
    `);
  } catch {
    // Non-critical: don't fail the main operation
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// A) CREATE SALES RETURN (Draft)
// ─────────────────────────────────────────────────────────────────────────────

export interface SalesReturnLine {
  originalLineId: number;
  productId: number;
  quantity: number;
  qtyInBaseUnit: number;
  unitPrice: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  costSnapshot: number;
  unitId?: number;
  unitName?: string;
  unitConversionRatio?: number;
}

export interface CreateSalesReturnInput {
  originalInvoiceId: number;
  warehouseId: number;
  returnReason: string;
  lines: SalesReturnLine[];
  createdBy: number;
  notes?: string;
}

export async function createSalesReturn(input: CreateSalesReturnInput) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 1. Validate original invoice
  const [origRows] = await db.execute(sql`
    SELECT * FROM sales_invoices WHERE id = ${input.originalInvoiceId}
    AND type = 'sale' AND status = 'posted' LIMIT 1
  `);
  const orig = (origRows as any);
  if (!orig) throw new Error("Original invoice not found or not posted");

  // 2. Validate quantities
  for (const line of input.lines) {
    const [origLine] = await db.execute(sql`
      SELECT quantity FROM sales_invoice_lines
      WHERE id = ${line.originalLineId} AND invoiceId = ${input.originalInvoiceId} LIMIT 1
    `);
    if (!origLine) throw new Error(`Original line ${line.originalLineId} not found`);

    const [alreadyRet] = await db.execute(sql`
      SELECT COALESCE(SUM(sil.quantity), 0) as returnedQty
      FROM sales_invoice_lines sil
      JOIN sales_invoices si ON si.id = sil.invoiceId
      WHERE si.originalInvoiceId = ${input.originalInvoiceId}
      AND si.type = 'return' AND si.status = 'posted'
      AND sil.productId = ${line.productId}
    `);
    const alreadyReturnedQty = Number((alreadyRet as any)?.returnedQty ?? 0);
    const origQty = Number((origLine as any)?.quantity ?? 0);
    if (alreadyReturnedQty + line.quantity > origQty) {
      throw new Error(
        `Return quantity ${line.quantity} exceeds available ${origQty - alreadyReturnedQty} for product ${line.productId}`
      );
    }
  }

  // 3. Calculate totals
  const subtotal = input.lines.reduce((s, l) => s + l.lineTotal, 0);
  const taxAmount = input.lines.reduce((s, l) => s + l.taxAmount, 0);
  const discountAmount = input.lines.reduce((s, l) => s + l.discountAmount, 0);
  const totalAmount = subtotal + taxAmount;

  // 4. Create return invoice
  const returnNumber = await generateDocNumber(db, "RET", "sales_invoices", "invoiceNumber");
  const origData = orig as any;

  const retResult = await db.execute(sql`
    INSERT INTO sales_invoices (
      invoiceNumber, type, customerId, warehouseId, salesRepId,
      invoiceDate, subtotal, discountAmount, taxAmount, totalAmount,
      paidAmount, remainingAmount, status, paymentMethod,
      originalInvoiceId, returnReason, notes, createdBy, createdAt, updatedAt
    ) VALUES (
      ${returnNumber}, 'return', ${origData.customerId}, ${input.warehouseId},
      ${origData.salesRepId ?? null}, NOW(),
      ${subtotal.toFixed(4)}, ${discountAmount.toFixed(4)},
      ${taxAmount.toFixed(4)}, ${totalAmount.toFixed(4)},
      0, 0, 'draft', ${origData.paymentMethod ?? 'cash'},
      ${input.originalInvoiceId}, ${input.returnReason},
      ${input.notes ?? null}, ${input.createdBy}, NOW(), NOW()
    )
  `);
  const returnInvoiceId = (retResult as any).insertId;

  // 5. Insert return lines
  for (const line of input.lines) {
    await db.execute(sql`
      INSERT INTO sales_invoice_lines (
        invoiceId, productId, quantity, unitPrice, costPrice,
        discountAmount, taxRate, taxAmount, lineTotal,
        costSnapshot, unit_id, unit_name, unit_conversion_ratio
      ) VALUES (
        ${returnInvoiceId}, ${line.productId}, ${line.quantity},
        ${line.unitPrice}, ${line.costSnapshot},
        ${line.discountAmount}, ${line.taxRate}, ${line.taxAmount}, ${line.lineTotal},
        ${line.costSnapshot}, ${line.unitId ?? null},
        ${line.unitName ?? null}, ${line.unitConversionRatio ?? 1}
      )
    `);
  }

  return { returnInvoiceId, returnNumber };
}

// ─────────────────────────────────────────────────────────────────────────────
// POST SALES RETURN
// ─────────────────────────────────────────────────────────────────────────────

export async function postSalesReturn(returnInvoiceId: number, postedBy: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Load return invoice
  const [invRow] = await db.execute(sql`
    SELECT * FROM sales_invoices WHERE id = ${returnInvoiceId}
    AND type = 'return' AND status = 'draft' LIMIT 1
  `);
  if (!invRow) throw new Error("Return invoice not found or already posted");
  const inv = invRow as any;

  // Load lines
  const lines = await db.execute(sql`
    SELECT * FROM sales_invoice_lines WHERE invoiceId = ${returnInvoiceId}
  `);
  const lineArr = Array.isArray(lines) ? lines : (lines as any).rows ?? [];

  const netRevenue = Number(inv.subtotal) - Number(inv.discountAmount ?? 0);
  const vatAmount = Number(inv.taxAmount);
  let totalCogs = 0;
  for (const line of lineArr) {
    totalCogs += Number((line as any).costSnapshot) * Number((line as any).quantity);
  }

  // Journal Entry: reverse of original sale
  // DR Revenue, DR VAT Output, CR AR, DR Inventory, CR COGS
  const jeNumber = await getNextJournalNumber("RET");
  const jeId = await createJournalEntry({
    entryNumber: jeNumber,
    description: `مرتجع مبيعات: ${inv.invoiceNumber}`,
    referenceType: "sales_return",
    referenceId: returnInvoiceId,
    createdBy: postedBy,
    autoPost: true,
    lines: [
      { accountId: ACCT.REVENUE,      debit: netRevenue, credit: 0,                    description: "عكس إيراد مبيعات", partyType: "customer", partyId: inv.customerId },
      { accountId: ACCT.VAT_PAYABLE,  debit: vatAmount,  credit: 0,                    description: "عكس ضريبة مخرجات" },
      { accountId: ACCT.RECEIVABLES,  debit: 0,          credit: netRevenue + vatAmount, description: "عكس ذمم مدينة", partyType: "customer", partyId: inv.customerId },
      { accountId: ACCT.INVENTORY,    debit: totalCogs,  credit: 0,                    description: "استعادة مخزون" },
      { accountId: ACCT.COGS,         debit: 0,          credit: totalCogs,            description: "عكس تكلفة البضاعة" },
    ],
  });

  // Restore inventory for each line
  for (const line of lineArr) {
    const l = line as any;
    const qtyInBase = Number(l.quantity) * Number(l.unit_conversion_ratio ?? 1);

    await db.execute(sql`
      UPDATE inventory SET quantity = quantity + ${qtyInBase}
      WHERE productId = ${l.productId} AND warehouseId = ${inv.warehouseId}
    `);

    await db.execute(sql`
      INSERT INTO inventory_movements (
        productId, warehouseId, movementType, quantity, unitCost,
        totalCost, reference, notes, createdBy, createdAt
      ) VALUES (
        ${l.productId}, ${inv.warehouseId}, 'return', ${qtyInBase},
        ${l.costSnapshot}, ${Number(l.costSnapshot) * qtyInBase},
        ${inv.invoiceNumber}, 'مرتجع مبيعات', ${postedBy}, NOW()
      )
    `);
  }

  // Update AR balance
  await db.execute(sql`
    UPDATE customers SET balance = balance - ${Number(inv.totalAmount)}
    WHERE id = ${inv.customerId}
  `);

  // Update profitability facts (negative sign = reversal)
  for (const line of lineArr) {
    const l = line as any;
    const netRev = -(Number(l.lineTotal) - Number(l.discountAmount ?? 0) - Number(l.taxAmount ?? 0));
    const cogs = -(Number(l.costSnapshot) * Number(l.quantity));
    const profit = netRev - cogs;
    const margin = netRev !== 0 ? (profit / netRev) * 100 : 0;

    await db.execute(sql`
      INSERT INTO profit_line_facts (
        invoiceId, invoiceDate, customerId, warehouseId, salesRepId,
        productId, saleType, sign, netRevenue, cogs, grossProfit, marginPct, createdAt
      ) VALUES (
        ${returnInvoiceId}, NOW(), ${inv.customerId}, ${inv.warehouseId},
        ${inv.salesRepId ?? null}, ${l.productId}, 'return', -1,
        ${netRev.toFixed(4)}, ${cogs.toFixed(4)}, ${profit.toFixed(4)}, ${margin.toFixed(4)}, NOW()
      )
    `);
  }

  // Mark as posted
  await db.execute(sql`
    UPDATE sales_invoices SET status = 'posted', postedBy = ${postedBy}, postedAt = NOW(), updatedAt = NOW()
    WHERE id = ${returnInvoiceId}
  `);

  await writeAuditLog({
    userId: postedBy,
    action: "post",
    tableName: "sales_invoices",
    recordId: returnInvoiceId,
    newValues: { status: "posted", journalEntryId: jeId },
  });

  return { success: true, journalEntryId: jeId };
}

// ─────────────────────────────────────────────────────────────────────────────
// B) CREDIT NOTE (Standalone – no stock movement)
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateCreditNoteInput {
  customerId: number;
  originalInvoiceId?: number;
  reason: string;
  lines: Array<{
    productId?: number;
    description: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
    taxRate?: number;
  }>;
  createdBy: number;
}

export async function createCreditNote(input: CreateCreditNoteInput) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  let subtotal = 0;
  let taxAmount = 0;
  const processedLines = input.lines.map(l => {
    const lineSubtotal = l.quantity * l.unitPrice - (l.discountAmount ?? 0);
    const lineTax = lineSubtotal * ((l.taxRate ?? 0) / 100);
    subtotal += lineSubtotal;
    taxAmount += lineTax;
    return { ...l, lineSubtotal, lineTax, lineTotal: lineSubtotal + lineTax };
  });
  const totalAmount = subtotal + taxAmount;

  const cnNumber = await generateDocNumber(db, "CN", "credit_notes", "creditNoteNumber");

  const result = await db.execute(sql`
    INSERT INTO credit_notes (
      creditNoteNumber, customerId, originalInvoiceId, reason,
      subtotal, taxAmount, totalAmount, status, createdBy, createdAt, updatedAt
    ) VALUES (
      ${cnNumber}, ${input.customerId}, ${input.originalInvoiceId ?? null},
      ${input.reason}, ${subtotal.toFixed(4)}, ${taxAmount.toFixed(4)},
      ${totalAmount.toFixed(4)}, 'draft', ${input.createdBy}, NOW(), NOW()
    )
  `);
  const cnId = (result as any).insertId;

  for (const line of processedLines) {
    await db.execute(sql`
      INSERT INTO credit_note_lines (
        creditNoteId, productId, description, quantity, unitPrice,
        discountAmount, taxRate, taxAmount, lineTotal
      ) VALUES (
        ${cnId}, ${line.productId ?? null}, ${line.description},
        ${line.quantity}, ${line.unitPrice},
        ${line.discountAmount ?? 0}, ${line.taxRate ?? 0},
        ${line.lineTax.toFixed(4)}, ${line.lineTotal.toFixed(4)}
      )
    `);
  }

  return { creditNoteId: cnId, creditNoteNumber: cnNumber };
}

export async function postCreditNote(creditNoteId: number, postedBy: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [cnRow] = await db.execute(sql`
    SELECT * FROM credit_notes WHERE id = ${creditNoteId} AND status = 'draft' LIMIT 1
  `);
  if (!cnRow) throw new Error("Credit note not found or already posted");
  const cn = cnRow as any;

  const netRevenue = Number(cn.subtotal);
  const vatAmount = Number(cn.taxAmount);

  const jeNumber = await getNextJournalNumber("CN");
  const jeId = await createJournalEntry({
    entryNumber: jeNumber,
    description: `إشعار دائن: ${cn.creditNoteNumber}`,
    referenceType: "credit_note",
    referenceId: creditNoteId,
    createdBy: postedBy,
    autoPost: true,
    lines: [
      { accountId: ACCT.REVENUE,     debit: netRevenue, credit: 0,                    description: "عكس إيراد - إشعار دائن", partyType: "customer", partyId: cn.customerId },
      { accountId: ACCT.VAT_PAYABLE, debit: vatAmount,  credit: 0,                    description: "عكس ضريبة مخرجات" },
      { accountId: ACCT.RECEIVABLES, debit: 0,          credit: netRevenue + vatAmount, description: "تخفيض ذمم مدينة", partyType: "customer", partyId: cn.customerId },
    ],
  });

  await db.execute(sql`
    UPDATE customers SET balance = balance - ${Number(cn.totalAmount)} WHERE id = ${cn.customerId}
  `);

  await db.execute(sql`
    UPDATE credit_notes SET status = 'posted', journalEntryId = ${jeId},
    postedBy = ${postedBy}, postedAt = NOW(), updatedAt = NOW()
    WHERE id = ${creditNoteId}
  `);

  await writeAuditLog({
    userId: postedBy,
    action: "post",
    tableName: "credit_notes",
    recordId: creditNoteId,
    newValues: { status: "posted", journalEntryId: jeId },
  });

  return { success: true, journalEntryId: jeId };
}

// ─────────────────────────────────────────────────────────────────────────────
// C) PURCHASE RETURN (Linked to Original Purchase Invoice)
// ─────────────────────────────────────────────────────────────────────────────

export interface CreatePurchaseReturnInput {
  originalInvoiceId: number;
  warehouseId: number;
  returnReason: string;
  lines: Array<{
    originalLineId: number;
    productId: number;
    quantity: number;
    qtyInBaseUnit: number;
    unitPrice: number;
    taxRate: number;
    costSnapshot: number;
  }>;
  createdBy: number;
  notes?: string;
}

export async function createPurchaseReturn(input: CreatePurchaseReturnInput) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [origRow] = await db.execute(sql`
    SELECT * FROM purchase_invoices WHERE id = ${input.originalInvoiceId}
    AND type = 'purchase' AND status = 'posted' LIMIT 1
  `);
  if (!origRow) throw new Error("Original purchase invoice not found or not posted");
  const orig = origRow as any;

  // Validate quantities
  for (const line of input.lines) {
    const [origLine] = await db.execute(sql`
      SELECT quantity FROM purchase_invoice_lines
      WHERE id = ${line.originalLineId} AND invoiceId = ${input.originalInvoiceId} LIMIT 1
    `);
    if (!origLine) throw new Error(`Original purchase line ${line.originalLineId} not found`);

    const [alreadyRet] = await db.execute(sql`
      SELECT COALESCE(SUM(pil.quantity), 0) as returnedQty
      FROM purchase_invoice_lines pil
      JOIN purchase_invoices pi ON pi.id = pil.invoiceId
      WHERE pi.originalInvoiceId = ${input.originalInvoiceId}
      AND pi.type = 'return' AND pi.status = 'posted'
      AND pil.productId = ${line.productId}
    `);
    const alreadyReturnedQty = Number((alreadyRet as any)?.returnedQty ?? 0);
    const origQty = Number((origLine as any)?.quantity ?? 0);
    if (alreadyReturnedQty + line.quantity > origQty) {
      throw new Error(`Purchase return qty exceeds available for product ${line.productId}`);
    }
  }

  const subtotal = input.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const taxAmount = input.lines.reduce(
    (s, l) => s + (l.quantity * l.unitPrice * l.taxRate) / 100, 0
  );
  const totalAmount = subtotal + taxAmount;

  const returnNumber = await generateDocNumber(db, "PRET", "purchase_invoices", "invoiceNumber");

  const retResult = await db.execute(sql`
    INSERT INTO purchase_invoices (
      invoiceNumber, type, supplierId, warehouseId,
      invoiceDate, subtotal, taxAmount, totalAmount,
      paidAmount, remainingAmount, status,
      originalInvoiceId, returnReason, notes, createdBy, createdAt, updatedAt
    ) VALUES (
      ${returnNumber}, 'return', ${orig.supplierId}, ${input.warehouseId},
      NOW(), ${subtotal.toFixed(4)}, ${taxAmount.toFixed(4)}, ${totalAmount.toFixed(4)},
      0, 0, 'draft',
      ${input.originalInvoiceId}, ${input.returnReason},
      ${input.notes ?? null}, ${input.createdBy}, NOW(), NOW()
    )
  `);
  const returnInvoiceId = (retResult as any).insertId;

  for (const line of input.lines) {
    const lineTax = (line.quantity * line.unitPrice * line.taxRate) / 100;
    const lineTotal = line.quantity * line.unitPrice + lineTax;
    await db.execute(sql`
      INSERT INTO purchase_invoice_lines (
        invoiceId, productId, quantity, unitPrice, taxRate, taxAmount, lineTotal, costSnapshot
      ) VALUES (
        ${returnInvoiceId}, ${line.productId}, ${line.quantity},
        ${line.unitPrice}, ${line.taxRate},
        ${lineTax.toFixed(4)}, ${lineTotal.toFixed(4)}, ${line.costSnapshot}
      )
    `);
  }

  return { returnInvoiceId, returnNumber };
}

export async function postPurchaseReturn(returnInvoiceId: number, postedBy: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [invRow] = await db.execute(sql`
    SELECT * FROM purchase_invoices WHERE id = ${returnInvoiceId}
    AND type = 'return' AND status = 'draft' LIMIT 1
  `);
  if (!invRow) throw new Error("Purchase return not found or already posted");
  const inv = invRow as any;

  const lines = await db.execute(sql`
    SELECT * FROM purchase_invoice_lines WHERE invoiceId = ${returnInvoiceId}
  `);
  const lineArr = Array.isArray(lines) ? lines : (lines as any).rows ?? [];

  const netAmount = Number(inv.subtotal);
  const vatAmount = Number(inv.taxAmount);

  // Journal: DR AP, CR Inventory, CR VAT Input
  const jeNumber = await getNextJournalNumber("PRET");
  const jeId = await createJournalEntry({
    entryNumber: jeNumber,
    description: `مرتجع مشتريات: ${inv.invoiceNumber}`,
    referenceType: "purchase_return",
    referenceId: returnInvoiceId,
    createdBy: postedBy,
    autoPost: true,
    lines: [
      { accountId: ACCT.PAYABLES,   debit: netAmount + vatAmount, credit: 0,          description: "تخفيض ذمم دائنة", partyType: "supplier", partyId: inv.supplierId },
      { accountId: ACCT.INVENTORY,  debit: 0,                     credit: netAmount,  description: "تخفيض مخزون" },
      { accountId: ACCT.VAT_PAYABLE, debit: 0,                    credit: vatAmount,  description: "عكس ضريبة مدخلات" },
    ],
  });

  // Reduce inventory and recalculate moving average
  for (const line of lineArr) {
    const l = line as any;
    const qtyInBase = Number(l.quantity);

    const [invRow2] = await db.execute(sql`
      SELECT quantity, averageCost FROM inventory
      WHERE productId = ${l.productId} AND warehouseId = ${inv.warehouseId} LIMIT 1
    `);
    const invData = invRow2 as any;

    if (invData && Number(invData.quantity) >= qtyInBase) {
      const currentQty = Number(invData.quantity);
      const currentAvgCost = Number(invData.averageCost ?? 0);
      const newQty = currentQty - qtyInBase;
      let newAvgCost = currentAvgCost;
      if (newQty > 0) {
        newAvgCost = (currentQty * currentAvgCost - qtyInBase * Number(l.costSnapshot)) / newQty;
        if (newAvgCost < 0) newAvgCost = 0;
      }
      await db.execute(sql`
        UPDATE inventory SET quantity = ${newQty}, averageCost = ${newAvgCost.toFixed(6)}
        WHERE productId = ${l.productId} AND warehouseId = ${inv.warehouseId}
      `);
    } else {
      await createAlert(db, {
        alertType: "negative_stock_attempt",
        severity: "warning",
        entityType: "product",
        entityId: l.productId,
        message: `مرتجع مشتريات: محاولة تخفيض مخزون صنف ${l.productId} إلى سالب`,
        createdBy: postedBy,
      });
      await db.execute(sql`
        UPDATE inventory SET quantity = quantity - ${qtyInBase}
        WHERE productId = ${l.productId} AND warehouseId = ${inv.warehouseId}
      `);
    }

    await db.execute(sql`
      INSERT INTO inventory_movements (
        productId, warehouseId, movementType, quantity, unitCost,
        totalCost, reference, notes, createdBy, createdAt
      ) VALUES (
        ${l.productId}, ${inv.warehouseId}, 'purchase_return', ${-qtyInBase},
        ${l.costSnapshot}, ${(-Number(l.costSnapshot) * qtyInBase).toFixed(4)},
        ${inv.invoiceNumber}, 'مرتجع مشتريات', ${postedBy}, NOW()
      )
    `);
  }

  // Update AP balance
  await db.execute(sql`
    UPDATE suppliers SET balance = balance - ${Number(inv.totalAmount)} WHERE id = ${inv.supplierId}
  `);

  await db.execute(sql`
    UPDATE purchase_invoices SET status = 'posted', postedBy = ${postedBy}, postedAt = NOW(), updatedAt = NOW()
    WHERE id = ${returnInvoiceId}
  `);

  await writeAuditLog({
    userId: postedBy,
    action: "post",
    tableName: "purchase_invoices",
    recordId: returnInvoiceId,
    newValues: { status: "posted", journalEntryId: jeId },
  });

  return { success: true, journalEntryId: jeId };
}
