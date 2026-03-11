/**
 * Advanced Inventory Control Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles:
 *  1. Warehouse Transfers (inter-warehouse, with cost preservation)
 *  2. Stock Count Sessions (physical count vs system)
 *  3. Stock Adjustments (gain/loss with GL impact)
 *  4. Product Card (full movement history per product)
 *
 * Rules:
 *  - Transfers preserve cost_snapshot (no revaluation on transfer)
 *  - Count adjustments use current average cost for GL impact
 *  - Negative stock blocked by default (configurable per product)
 *  - All movements logged in inventory_movements
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";
import {
  createJournalEntry,
  getNextJournalNumber,
  writeAuditLog,
} from "../accounting-engine";

const ACCT = {
  INVENTORY:       6,
  INVENTORY_ADJ:  25,  // Inventory Adjustment account (gain/loss)
  COGS:           23,
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. WAREHOUSE TRANSFER
// ─────────────────────────────────────────────────────────────────────────────

export interface TransferLine {
  productId: number;
  quantity: number;
  unitId?: number;
  unitName?: string;
  unitConversionRatio?: number;
  notes?: string;
}

export interface CreateTransferInput {
  fromWarehouseId: number;
  toWarehouseId: number;
  lines: TransferLine[];
  reason?: string;
  notes?: string;
  createdBy: number;
}

export async function createWarehouseTransfer(input: CreateTransferInput) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new Error("Source and destination warehouses must be different");
  }

  // Validate stock availability
  for (const line of input.lines) {
    const ratio = line.unitConversionRatio ?? 1;
    const qtyInBase = line.quantity * ratio;

    const [invRow] = await db.execute(sql`
      SELECT quantity, averageCost FROM inventory
      WHERE productId = ${line.productId} AND warehouseId = ${input.fromWarehouseId} LIMIT 1
    `);
    const inv = invRow as any;
    if (!inv || Number(inv.quantity) < qtyInBase) {
      throw new Error(
        `Insufficient stock for product ${line.productId}: available ${inv?.quantity ?? 0}, requested ${qtyInBase}`
      );
    }
  }

  const year = new Date().getFullYear();
  const [cntRow] = await db.execute(sql.raw(
    `SELECT COUNT(*) + 1 as cnt FROM warehouse_transfers WHERE transferNumber LIKE 'TRF-${year}-%'`
  ));
  const cnt = Number((cntRow as any)?.cnt ?? 1);
  const transferNumber = `TRF-${year}-${String(cnt).padStart(5, "0")}`;

  const result = await db.execute(sql`
    INSERT INTO warehouse_transfers (
      transferNumber, fromWarehouseId, toWarehouseId,
      transferDate, status, reason, notes, createdBy, createdAt, updatedAt
    ) VALUES (
      ${transferNumber}, ${input.fromWarehouseId}, ${input.toWarehouseId},
      NOW(), 'draft', ${input.reason ?? null}, ${input.notes ?? null},
      ${input.createdBy}, NOW(), NOW()
    )
  `);
  const transferId = (result as any).insertId;

  for (const line of input.lines) {
    const ratio = line.unitConversionRatio ?? 1;
    const qtyInBase = line.quantity * ratio;

    // Get current cost snapshot from source warehouse
    const [invRow] = await db.execute(sql`
      SELECT averageCost FROM inventory
      WHERE productId = ${line.productId} AND warehouseId = ${input.fromWarehouseId} LIMIT 1
    `);
    const costSnapshot = Number((invRow as any)?.averageCost ?? 0);

    await db.execute(sql`
      INSERT INTO warehouse_transfer_lines (
        transferId, productId, quantity, unitId, unitName,
        unitConversionRatio, qtyInBaseUnit, costSnapshot, notes
      ) VALUES (
        ${transferId}, ${line.productId}, ${line.quantity},
        ${line.unitId ?? null}, ${line.unitName ?? null},
        ${ratio}, ${qtyInBase}, ${costSnapshot.toFixed(6)},
        ${line.notes ?? null}
      )
    `);
  }

  return { transferId, transferNumber };
}

export async function postWarehouseTransfer(transferId: number, postedBy: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [tRow] = await db.execute(sql`
    SELECT * FROM warehouse_transfers WHERE id = ${transferId} AND status = 'draft' LIMIT 1
  `);
  if (!tRow) throw new Error("Transfer not found or already posted");
  const transfer = tRow as any;

  const lines = await db.execute(sql`
    SELECT * FROM warehouse_transfer_lines WHERE transferId = ${transferId}
  `);
  const lineArr = Array.isArray(lines) ? lines : (lines as any).rows ?? [];

  // Process each line: deduct from source, add to destination
  for (const line of lineArr) {
    const l = line as any;
    const qtyInBase = Number(l.qtyInBaseUnit);
    const costSnapshot = Number(l.costSnapshot);

    // Deduct from source
    await db.execute(sql`
      UPDATE inventory SET quantity = quantity - ${qtyInBase}
      WHERE productId = ${l.productId} AND warehouseId = ${transfer.fromWarehouseId}
    `);

    // Add to destination (upsert)
    const [destInv] = await db.execute(sql`
      SELECT id, quantity, averageCost FROM inventory
      WHERE productId = ${l.productId} AND warehouseId = ${transfer.toWarehouseId} LIMIT 1
    `);

    if (destInv) {
      const destData = destInv as any;
      const currentQty = Number(destData.quantity);
      const currentAvg = Number(destData.averageCost ?? 0);
      const newQty = currentQty + qtyInBase;
      // Weighted average on receipt
      const newAvg = newQty > 0
        ? (currentQty * currentAvg + qtyInBase * costSnapshot) / newQty
        : costSnapshot;

      await db.execute(sql`
        UPDATE inventory SET quantity = ${newQty}, averageCost = ${newAvg.toFixed(6)}
        WHERE productId = ${l.productId} AND warehouseId = ${transfer.toWarehouseId}
      `);
    } else {
      await db.execute(sql`
        INSERT INTO inventory (productId, warehouseId, quantity, averageCost, createdAt, updatedAt)
        VALUES (${l.productId}, ${transfer.toWarehouseId}, ${qtyInBase}, ${costSnapshot.toFixed(6)}, NOW(), NOW())
      `);
    }

    // Log movements
    await db.execute(sql`
      INSERT INTO inventory_movements (
        productId, warehouseId, movementType, quantity, unitCost,
        totalCost, reference, notes, createdBy, createdAt
      ) VALUES (
        ${l.productId}, ${transfer.fromWarehouseId}, 'transfer_out', ${-qtyInBase},
        ${costSnapshot}, ${(-costSnapshot * qtyInBase).toFixed(4)},
        ${transfer.transferNumber}, 'نقل مخزون صادر', ${postedBy}, NOW()
      )
    `);

    await db.execute(sql`
      INSERT INTO inventory_movements (
        productId, warehouseId, movementType, quantity, unitCost,
        totalCost, reference, notes, createdBy, createdAt
      ) VALUES (
        ${l.productId}, ${transfer.toWarehouseId}, 'transfer_in', ${qtyInBase},
        ${costSnapshot}, ${(costSnapshot * qtyInBase).toFixed(4)},
        ${transfer.transferNumber}, 'نقل مخزون وارد', ${postedBy}, NOW()
      )
    `);
  }

  // Note: Warehouse transfers are internal movements – no GL impact
  // (same inventory account, just different location)

  await db.execute(sql`
    UPDATE warehouse_transfers SET status = 'posted', postedBy = ${postedBy}, postedAt = NOW(), updatedAt = NOW()
    WHERE id = ${transferId}
  `);

  await writeAuditLog({
    userId: postedBy,
    action: "post",
    tableName: "warehouse_transfers",
    recordId: transferId,
    newValues: { status: "posted" },
  });

  return { success: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. STOCK COUNT SESSION
// ─────────────────────────────────────────────────────────────────────────────

export async function createStockCountSession(params: {
  warehouseId: number;
  productIds?: number[];
  notes?: string;
  createdBy: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const year = new Date().getFullYear();
  const [cntRow] = await db.execute(sql.raw(
    `SELECT COUNT(*) + 1 as cnt FROM stock_count_sessions WHERE sessionNumber LIKE 'SCS-${year}-%'`
  ));
  const cnt = Number((cntRow as any)?.cnt ?? 1);
  const sessionNumber = `SCS-${year}-${String(cnt).padStart(5, "0")}`;

  const result = await db.execute(sql`
    INSERT INTO stock_count_sessions (
      sessionNumber, warehouseId, countDate, status, notes, createdBy, createdAt, updatedAt
    ) VALUES (
      ${sessionNumber}, ${params.warehouseId}, NOW(), 'open',
      ${params.notes ?? null}, ${params.createdBy}, NOW(), NOW()
    )
  `);
  const sessionId = (result as any).insertId;

  // Load current system quantities for all products in warehouse (or specified products)
  let inventoryRows: any[];
  if (params.productIds && params.productIds.length > 0) {
    const ids = params.productIds.join(",");
    const rows = await db.execute(sql.raw(
      `SELECT productId, quantity, averageCost FROM inventory WHERE warehouseId = ${params.warehouseId} AND productId IN (${ids})`
    ));
    inventoryRows = Array.isArray(rows) ? rows : (rows as any).rows ?? [];
  } else {
    const rows = await db.execute(sql`
      SELECT productId, quantity, averageCost FROM inventory WHERE warehouseId = ${params.warehouseId}
    `);
    inventoryRows = Array.isArray(rows) ? rows : (rows as any).rows ?? [];
  }

  for (const inv of inventoryRows) {
    const i = inv as any;
    await db.execute(sql`
      INSERT INTO stock_count_lines (
        sessionId, productId, systemQty, costSnapshot, notes
      ) VALUES (
        ${sessionId}, ${i.productId}, ${i.quantity}, ${i.averageCost ?? 0}, NULL
      )
    `);
  }

  return { sessionId, sessionNumber, lineCount: inventoryRows.length };
}

export async function updateStockCountLine(params: {
  sessionId: number;
  productId: number;
  physicalQty: number;
  notes?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Verify session is still open/counting
  const [session] = await db.execute(sql`
    SELECT status FROM stock_count_sessions WHERE id = ${params.sessionId} LIMIT 1
  `);
  const sess = session as any;
  if (!sess || !["open", "counting"].includes(sess.status)) {
    throw new Error("Session is not in an editable state");
  }

  // Update session status to counting
  await db.execute(sql`
    UPDATE stock_count_sessions SET status = 'counting', updatedAt = NOW()
    WHERE id = ${params.sessionId} AND status = 'open'
  `);

  const adjustmentType = params.physicalQty > 0 ? "gain" :
                         params.physicalQty < 0 ? "loss" : "none";

  await db.execute(sql`
    UPDATE stock_count_lines
    SET physicalQty = ${params.physicalQty},
        adjustmentType = ${adjustmentType},
        notes = ${params.notes ?? null}
    WHERE sessionId = ${params.sessionId} AND productId = ${params.productId}
  `);

  return { success: true };
}

export async function postStockCountSession(sessionId: number, postedBy: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [sessRow] = await db.execute(sql`
    SELECT * FROM stock_count_sessions WHERE id = ${sessionId}
    AND status IN ('counting', 'review') LIMIT 1
  `);
  if (!sessRow) throw new Error("Session not found or not in countable state");
  const sess = sessRow as any;

  const lines = await db.execute(sql`
    SELECT * FROM stock_count_lines WHERE sessionId = ${sessionId} AND physicalQty IS NOT NULL
  `);
  const lineArr = Array.isArray(lines) ? lines : (lines as any).rows ?? [];

  let totalVarianceValue = 0;
  const jeLines: Array<{ accountId: number; debit: number; credit: number; description: string }> = [];

  for (const line of lineArr) {
    const l = line as any;
    const varianceQty = Number(l.physicalQty) - Number(l.systemQty);
    const varianceValue = varianceQty * Number(l.costSnapshot);
    totalVarianceValue += varianceValue;

    if (Math.abs(varianceQty) < 0.0001) continue; // No adjustment needed

    // Update inventory to physical count
    await db.execute(sql`
      UPDATE inventory SET quantity = ${Number(l.physicalQty)}
      WHERE productId = ${l.productId} AND warehouseId = ${sess.warehouseId}
    `);

    // Log movement
    await db.execute(sql`
      INSERT INTO inventory_movements (
        productId, warehouseId, movementType, quantity, unitCost,
        totalCost, reference, notes, createdBy, createdAt
      ) VALUES (
        ${l.productId}, ${sess.warehouseId},
        ${varianceQty > 0 ? 'count_gain' : 'count_loss'},
        ${varianceQty}, ${l.costSnapshot},
        ${varianceValue.toFixed(4)},
        ${sess.sessionNumber}, 'تسوية جرد مخزون', ${postedBy}, NOW()
      )
    `);

    // Build GL lines
    if (varianceQty > 0) {
      // Gain: DR Inventory, CR Inventory Adjustment
      jeLines.push({ accountId: ACCT.INVENTORY, debit: Math.abs(varianceValue), credit: 0, description: `مكسب جرد: صنف ${l.productId}` });
      jeLines.push({ accountId: ACCT.INVENTORY_ADJ, debit: 0, credit: Math.abs(varianceValue), description: `مكسب جرد: صنف ${l.productId}` });
    } else {
      // Loss: DR Inventory Adjustment, CR Inventory
      jeLines.push({ accountId: ACCT.INVENTORY_ADJ, debit: Math.abs(varianceValue), credit: 0, description: `خسارة جرد: صنف ${l.productId}` });
      jeLines.push({ accountId: ACCT.INVENTORY, debit: 0, credit: Math.abs(varianceValue), description: `خسارة جرد: صنف ${l.productId}` });
    }
  }

  let jeId: number | null = null;
  if (jeLines.length > 0) {
    const jeNumber = await getNextJournalNumber("SCS");
    jeId = await createJournalEntry({
      entryNumber: jeNumber,
      description: `تسوية جرد مخزون: ${sess.sessionNumber}`,
      referenceType: "stock_count",
      referenceId: sessionId,
      createdBy: postedBy,
      autoPost: true,
      lines: jeLines,
    });
  }

  await db.execute(sql`
    UPDATE stock_count_sessions
    SET status = 'posted', totalVarianceValue = ${totalVarianceValue.toFixed(4)},
        journalEntryId = ${jeId}, postedBy = ${postedBy}, postedAt = NOW(), updatedAt = NOW()
    WHERE id = ${sessionId}
  `);

  return { success: true, totalVarianceValue, journalEntryId: jeId };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. PRODUCT CARD (Full Movement History)
// ─────────────────────────────────────────────────────────────────────────────

export interface ProductCardFilter {
  productId: number;
  warehouseId?: number;
  fromDate?: Date;
  toDate?: Date;
  movementTypes?: string[];
  page?: number;
  pageSize?: number;
}

export async function getProductCard(filter: ProductCardFilter) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const page = filter.page ?? 1;
  const pageSize = filter.pageSize ?? 50;
  const offset = (page - 1) * pageSize;

  // Build conditions
  const conditions: string[] = [`im.productId = ${filter.productId}`];
  if (filter.warehouseId) conditions.push(`im.warehouseId = ${filter.warehouseId}`);
  if (filter.fromDate) conditions.push(`im.createdAt >= '${filter.fromDate.toISOString().slice(0, 10)}'`);
  if (filter.toDate) conditions.push(`im.createdAt <= '${filter.toDate.toISOString().slice(0, 10)} 23:59:59'`);
  if (filter.movementTypes?.length) {
    conditions.push(`im.movementType IN (${filter.movementTypes.map(t => `'${t}'`).join(",")})`);
  }

  const whereClause = conditions.join(" AND ");

  const movements = await db.execute(sql.raw(`
    SELECT
      im.id,
      im.movementType,
      im.quantity,
      im.unitCost,
      im.totalCost,
      im.reference,
      im.notes,
      im.createdAt,
      w.name as warehouseName,
      p.name as productName,
      p.code as productCode,
      u.name as createdByName
    FROM inventory_movements im
    LEFT JOIN warehouses w ON w.id = im.warehouseId
    LEFT JOIN products p ON p.id = im.productId
    LEFT JOIN users u ON u.id = im.createdBy
    WHERE ${whereClause}
    ORDER BY im.createdAt DESC
    LIMIT ${pageSize} OFFSET ${offset}
  `));

  const [countRow] = await db.execute(sql.raw(`
    SELECT COUNT(*) as total FROM inventory_movements im WHERE ${whereClause}
  `));

  // Running balance calculation
  const allMovements = await db.execute(sql.raw(`
    SELECT quantity FROM inventory_movements im
    WHERE ${whereClause}
    ORDER BY im.createdAt ASC
  `));

  // Get current balance
  const balanceConditions: string[] = [`productId = ${filter.productId}`];
  if (filter.warehouseId) balanceConditions.push(`warehouseId = ${filter.warehouseId}`);

  const balanceRows = await db.execute(sql.raw(`
    SELECT SUM(quantity) as totalQty, AVG(averageCost) as avgCost
    FROM inventory WHERE ${balanceConditions.join(" AND ")}
  `));

  const movArr = Array.isArray(movements) ? movements : (movements as any).rows ?? [];
  const total = Number((countRow as any)?.total ?? 0);
  const balance = balanceRows as any;

  return {
    movements: movArr,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    currentBalance: {
      quantity: Number((Array.isArray(balance) ? balance[0] : balance)?.totalQty ?? 0),
      averageCost: Number((Array.isArray(balance) ? balance[0] : balance)?.avgCost ?? 0),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. STOCK ADJUSTMENT (Direct)
// ─────────────────────────────────────────────────────────────────────────────

export async function createStockAdjustment(params: {
  productId: number;
  warehouseId: number;
  adjustmentQty: number;  // positive = gain, negative = loss
  reason: string;
  notes?: string;
  createdBy: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [invRow] = await db.execute(sql`
    SELECT quantity, averageCost FROM inventory
    WHERE productId = ${params.productId} AND warehouseId = ${params.warehouseId} LIMIT 1
  `);
  const inv = invRow as any;
  if (!inv) throw new Error("Product not found in warehouse");

  const currentQty = Number(inv.quantity);
  const avgCost = Number(inv.averageCost ?? 0);
  const newQty = currentQty + params.adjustmentQty;

  if (newQty < 0) {
    throw new Error(`Adjustment would result in negative stock: ${newQty}`);
  }

  const adjustmentValue = Math.abs(params.adjustmentQty) * avgCost;

  // Update inventory
  await db.execute(sql`
    UPDATE inventory SET quantity = ${newQty}
    WHERE productId = ${params.productId} AND warehouseId = ${params.warehouseId}
  `);

  // Log movement
  await db.execute(sql`
    INSERT INTO inventory_movements (
      productId, warehouseId, movementType, quantity, unitCost,
      totalCost, reference, notes, createdBy, createdAt
    ) VALUES (
      ${params.productId}, ${params.warehouseId},
      ${params.adjustmentQty > 0 ? 'adjustment_gain' : 'adjustment_loss'},
      ${params.adjustmentQty}, ${avgCost},
      ${(params.adjustmentQty * avgCost).toFixed(4)},
      'ADJ', ${params.reason}, ${params.createdBy}, NOW()
    )
  `);

  // GL entry
  const jeNumber = await getNextJournalNumber("ADJ");
  const jeId = await createJournalEntry({
    entryNumber: jeNumber,
    description: `تسوية مخزون: ${params.reason}`,
    referenceType: "stock_adjustment",
    referenceId: params.productId,
    createdBy: params.createdBy,
    autoPost: true,
    lines: params.adjustmentQty > 0
      ? [
          { accountId: ACCT.INVENTORY, debit: adjustmentValue, credit: 0, description: "مكسب تسوية مخزون" },
          { accountId: ACCT.INVENTORY_ADJ, debit: 0, credit: adjustmentValue, description: "مكسب تسوية مخزون" },
        ]
      : [
          { accountId: ACCT.INVENTORY_ADJ, debit: adjustmentValue, credit: 0, description: "خسارة تسوية مخزون" },
          { accountId: ACCT.INVENTORY, debit: 0, credit: adjustmentValue, description: "خسارة تسوية مخزون" },
        ],
  });

  return { success: true, newQty, adjustmentValue, journalEntryId: jeId };
}
