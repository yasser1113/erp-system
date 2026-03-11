/**
 * Bundle Explosion Engine
 *
 * Handles Bundle items at posting time:
 * 1. Validates stock availability for all components
 * 2. Deducts stock from components only (never from bundle item itself)
 * 3. Records cost_snapshot per component using current moving average
 * 4. Returns totalBundleCost = sum(component moving_avg × qty)
 *
 * Rules:
 * - Bundle item itself has NO stock_ledger entry
 * - Service items have NO stock_ledger entry
 * - All quantities are in BASE UNIT
 */

import { getDb } from "../db";
import { sql } from "drizzle-orm";

export interface BundleComponent {
  componentItemId: number;
  componentNameAr: string;
  qtyInBaseUnit: number;
  movingAvgCost: number;
  currentStock: number;
  lineCost: number; // qtyInBaseUnit × movingAvgCost
}

export interface BundleExplosionResult {
  bundleItemId: number;
  bundleNameAr: string;
  saleQty: number; // how many bundles are being sold
  components: BundleComponent[];
  totalBundleCost: number; // sum of all component costs × saleQty
  stockSufficient: boolean;
  insufficientComponents: { nameAr: string; required: number; available: number }[];
}

/**
 * Explode a bundle item into its components.
 * Returns component details with moving average costs and stock levels.
 */
export async function explodeBundle(
  bundleItemId: number,
  saleQty: number,
  warehouseId: number
): Promise<BundleExplosionResult> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get bundle info
  const [bundleRows] = await db.execute(sql`
    SELECT id, nameAr, item_type FROM products WHERE id = ${bundleItemId} AND item_type = 'bundle'
  `);
  const bundle = (bundleRows as unknown as any[])[0];
  if (!bundle) throw new Error(`الصنف ${bundleItemId} ليس من نوع Bundle`);

  // Get components with current stock and moving average
  const [componentRowsRaw] = await db.execute(sql`
    SELECT
      bc.component_item_id,
      bc.qty_in_base_unit,
      p.nameAr as component_name_ar,
      p.item_type as component_type,
      COALESCE(inv.quantity, 0) as current_stock,
      COALESCE(inv.avgCost, p.costPrice, 0) as moving_avg_cost
    FROM bundle_components bc
    JOIN products p ON bc.component_item_id = p.id
    LEFT JOIN inventory inv ON inv.productId = bc.component_item_id AND inv.warehouseId = ${warehouseId}
    WHERE bc.bundle_item_id = ${bundleItemId}
    ORDER BY bc.sort_order
  `);

  const componentRows = componentRowsRaw as unknown as any[];

  if (componentRows.length === 0) {
    throw new Error(`Bundle ${bundle.nameAr} لا يحتوي على مكونات. يرجى إضافة المكونات أولاً.`);
  }

  const result: BundleExplosionResult = {
    bundleItemId,
    bundleNameAr: bundle.nameAr,
    saleQty,
    components: [],
    totalBundleCost: 0,
    stockSufficient: true,
    insufficientComponents: [],
  };

  for (const row of componentRows) {
    const qtyPerBundle = Number(row.qty_in_base_unit);
    const totalQtyNeeded = qtyPerBundle * saleQty;
    const currentStock = Number(row.current_stock);
    const movingAvg = Number(row.moving_avg_cost);
    const lineCost = movingAvg * totalQtyNeeded;

    const comp: BundleComponent = {
      componentItemId: Number(row.component_item_id),
      componentNameAr: row.component_name_ar,
      qtyInBaseUnit: totalQtyNeeded,
      movingAvgCost: movingAvg,
      currentStock,
      lineCost,
    };

    result.components.push(comp);
    result.totalBundleCost += lineCost;

    if (currentStock < totalQtyNeeded) {
      result.stockSufficient = false;
      result.insufficientComponents.push({
        nameAr: row.component_name_ar,
        required: totalQtyNeeded,
        available: currentStock,
      });
    }
  }

  return result;
}

/**
 * Execute bundle stock deduction:
 * - Deducts stock from each component
 * - Records inventory_movements for each component
 * - Returns totalBundleCost for COGS journal entry
 */
export async function executeBundleStockDeduction(
  explosion: BundleExplosionResult,
  invoiceId: number,
  warehouseId: number,
  createdBy?: number
): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  for (const comp of explosion.components) {
    // Deduct stock from component (UPDATE only — inventory record must exist for stock items)
    await db.execute(sql`
      UPDATE inventory
      SET quantity = quantity - ${comp.qtyInBaseUnit}
      WHERE productId = ${comp.componentItemId} AND warehouseId = ${warehouseId}
    `);
    // If no row existed, insert with negative quantity (edge case)
    await db.execute(sql`
      INSERT IGNORE INTO inventory (productId, warehouseId, quantity, avgCost)
      SELECT ${comp.componentItemId}, ${warehouseId}, ${-comp.qtyInBaseUnit}, ${comp.movingAvgCost}
      WHERE NOT EXISTS (
        SELECT 1 FROM inventory WHERE productId = ${comp.componentItemId} AND warehouseId = ${warehouseId}
      )
    `);

    // Record movement for component
    await db.execute(sql`
      INSERT INTO inventory_movements
        (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
      VALUES (
        ${comp.componentItemId},
        ${warehouseId},
        'bundle_out',
        ${comp.qtyInBaseUnit.toFixed(4)},
        ${comp.movingAvgCost.toFixed(4)},
        ${comp.lineCost.toFixed(4)},
        'sales_invoice',
        ${invoiceId},
        ${`تفجير Bundle: ${explosion.bundleNameAr} - مكوّن: ${comp.componentNameAr}`},
        ${createdBy ?? null}
      )
    `);
  }

  return explosion.totalBundleCost;
}

/**
 * Reverse bundle stock deduction (for returns/reversals):
 * Adds back stock to each component.
 */
export async function reverseBundleStockDeduction(
  bundleItemId: number,
  saleQty: number,
  warehouseId: number,
  invoiceId: number,
  createdBy?: number
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [reverseComponentRows] = await db.execute(sql`
    SELECT
      bc.component_item_id,
      bc.qty_in_base_unit,
      p.nameAr as component_name_ar,
      COALESCE(inv.avgCost, p.costPrice, 0) as moving_avg_cost
    FROM bundle_components bc
    JOIN products p ON bc.component_item_id = p.id
    LEFT JOIN inventory inv ON inv.productId = bc.component_item_id AND inv.warehouseId = ${warehouseId}
    WHERE bc.bundle_item_id = ${bundleItemId}
  `);

  for (const row of reverseComponentRows as unknown as any[]) {
    const totalQty = Number(row.qty_in_base_unit) * saleQty;
    const avgCost = Number(row.moving_avg_cost);

    await db.execute(sql`
      INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
      VALUES (${row.component_item_id}, ${warehouseId}, ${totalQty}, ${avgCost})
      ON DUPLICATE KEY UPDATE quantity = quantity + ${totalQty}
    `);

    await db.execute(sql`
      INSERT INTO inventory_movements
        (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
      VALUES (
        ${row.component_item_id},
        ${warehouseId},
        'bundle_return',
        ${totalQty.toFixed(4)},
        ${avgCost.toFixed(4)},
        ${(avgCost * totalQty).toFixed(4)},
        'sales_invoice',
        ${invoiceId},
        ${`عكس Bundle: مكوّن ${row.component_name_ar}`},
        ${createdBy ?? null}
      )
    `);
  }
}
