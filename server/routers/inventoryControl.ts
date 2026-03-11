/**
 * Inventory Control Router — Enterprise
 * Covers: Warehouse Transfers, Stock Count Sessions, Inventory Adjustments, Item Card
 * All operations are immutable after posting (reversal + repost only).
 */
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  warehouseTransfers, warehouseTransferLines,
  stockCountSessions, stockCountLines,
  inventoryAdjustments, inventoryAdjustmentLines,
  inventory, inventoryMovements, products, warehouses, units, productUnits, settings,
} from "../../drizzle/schema";
import { eq, and, sql, desc, asc, gte, lte, count } from "drizzle-orm";
import { z } from "zod";
import { createJournalEntry, postTransferJournalEntry } from "../accounting-engine";

// ─── Account IDs ────────────────────────────────────────────────────────────
const ACCOUNTS = {
  INVENTORY:          6,   // 1104 - المخزون
  INVENTORY_GAIN:     29,  // 4102 - مكاسب تسوية المخزون (inserted above)
  SHRINKAGE_LOSS:     30,  // 5106 - خسائر تقلص المخزون (inserted above)
  DISPOSAL_LOSS:      27,  // 5105 - خسائر التالف والهالك
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function getNextNumber(prefix: string, table: "warehouse_transfers" | "stock_count_sessions" | "inventory_adjustments"): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const col = table === "warehouse_transfers" ? "transferNumber"
            : table === "stock_count_sessions" ? "sessionNumber"
            : "adjustmentNumber";
  const result = await db.execute(sql`SELECT COUNT(*) as cnt FROM ${sql.raw(table)}`);
  const cnt = Number((result as any)[0]?.cnt ?? 0);
  const seq = String(cnt + 1).padStart(5, "0");
  return `${prefix}-${new Date().getFullYear()}-${seq}`;
}

async function getInventoryQty(db: any, productId: number, warehouseId: number): Promise<number> {
  const result = await db.execute(sql`
    SELECT COALESCE(quantity, 0) as qty FROM inventory
    WHERE productId = ${productId} AND warehouseId = ${warehouseId}
  `);
  return Number((result as any)[0]?.qty ?? 0);
}

async function getAvgCost(db: any, productId: number, warehouseId: number): Promise<number> {
  const result = await db.execute(sql`
    SELECT COALESCE(avgCost, 0) as avgCost FROM inventory
    WHERE productId = ${productId} AND warehouseId = ${warehouseId}
  `);
  return Number((result as any)[0]?.avgCost ?? 0);
}

async function updateInventory(db: any, productId: number, warehouseId: number, deltaQty: number, newAvgCost?: number) {
  if (newAvgCost !== undefined) {
    await db.execute(sql`
      INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
      VALUES (${productId}, ${warehouseId}, ${deltaQty}, ${newAvgCost})
      ON DUPLICATE KEY UPDATE
        quantity = quantity + ${deltaQty},
        avgCost = ${newAvgCost},
        updatedAt = NOW()
    `);
  } else {
    await db.execute(sql`
      INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
      VALUES (${productId}, ${warehouseId}, ${deltaQty}, 0)
      ON DUPLICATE KEY UPDATE
        quantity = quantity + ${deltaQty},
        updatedAt = NOW()
    `);
  }
}

async function recordMovement(db: any, params: {
  productId: number; warehouseId: number; type: string;
  quantity: number; unitCost: number; totalCost: number;
  referenceType: string; referenceId: number; notes?: string; createdBy?: number;
}) {
  await db.execute(sql`
    INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy, createdAt)
    VALUES (${params.productId}, ${params.warehouseId}, ${params.type}, ${params.quantity},
            ${params.unitCost}, ${params.totalCost}, ${params.referenceType}, ${params.referenceId},
            ${params.notes ?? null}, ${params.createdBy ?? null}, NOW())
  `);
}

async function getAccountIds(db: any): Promise<{ inventoryGain: number; shrinkageLoss: number }> {
  const result = await db.execute(sql`SELECT id, code FROM accounts WHERE code IN ('4102','5106')`);
  const rows = result as any[];
  const gainRow = rows.find((r: any) => r.code === "4102");
  const lossRow = rows.find((r: any) => r.code === "5106");
  return {
    inventoryGain: gainRow?.id ?? ACCOUNTS.INVENTORY_GAIN,
    shrinkageLoss: lossRow?.id ?? ACCOUNTS.SHRINKAGE_LOSS,
  };
}

// ─── Line input schema ────────────────────────────────────────────────────────
const transferLineSchema = z.object({
  productId: z.number(),
  unitId: z.number(),
  quantity: z.number().positive(),
  notes: z.string().optional(),
});

const countLineSchema = z.object({
  productId: z.number(),
  unitId: z.number(),
  physicalQty: z.number().min(0),
  reason: z.string().optional(),
});

const adjustLineSchema = z.object({
  productId: z.number(),
  unitId: z.number(),
  quantity: z.number().positive(),
  notes: z.string().optional(),
});

// ─── Router ───────────────────────────────────────────────────────────────────
export const inventoryControlRouter = router({

  // ═══════════════════════════════════════════════════════════════════════════
  // WAREHOUSE TRANSFERS
  // ═══════════════════════════════════════════════════════════════════════════

  listTransfers: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(20) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const offset = (input.page - 1) * input.limit;
      const rows = await db.execute(sql`
        SELECT wt.*, fw.nameAr as fromWarehouseName, tw.nameAr as toWarehouseName,
               u.nameAr as createdByName
        FROM warehouse_transfers wt
        JOIN warehouses fw ON wt.fromWarehouseId = fw.id
        JOIN warehouses tw ON wt.toWarehouseId = tw.id
        LEFT JOIN users u ON wt.createdBy = u.id
        ORDER BY wt.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const total = await db.execute(sql`SELECT COUNT(*) as cnt FROM warehouse_transfers`);
      return { data: rows as any[], total: Number((total as any)[0]?.cnt ?? 0) };
    }),

  getTransfer: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [header] = await db.execute(sql`
        SELECT wt.*, fw.nameAr as fromWarehouseName, tw.nameAr as toWarehouseName
        FROM warehouse_transfers wt
        JOIN warehouses fw ON wt.fromWarehouseId = fw.id
        JOIN warehouses tw ON wt.toWarehouseId = tw.id
        WHERE wt.id = ${input.id}
      `) as any[];
      if (!header) throw new Error("Transfer not found");
      const lines = await db.execute(sql`
        SELECT wtl.*, p.nameAr as productName, p.code as productCode
        FROM warehouse_transfer_lines wtl
        JOIN products p ON wtl.productId = p.id
        WHERE wtl.transferId = ${input.id}
        ORDER BY wtl.sortOrder
      `);
      return { ...header, lines: lines as any[] };
    }),

  saveDraftTransfer: protectedProcedure
    .input(z.object({
      id: z.number().optional(),
      fromWarehouseId: z.number(),
      toWarehouseId: z.number(),
      transferDate: z.number(),
      reference: z.string().optional(),
      notes: z.string().optional(),
      lines: z.array(transferLineSchema),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      if (input.fromWarehouseId === input.toWarehouseId) {
        throw new Error("المستودع المصدر والمستودع الهدف يجب أن يكونا مختلفين");
      }

      // Fetch unit conversion ratios
      const enrichedLines = await Promise.all(input.lines.map(async (line, idx) => {
        const unitRow = await db.execute(sql`
          SELECT conversion_ratio_to_base FROM product_units
          WHERE productId = ${line.productId} AND unitId = ${line.unitId}
          LIMIT 1
        `);
        const ratio = Number((unitRow as any)[0]?.conversion_ratio_to_base ?? 1);
        const unitNameRow = await db.execute(sql`SELECT name FROM units WHERE id = ${line.unitId} LIMIT 1`);
        const unitName = (unitNameRow as any)[0]?.name ?? "";
        return {
          ...line,
          unitConversionRatio: ratio,
          unitName,
          baseQuantity: line.quantity * ratio,
          sortOrder: idx,
        };
      }));

      if (input.id) {
        // Update existing draft
        const [existing] = await db.execute(sql`SELECT status FROM warehouse_transfers WHERE id = ${input.id}`) as any[];
        if (!existing) throw new Error("Transfer not found");
        if (existing.status === "posted") throw new Error("لا يمكن تعديل أمر تحويل مرحَّل");
        await db.execute(sql`
          UPDATE warehouse_transfers SET
            fromWarehouseId = ${input.fromWarehouseId}, toWarehouseId = ${input.toWarehouseId},
            transferDate = ${input.transferDate}, reference = ${input.reference ?? null},
            notes = ${input.notes ?? null}, updatedAt = ${Date.now()}
          WHERE id = ${input.id}
        `);
        await db.execute(sql`DELETE FROM warehouse_transfer_lines WHERE transferId = ${input.id}`);
        for (const line of enrichedLines) {
          await db.execute(sql`
            INSERT INTO warehouse_transfer_lines (transferId, productId, unitId, unitName, unitConversionRatio, quantity, baseQuantity, notes, sortOrder)
            VALUES (${input.id}, ${line.productId}, ${line.unitId}, ${line.unitName}, ${line.unitConversionRatio}, ${line.quantity}, ${line.baseQuantity}, ${line.notes ?? null}, ${line.sortOrder})
          `);
        }
        return { id: input.id };
      } else {
        const transferNumber = await getNextNumber("TRF", "warehouse_transfers");
        const result = await db.execute(sql`
          INSERT INTO warehouse_transfers (transferNumber, fromWarehouseId, toWarehouseId, transferDate, reference, notes, status, createdBy, createdAt, updatedAt)
          VALUES (${transferNumber}, ${input.fromWarehouseId}, ${input.toWarehouseId}, ${input.transferDate},
                  ${input.reference ?? null}, ${input.notes ?? null}, 'draft', ${ctx.user?.id ?? null}, ${Date.now()}, ${Date.now()})
        `);
        const newId = Number((result as any).insertId);
        for (const line of enrichedLines) {
          await db.execute(sql`
            INSERT INTO warehouse_transfer_lines (transferId, productId, unitId, unitName, unitConversionRatio, quantity, baseQuantity, notes, sortOrder)
            VALUES (${newId}, ${line.productId}, ${line.unitId}, ${line.unitName}, ${line.unitConversionRatio}, ${line.quantity}, ${line.baseQuantity}, ${line.notes ?? null}, ${line.sortOrder})
          `);
        }
        return { id: newId, transferNumber };
      }
    }),

  postTransfer: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [transfer] = await db.execute(sql`SELECT * FROM warehouse_transfers WHERE id = ${input.id}`) as any[];
      if (!transfer) throw new Error("Transfer not found");
      if (transfer.status === "posted") throw new Error("أمر التحويل مرحَّل بالفعل");
      if (transfer.status === "reversed") throw new Error("أمر التحويل ملغى");

      const lines = await db.execute(sql`SELECT * FROM warehouse_transfer_lines WHERE transferId = ${input.id}`) as any[];
      if (!lines.length) throw new Error("لا توجد سطور في أمر التحويل");

      // Validate available stock in source warehouse (read-only, before transaction)
      for (const line of lines) {
        const availQty = await getInventoryQty(db, line.productId, transfer.fromWarehouseId);
        const baseQty = Number(line.baseQuantity);
        if (availQty < baseQty) {
          const [prod] = await db.execute(sql`SELECT nameAr FROM products WHERE id = ${line.productId}`) as any[];
          throw new Error(`كمية غير كافية للصنف "${prod?.nameAr}": المتاح ${availQty.toFixed(4)}، المطلوب ${baseQty.toFixed(4)}`);
        }
      }

      // All writes are atomic: stock deduction, destination credit, status update, GL must all succeed.
      await (db as any).transaction(async (tx: any) => {
        let totalTransferCost = 0;

        for (const line of lines) {
          const baseQty = Number(line.baseQuantity);
          const avgCost = await getAvgCost(tx, line.productId, transfer.fromWarehouseId);
          const totalCost = avgCost * baseQty;
          totalTransferCost += totalCost;

          // Update cost snapshot
          await tx.execute(sql`
            UPDATE warehouse_transfer_lines SET costSnapshot = ${avgCost}, totalCost = ${totalCost}
            WHERE id = ${line.id}
          `);

          // Phase 4: lock source row before deduction
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${transfer.fromWarehouseId}
            FOR UPDATE
          `);

          // Decrease from source
          await updateInventory(tx, line.productId, transfer.fromWarehouseId, -baseQty);
          await recordMovement(tx, {
            productId: line.productId, warehouseId: transfer.fromWarehouseId,
            type: "transfer", quantity: -baseQty, unitCost: avgCost, totalCost: -totalCost,
            referenceType: "warehouse_transfer", referenceId: input.id,
            notes: `تحويل إلى ${transfer.toWarehouseId}`, createdBy: ctx.user?.id,
          });

          // Phase 4: lock destination row
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${transfer.toWarehouseId}
            FOR UPDATE
          `);

          // Increase in destination (preserve same avg cost)
          const destQty = await getInventoryQty(tx, line.productId, transfer.toWarehouseId);
          const destAvgCost = await getAvgCost(tx, line.productId, transfer.toWarehouseId);
          const newDestAvg = destQty > 0
            ? ((destQty * destAvgCost) + totalCost) / (destQty + baseQty)
            : avgCost;
          await updateInventory(tx, line.productId, transfer.toWarehouseId, baseQty, newDestAvg);
          await recordMovement(tx, {
            productId: line.productId, warehouseId: transfer.toWarehouseId,
            type: "transfer", quantity: baseQty, unitCost: avgCost, totalCost,
            referenceType: "warehouse_transfer", referenceId: input.id,
            notes: `تحويل من ${transfer.fromWarehouseId}`, createdBy: ctx.user?.id,
          });
        }

        // Mark as posted
        await tx.execute(sql`
          UPDATE warehouse_transfers SET status = 'posted', postedBy = ${ctx.user?.id ?? null}, postedAt = ${Date.now()}, updatedAt = ${Date.now()}
          WHERE id = ${input.id}
        `);

        // GL entry inside transaction — failure rolls back entire transfer
        if (totalTransferCost > 0) {
          await postTransferJournalEntry({
            transferId: input.id,
            transferNumber: transfer.transferNumber ?? `TRF-${input.id}`,
            fromWarehouseId: transfer.fromWarehouseId,
            toWarehouseId: transfer.toWarehouseId,
            totalCost: totalTransferCost,
            createdBy: ctx.user?.id,
          }, tx);
        }
        // Transaction commits here.
      });

      return { success: true };
    }),

  reverseTransfer: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [transfer] = await db.execute(sql`SELECT * FROM warehouse_transfers WHERE id = ${input.id}`) as any[];
      if (!transfer) throw new Error("Transfer not found");
      if (transfer.status !== "posted") throw new Error("يمكن عكس التحويلات المرحَّلة فقط");
      if (transfer.isReversed) throw new Error("أمر التحويل ملغى بالفعل");

      const lines = await db.execute(sql`SELECT * FROM warehouse_transfer_lines WHERE transferId = ${input.id}`) as any[];

      // Reverse: return stock to source, remove from destination
      for (const line of lines) {
        const baseQty = Number(line.baseQuantity);
        const costSnap = Number(line.costSnapshot);
        const totalCost = costSnap * baseQty;

        // Return to source
        await updateInventory(db, line.productId, transfer.fromWarehouseId, baseQty);
        await recordMovement(db, {
          productId: line.productId, warehouseId: transfer.fromWarehouseId,
          type: "transfer", quantity: baseQty, unitCost: costSnap, totalCost,
          referenceType: "warehouse_transfer_reversal", referenceId: input.id,
          notes: `عكس تحويل #${transfer.transferNumber}`, createdBy: ctx.user?.id,
        });

        // Remove from destination
        await updateInventory(db, line.productId, transfer.toWarehouseId, -baseQty);
        await recordMovement(db, {
          productId: line.productId, warehouseId: transfer.toWarehouseId,
          type: "transfer", quantity: -baseQty, unitCost: costSnap, totalCost: -totalCost,
          referenceType: "warehouse_transfer_reversal", referenceId: input.id,
          notes: `عكس تحويل #${transfer.transferNumber}`, createdBy: ctx.user?.id,
        });
      }

      await db.execute(sql`
        UPDATE warehouse_transfers SET status = 'reversed', isReversed = true,
          reversedBy = ${ctx.user?.id ?? null}, reversedAt = ${Date.now()}, updatedAt = ${Date.now()}
        WHERE id = ${input.id}
      `);

      return { success: true };
    }),

  // ═══════════════════════════════════════════════════════════════════════════
  // STOCK COUNT SESSIONS
  // ═══════════════════════════════════════════════════════════════════════════

  listStockCounts: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(20) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const offset = (input.page - 1) * input.limit;
      const rows = await db.execute(sql`
        SELECT scs.*, w.nameAr as warehouseName, u.nameAr as createdByName
        FROM stock_count_sessions scs
        JOIN warehouses w ON scs.warehouseId = w.id
        LEFT JOIN users u ON scs.createdBy = u.id
        ORDER BY scs.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const total = await db.execute(sql`SELECT COUNT(*) as cnt FROM stock_count_sessions`);
      return { data: rows as any[], total: Number((total as any)[0]?.cnt ?? 0) };
    }),

  getStockCount: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [header] = await db.execute(sql`
        SELECT scs.*, w.nameAr as warehouseName
        FROM stock_count_sessions scs
        JOIN warehouses w ON scs.warehouseId = w.id
        WHERE scs.id = ${input.id}
      `) as any[];
      if (!header) throw new Error("Stock count not found");
      const lines = await db.execute(sql`
        SELECT scl.*, p.nameAr as productName, p.code as productCode
        FROM stock_count_lines scl
        JOIN products p ON scl.productId = p.id
        WHERE scl.sessionId = ${input.id}
        ORDER BY scl.sortOrder
      `);
      return { ...header, lines: (lines as any[]).map(l => ({
        ...l,
        systemQty: Number(l.systemQty),
        physicalQty: l.physicalQty !== null ? Number(l.physicalQty) : null,
        differenceQty: Number(l.differenceQty),
        costSnapshot: Number(l.costSnapshot),
        adjustmentValue: Number(l.adjustmentValue),
      })) };
    }),

  createStockCount: protectedProcedure
    .input(z.object({
      warehouseId: z.number(),
      countDate: z.number(),
      notes: z.string().optional(),
      freezePosting: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const sessionNumber = await getNextNumber("CNT", "stock_count_sessions");

      const result = await db.execute(sql`
        INSERT INTO stock_count_sessions (sessionNumber, warehouseId, countDate, notes, freezePosting, status, createdBy, createdAt, updatedAt)
        VALUES (${sessionNumber}, ${input.warehouseId}, ${input.countDate}, ${input.notes ?? null},
                ${input.freezePosting}, 'draft', ${ctx.user?.id ?? null}, ${Date.now()}, ${Date.now()})
      `);
      const sessionId = Number((result as any).insertId);

      // Auto-load all products in this warehouse
      const stockRows = await db.execute(sql`
        SELECT i.productId, i.quantity, i.avgCost, p.nameAr
        FROM inventory i JOIN products p ON i.productId = p.id
        WHERE i.warehouseId = ${input.warehouseId} AND p.isActive = true
        ORDER BY p.nameAr
      `);

      let sortOrder = 0;
      for (const row of stockRows as any[]) {
        // Get base unit
        const baseUnit = await db.execute(sql`
          SELECT u.id, u.name FROM product_units pu
          JOIN units u ON pu.unitId = u.id
          WHERE pu.productId = ${row.productId} AND pu.isBaseUnit = true
          LIMIT 1
        `);
        const unitId = (baseUnit as any)[0]?.id ?? 1;
        const unitName = (baseUnit as any)[0]?.name ?? "";
        await db.execute(sql`
          INSERT INTO stock_count_lines (sessionId, productId, unitId, unitName, unitConversionRatio, systemQty, costSnapshot, sortOrder)
          VALUES (${sessionId}, ${row.productId}, ${unitId}, ${unitName}, 1, ${row.quantity}, ${row.avgCost}, ${sortOrder++})
        `);
      }

      return { id: sessionId, sessionNumber };
    }),

  updateCountLine: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      lineId: z.number(),
      physicalQty: z.number().min(0),
      reason: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [session] = await db.execute(sql`SELECT status FROM stock_count_sessions WHERE id = ${input.sessionId}`) as any[];
      if (!session) throw new Error("Session not found");
      if (session.status === "posted") throw new Error("لا يمكن تعديل جلسة جرد مرحَّلة");

      const [line] = await db.execute(sql`SELECT * FROM stock_count_lines WHERE id = ${input.lineId}`) as any[];
      if (!line) throw new Error("Line not found");

      const diff = input.physicalQty - Number(line.systemQty);
      const adjValue = diff * Number(line.costSnapshot);

      await db.execute(sql`
        UPDATE stock_count_lines SET
          physicalQty = ${input.physicalQty},
          differenceQty = ${diff},
          adjustmentValue = ${adjValue},
          reason = ${input.reason ?? null}
        WHERE id = ${input.lineId}
      `);

      // Move session to "counting" if still draft
      if (session.status === "draft") {
        await db.execute(sql`UPDATE stock_count_sessions SET status = 'counting', updatedAt = ${Date.now()} WHERE id = ${input.sessionId}`);
      }

      return { success: true };
    }),

  postStockCount: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [session] = await db.execute(sql`SELECT * FROM stock_count_sessions WHERE id = ${input.id}`) as any[];
      if (!session) throw new Error("Session not found");
      if (session.status === "posted") throw new Error("جلسة الجرد مرحَّلة بالفعل");
      if (session.status === "reversed") throw new Error("جلسة الجرد ملغاة");

      const lines = await db.execute(sql`
        SELECT * FROM stock_count_lines WHERE sessionId = ${input.id} AND physicalQty IS NOT NULL
      `) as any[];

      if (!lines.length) throw new Error("لا توجد سطور بكميات فعلية مُدخَلة");

      // Validate: non-zero differences must have reason (read-only, before transaction)
      for (const line of lines) {
        const diff = Number(line.differenceQty);
        if (diff !== 0 && !line.reason) {
          const [prod] = await db.execute(sql`SELECT nameAr FROM products WHERE id = ${line.productId}`) as any[];
          throw new Error(`يجب إدخال سبب الفرق للصنف "${prod?.nameAr}"`);
        }
      }

      const { inventoryGain, shrinkageLoss } = await getAccountIds(db);

      // All inventory updates + GL + status update must be atomic.
      // If GL creation fails the inventory adjustments roll back — no half-posted counts.
      let journalEntryId: number | undefined;

      await (db as any).transaction(async (tx: any) => {
        let totalGainValue = 0;
        let totalLossValue = 0;

        for (const line of lines) {
          const diff = Number(line.differenceQty);
          if (diff === 0) continue;

          const costSnap = Number(line.costSnapshot);
          const adjValue = Math.abs(diff * costSnap);

          if (diff < 0) {
            // Decrease: lock the row before deducting to prevent concurrent oversell
            await tx.execute(sql`
              SELECT quantity FROM inventory
              WHERE productId = ${line.productId} AND warehouseId = ${session.warehouseId}
              FOR UPDATE
            `);
          }

          if (diff > 0) {
            totalGainValue += adjValue;
            await updateInventory(tx, line.productId, session.warehouseId, diff);
            await recordMovement(tx, {
              productId: line.productId, warehouseId: session.warehouseId,
              type: "adjustment", quantity: diff, unitCost: costSnap, totalCost: adjValue,
              referenceType: "stock_count", referenceId: input.id,
              notes: line.reason, createdBy: ctx.user?.id,
            });
          } else {
            totalLossValue += adjValue;
            await updateInventory(tx, line.productId, session.warehouseId, diff);
            await recordMovement(tx, {
              productId: line.productId, warehouseId: session.warehouseId,
              type: "disposal", quantity: diff, unitCost: costSnap, totalCost: -adjValue,
              referenceType: "stock_count", referenceId: input.id,
              notes: line.reason, createdBy: ctx.user?.id,
            });
          }
        }

        // GL entry inside transaction — failure rolls back all inventory adjustments
        if (totalGainValue > 0 || totalLossValue > 0) {
          const jLines: any[] = [];
          if (totalGainValue > 0) {
            jLines.push({ accountId: ACCOUNTS.INVENTORY, description: "زيادة مخزون - جرد فعلي", debit: totalGainValue, credit: 0 });
            jLines.push({ accountId: inventoryGain, description: "مكاسب تسوية المخزون", debit: 0, credit: totalGainValue });
          }
          if (totalLossValue > 0) {
            jLines.push({ accountId: shrinkageLoss, description: "خسائر تقلص المخزون - جرد فعلي", debit: totalLossValue, credit: 0 });
            jLines.push({ accountId: ACCOUNTS.INVENTORY, description: "نقص مخزون - جرد فعلي", debit: 0, credit: totalLossValue });
          }
          journalEntryId = await createJournalEntry({
            entryNumber: `JE-CNT-${input.id}-${Date.now()}`,
            description: `قيد جرد المخزون - جلسة ${session.sessionNumber}`,
            referenceType: "stock_count",
            referenceId: input.id,
            lines: jLines,
            createdBy: ctx.user?.id,
            autoPost: true,
          }, tx);
        }

        await tx.execute(sql`
          UPDATE stock_count_sessions SET status = 'posted',
            postedBy = ${ctx.user?.id ?? null}, postedAt = ${Date.now()},
            journalEntryId = ${journalEntryId ?? null}, updatedAt = ${Date.now()}
          WHERE id = ${input.id}
        `);
        // Transaction commits here.
      });

      return { success: true, journalEntryId };
    }),

  reverseStockCount: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [session] = await db.execute(sql`SELECT * FROM stock_count_sessions WHERE id = ${input.id}`) as any[];
      if (!session) throw new Error("Session not found");
      if (session.status !== "posted") throw new Error("يمكن عكس جلسات الجرد المرحَّلة فقط");
      if (session.isReversed) throw new Error("جلسة الجرد ملغاة بالفعل");

      const lines = await db.execute(sql`
        SELECT * FROM stock_count_lines WHERE sessionId = ${input.id} AND physicalQty IS NOT NULL
      `) as any[];

      for (const line of lines) {
        const diff = Number(line.differenceQty);
        if (diff === 0) continue;
        const costSnap = Number(line.costSnapshot);
        const adjValue = Math.abs(diff * costSnap);
        // Reverse the adjustment
        await updateInventory(db, line.productId, session.warehouseId, -diff);
        await recordMovement(db, {
          productId: line.productId, warehouseId: session.warehouseId,
          type: "adjustment", quantity: -diff, unitCost: costSnap, totalCost: diff > 0 ? -adjValue : adjValue,
          referenceType: "stock_count_reversal", referenceId: input.id,
          notes: `عكس جرد ${session.sessionNumber}`, createdBy: ctx.user?.id,
        });
      }

      await db.execute(sql`
        UPDATE stock_count_sessions SET status = 'reversed', isReversed = true,
          reversedBy = ${ctx.user?.id ?? null}, reversedAt = ${Date.now()}, updatedAt = ${Date.now()}
        WHERE id = ${input.id}
      `);

      return { success: true };
    }),

  // ═══════════════════════════════════════════════════════════════════════════
  // INVENTORY ADJUSTMENTS
  // ═══════════════════════════════════════════════════════════════════════════

  listAdjustments: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(20) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const offset = (input.page - 1) * input.limit;
      const rows = await db.execute(sql`
        SELECT ia.*, w.nameAr as warehouseName, u.nameAr as createdByName
        FROM inventory_adjustments ia
        JOIN warehouses w ON ia.warehouseId = w.id
        LEFT JOIN users u ON ia.createdBy = u.id
        ORDER BY ia.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const total = await db.execute(sql`SELECT COUNT(*) as cnt FROM inventory_adjustments`);
      return { data: rows as any[], total: Number((total as any)[0]?.cnt ?? 0) };
    }),

  getAdjustment: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");
      const [header] = await db.execute(sql`
        SELECT ia.*, w.nameAr as warehouseName
        FROM inventory_adjustments ia JOIN warehouses w ON ia.warehouseId = w.id
        WHERE ia.id = ${input.id}
      `) as any[];
      if (!header) throw new Error("Adjustment not found");
      const lines = await db.execute(sql`
        SELECT ial.*, p.nameAr as productName, p.code as productCode
        FROM inventory_adjustment_lines ial JOIN products p ON ial.productId = p.id
        WHERE ial.adjustmentId = ${input.id} ORDER BY ial.sortOrder
      `);
      return { ...header, lines: (lines as any[]).map(l => ({
        ...l,
        quantity: Number(l.quantity),
        baseQuantity: Number(l.baseQuantity),
        costSnapshot: Number(l.costSnapshot),
        lineValue: Number(l.lineValue),
      })) };
    }),

  saveDraftAdjustment: protectedProcedure
    .input(z.object({
      id: z.number().optional(),
      warehouseId: z.number(),
      adjustmentDate: z.number(),
      type: z.enum(["add", "issue", "disposal"]),
      reason: z.string().min(1, "السبب مطلوب"),
      notes: z.string().optional(),
      lines: z.array(adjustLineSchema),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const enrichedLines = await Promise.all(input.lines.map(async (line, idx) => {
        const unitRow = await db.execute(sql`
          SELECT conversion_ratio_to_base FROM product_units
          WHERE productId = ${line.productId} AND unitId = ${line.unitId} LIMIT 1
        `);
        const ratio = Number((unitRow as any)[0]?.conversion_ratio_to_base ?? 1);
        const unitNameRow = await db.execute(sql`SELECT name FROM units WHERE id = ${line.unitId} LIMIT 1`);
        const unitName = (unitNameRow as any)[0]?.name ?? "";
        return { ...line, unitConversionRatio: ratio, unitName, baseQuantity: line.quantity * ratio, sortOrder: idx };
      }));

      if (input.id) {
        const [existing] = await db.execute(sql`SELECT status FROM inventory_adjustments WHERE id = ${input.id}`) as any[];
        if (!existing) throw new Error("Adjustment not found");
        if (existing.status === "posted") throw new Error("لا يمكن تعديل تسوية مرحَّلة");
        await db.execute(sql`
          UPDATE inventory_adjustments SET warehouseId = ${input.warehouseId}, adjustmentDate = ${input.adjustmentDate},
            type = ${input.type}, reason = ${input.reason}, notes = ${input.notes ?? null}, updatedAt = ${Date.now()}
          WHERE id = ${input.id}
        `);
        await db.execute(sql`DELETE FROM inventory_adjustment_lines WHERE adjustmentId = ${input.id}`);
        for (const line of enrichedLines) {
          await db.execute(sql`
            INSERT INTO inventory_adjustment_lines (adjustmentId, productId, unitId, unitName, unitConversionRatio, quantity, baseQuantity, notes, sortOrder)
            VALUES (${input.id}, ${line.productId}, ${line.unitId}, ${line.unitName}, ${line.unitConversionRatio}, ${line.quantity}, ${line.baseQuantity}, ${line.notes ?? null}, ${line.sortOrder})
          `);
        }
        return { id: input.id };
      } else {
        const adjustmentNumber = await getNextNumber("ADJ", "inventory_adjustments");
        const result = await db.execute(sql`
          INSERT INTO inventory_adjustments (adjustmentNumber, warehouseId, adjustmentDate, type, reason, notes, status, createdBy, createdAt, updatedAt)
          VALUES (${adjustmentNumber}, ${input.warehouseId}, ${input.adjustmentDate}, ${input.type},
                  ${input.reason}, ${input.notes ?? null}, 'draft', ${ctx.user?.id ?? null}, ${Date.now()}, ${Date.now()})
        `);
        const newId = Number((result as any).insertId);
        for (const line of enrichedLines) {
          await db.execute(sql`
            INSERT INTO inventory_adjustment_lines (adjustmentId, productId, unitId, unitName, unitConversionRatio, quantity, baseQuantity, notes, sortOrder)
            VALUES (${newId}, ${line.productId}, ${line.unitId}, ${line.unitName}, ${line.unitConversionRatio}, ${line.quantity}, ${line.baseQuantity}, ${line.notes ?? null}, ${line.sortOrder})
          `);
        }
        return { id: newId, adjustmentNumber };
      }
    }),

  postAdjustment: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [adj] = await db.execute(sql`SELECT * FROM inventory_adjustments WHERE id = ${input.id}`) as any[];
      if (!adj) throw new Error("Adjustment not found");
      if (adj.status === "posted") throw new Error("التسوية مرحَّلة بالفعل");
      if (adj.status === "reversed") throw new Error("التسوية ملغاة");

      const lines = await db.execute(sql`SELECT * FROM inventory_adjustment_lines WHERE adjustmentId = ${input.id}`) as any[];
      if (!lines.length) throw new Error("لا توجد سطور في التسوية");

      const isAdd = adj.type === "add";
      const { inventoryGain, shrinkageLoss } = await getAccountIds(db);

      // Pre-flight stock check before transaction (read-only, avoids long lock hold)
      if (!isAdd) {
        for (const line of lines as any[]) {
          const baseQty = Number(line.baseQuantity);
          const availQty = await getInventoryQty(db, line.productId, adj.warehouseId);
          if (availQty < baseQty) {
            const [prod] = await db.execute(sql`SELECT nameAr FROM products WHERE id = ${line.productId}`) as any[];
            throw new Error(`كمية غير كافية للصنف "${prod?.nameAr}": المتاح ${availQty.toFixed(4)}`);
          }
        }
      }

      // All inventory writes + GL + status update are atomic.
      // GL failure rolls back every inventory_adjustment_lines snapshot, every
      // inventory movement, and the status update — no half-posted adjustments.
      let journalEntryId: number | undefined;
      let totalValue = 0;

      await (db as any).transaction(async (tx: any) => {
        const jLines: any[] = [];
        totalValue = 0;

        for (const line of lines as any[]) {
          const baseQty = Number(line.baseQuantity);

          if (!isAdd) {
            // Phase 4: lock the row before deducting to block concurrent oversell
            await tx.execute(sql`
              SELECT quantity FROM inventory
              WHERE productId = ${line.productId} AND warehouseId = ${adj.warehouseId}
              FOR UPDATE
            `);
          }

          const avgCost = await getAvgCost(tx, line.productId, adj.warehouseId);
          const lineValue = baseQty * avgCost;
          totalValue += lineValue;

          await tx.execute(sql`
            UPDATE inventory_adjustment_lines SET costSnapshot = ${avgCost}, lineValue = ${lineValue}
            WHERE id = ${line.id}
          `);

          const deltaQty = isAdd ? baseQty : -baseQty;
          await updateInventory(tx, line.productId, adj.warehouseId, deltaQty);
          await recordMovement(tx, {
            productId: line.productId, warehouseId: adj.warehouseId,
            type: isAdd ? "adjustment" : "disposal",
            quantity: deltaQty, unitCost: avgCost, totalCost: isAdd ? lineValue : -lineValue,
            referenceType: "inventory_adjustment", referenceId: input.id,
            notes: adj.reason, createdBy: ctx.user?.id,
          });

          if (isAdd) {
            jLines.push({ accountId: ACCOUNTS.INVENTORY, description: `إضافة مخزون - ${adj.reason}`, debit: lineValue, credit: 0 });
            jLines.push({ accountId: inventoryGain, description: "مكاسب تسوية المخزون", debit: 0, credit: lineValue });
          } else {
            const lossAccount = adj.type === "disposal" ? ACCOUNTS.DISPOSAL_LOSS : shrinkageLoss;
            const lossDesc = adj.type === "disposal" ? "خسائر التالف والهالك" : "خسائر إصدار المخزون";
            jLines.push({ accountId: lossAccount, description: lossDesc, debit: lineValue, credit: 0 });
            jLines.push({ accountId: ACCOUNTS.INVENTORY, description: `إصدار مخزون - ${adj.reason}`, debit: 0, credit: lineValue });
          }
        }

        // GL entry inside transaction — GL failure rolls back all inventory writes
        if (jLines.length > 0) {
          journalEntryId = await createJournalEntry({
            entryNumber: `JE-ADJ-${input.id}-${Date.now()}`,
            description: `قيد تسوية مخزون - ${adj.adjustmentNumber}`,
            referenceType: "inventory_adjustment",
            referenceId: input.id,
            lines: jLines,
            createdBy: ctx.user?.id,
            autoPost: true,
          }, tx);
        }

        await tx.execute(sql`
          UPDATE inventory_adjustments SET status = 'posted', totalValue = ${totalValue},
            postedBy = ${ctx.user?.id ?? null}, postedAt = ${Date.now()},
            journalEntryId = ${journalEntryId ?? null}, updatedAt = ${Date.now()}
          WHERE id = ${input.id}
        `);
        // Transaction commits here.
      });

      return { success: true, journalEntryId, totalValue };
    }),

  reverseAdjustment: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const [adj] = await db.execute(sql`SELECT * FROM inventory_adjustments WHERE id = ${input.id}`) as any[];
      if (!adj) throw new Error("Adjustment not found");
      if (adj.status !== "posted") throw new Error("يمكن عكس التسويات المرحَّلة فقط");
      if (adj.isReversed) throw new Error("التسوية ملغاة بالفعل");

      const lines = await db.execute(sql`SELECT * FROM inventory_adjustment_lines WHERE adjustmentId = ${input.id}`) as any[];
      const isAdd = adj.type === "add";

      for (const line of lines as any[]) {
        const baseQty = Number(line.baseQuantity);
        const costSnap = Number(line.costSnapshot);
        const lineValue = baseQty * costSnap;
        const deltaQty = isAdd ? -baseQty : baseQty;
        await updateInventory(db, line.productId, adj.warehouseId, deltaQty);
        await recordMovement(db, {
          productId: line.productId, warehouseId: adj.warehouseId,
          type: "adjustment", quantity: deltaQty, unitCost: costSnap, totalCost: isAdd ? -lineValue : lineValue,
          referenceType: "inventory_adjustment_reversal", referenceId: input.id,
          notes: `عكس تسوية ${adj.adjustmentNumber}`, createdBy: ctx.user?.id,
        });
      }

      await db.execute(sql`
        UPDATE inventory_adjustments SET status = 'reversed', isReversed = true,
          reversedBy = ${ctx.user?.id ?? null}, reversedAt = ${Date.now()}, updatedAt = ${Date.now()}
        WHERE id = ${input.id}
      `);

      return { success: true };
    }),

  // ═══════════════════════════════════════════════════════════════════════════
  // ITEM CARD / MOVEMENT LEDGER
  // ═══════════════════════════════════════════════════════════════════════════

  getItemCard: protectedProcedure
    .input(z.object({
      productId: z.number(),
      warehouseId: z.number().optional(),
      dateFrom: z.number().optional(),
      dateTo: z.number().optional(),
      page: z.number().default(1),
      limit: z.number().default(100),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      const offset = (input.page - 1) * input.limit;

      // Get product info
      const [product] = await db.execute(sql`
        SELECT p.*, u.name as baseUnitName FROM products p
        LEFT JOIN product_units pu ON pu.productId = p.id AND pu.isBaseUnit = true
        LEFT JOIN units u ON pu.unitId = u.id
        WHERE p.id = ${input.productId}
      `) as any[];

      // Get current stock
      const stockRows = await db.execute(sql`
        SELECT i.*, w.nameAr as warehouseName FROM inventory i
        JOIN warehouses w ON i.warehouseId = w.id
        WHERE i.productId = ${input.productId}
        ${input.warehouseId ? sql`AND i.warehouseId = ${input.warehouseId}` : sql``}
      `);

      // Get movements with running balance
      const movements = await db.execute(sql`
        SELECT im.*,
          w.nameAr as warehouseName,
          p.nameAr as productName,
          u.nameAr as createdByName
        FROM inventory_movements im
        JOIN warehouses w ON im.warehouseId = w.id
        JOIN products p ON im.productId = p.id
        LEFT JOIN users u ON im.createdBy = u.id
        WHERE im.productId = ${input.productId}
        ${input.warehouseId ? sql`AND im.warehouseId = ${input.warehouseId}` : sql``}
        ${input.dateFrom ? sql`AND im.createdAt >= FROM_UNIXTIME(${input.dateFrom / 1000})` : sql``}
        ${input.dateTo ? sql`AND im.createdAt <= FROM_UNIXTIME(${input.dateTo / 1000})` : sql``}
        ORDER BY im.createdAt ASC, im.id ASC
        LIMIT ${input.limit} OFFSET ${offset}
      `) as any[];

      const totalCount = await db.execute(sql`
        SELECT COUNT(*) as cnt FROM inventory_movements
        WHERE productId = ${input.productId}
        ${input.warehouseId ? sql`AND warehouseId = ${input.warehouseId}` : sql``}
        ${input.dateFrom ? sql`AND createdAt >= FROM_UNIXTIME(${input.dateFrom / 1000})` : sql``}
        ${input.dateTo ? sql`AND createdAt <= FROM_UNIXTIME(${input.dateTo / 1000})` : sql``}
      `);

      // Compute running balance
      let runningQty = 0;
      const movementsWithBalance = (movements as any[]).map(m => {
        const qty = Number(m.quantity);
        runningQty += qty;
        return {
          ...m,
          quantity: qty,
          unitCost: Number(m.unitCost),
          totalCost: Number(m.totalCost),
          runningBalance: runningQty,
        };
      });

      return {
        product,
        stock: (stockRows as any[]).map(s => ({ ...s, quantity: Number(s.quantity), avgCost: Number(s.avgCost) })),
        movements: movementsWithBalance,
        total: Number((totalCount as any)[0]?.cnt ?? 0),
      };
    }),

  // GL Reconciliation check
  getInventoryGLReconciliation: protectedProcedure
    .input(z.object({ warehouseId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB unavailable");

      // Stock ledger total value
      const stockValue = await db.execute(sql`
        SELECT SUM(i.quantity * i.avgCost) as totalValue
        FROM inventory i
        ${input.warehouseId ? sql`WHERE i.warehouseId = ${input.warehouseId}` : sql``}
      `);

      // GL inventory account balance (account id 6 = 1104)
      const glBalance = await db.execute(sql`
        SELECT SUM(jel.debit - jel.credit) as balance
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.journalEntryId = je.id
        WHERE jel.accountId = 6 AND je.status = 'posted'
      `);

      const ledgerValue = Number((stockValue as any)[0]?.totalValue ?? 0);
      const glValue = Number((glBalance as any)[0]?.balance ?? 0);
      const difference = Math.abs(ledgerValue - glValue);
      const isReconciled = difference < 0.01;

      return {
        ledgerValue,
        glValue,
        difference,
        isReconciled,
        status: isReconciled ? "متوازن ✓" : `فرق: ${difference.toFixed(2)} ريال`,
      };
    }),

  /**
   * getWarehouseMode — returns whether multi-warehouse UI should be shown.
   * Logic: show if enable_multi_warehouse_ui=true OR activeWarehouseCount > 1.
   */
  getWarehouseMode: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("DB unavailable");
    // Get settings
    const settingRows = await db
      .select()
      .from(settings)
      .where(sql`\`key\` IN ('enable_multi_warehouse_ui','default_warehouse_id')`);
    const settingsMap: Record<string, string> = {};
    for (const row of settingRows) {
      settingsMap[row.key] = row.value ?? "";
    }
    const multiWarehouseEnabled = settingsMap["enable_multi_warehouse_ui"] === "true";
    const defaultWarehouseId = parseInt(settingsMap["default_warehouse_id"] ?? "1", 10) || 1;
    // Count active warehouses
    const [countRow] = await db
      .select({ cnt: count() })
      .from(warehouses)
      .where(eq(warehouses.isActive, true));
    const activeWarehouseCount = Number(countRow?.cnt ?? 0);
    // Get default warehouse details
    const [defaultWarehouse] = await db
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, defaultWarehouseId))
      .limit(1);
    // Show multi-warehouse UI if setting is ON or more than 1 active warehouse
    const showMultiWarehouseUI = multiWarehouseEnabled || activeWarehouseCount > 1;
    return {
      showMultiWarehouseUI,
      multiWarehouseEnabled,
      activeWarehouseCount,
      defaultWarehouseId,
      defaultWarehouse: defaultWarehouse ?? null,
    };
  }),
});
