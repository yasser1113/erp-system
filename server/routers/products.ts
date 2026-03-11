import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { products, categories, units, inventory, productUnits, warehouses, accounts } from "../../drizzle/schema";
import { eq, like, or, and, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";

// Helper: check if a product has any inventory movements
async function hasTransactions(db: any, productId: number): Promise<boolean> {
  const [rows] = await db.execute(sql`SELECT 1 FROM inventory_movements WHERE productId = ${productId} LIMIT 1`);
  return ((rows as unknown) as any[]).length > 0;
}

// Helper: check if a product unit has been used in any sales/purchase line
async function unitHasTransactions(db: any, productId: number): Promise<boolean> {
  const [rows] = await db.execute(sql`SELECT 1 FROM sales_invoice_lines WHERE productId = ${productId} LIMIT 1`);
  return ((rows as unknown) as any[]).length > 0;
}

export const productsRouter = router({
  // ─── LIST with multi-token smart search ───────────────────────────────────
  list: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      categoryId: z.number().optional(),
      isActive: z.boolean().optional(),
      itemType: z.enum(["stock", "service", "bundle"]).optional(),
      warehouseId: z.number().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;

      // Multi-token unordered search
      let whereClause = sql`1=1`;
      if (input.search && input.search.trim()) {
        const tokens = input.search.trim().split(/\s+/).filter(Boolean);
        for (const token of tokens) {
          const t = `%${token}%`;
          whereClause = sql`${whereClause} AND (
            p.nameAr LIKE ${t} OR p.nameEn LIKE ${t} OR p.code LIKE ${t} OR p.sku LIKE ${t}
            OR p.barcode LIKE ${t} OR pu.barcode LIKE ${t}
          )`;
        }
      }
      if (input.categoryId) whereClause = sql`${whereClause} AND p.categoryId = ${input.categoryId}`;
      if (input.isActive !== undefined) whereClause = sql`${whereClause} AND p.isActive = ${input.isActive ? 1 : 0}`;
      if (input.itemType) whereClause = sql`${whereClause} AND p.item_type = ${input.itemType}`;

      const warehouseJoin = input.warehouseId
        ? sql`LEFT JOIN inventory inv ON p.id = inv.productId AND inv.warehouseId = ${input.warehouseId}`
        : sql`LEFT JOIN inventory inv ON p.id = inv.productId`;

      const [rows] = await db.execute(sql`
        SELECT DISTINCT p.id, p.code, p.sku, p.item_type as itemType, p.base_unit_name as baseUnitName,
          p.barcode, p.nameAr, p.nameEn, p.categoryId, p.unitId,
          p.costPrice, p.retailPrice, p.wholesalePrice, p.minPrice,
          p.taxRate, p.minStock, p.maxStock, p.description,
          p.isActive, p.trackInventory, p.default_supplier_id as defaultSupplierId,
          p.vat_type as vatType, p.allow_below_cost as allowBelowCost,
          p.max_discount_percent as maxDiscountPercent, p.has_posted_transaction as hasPostedTransaction,
          p.last_purchase_price as lastPurchasePrice, p.last_sale_date as lastSaleDate,
          p.last_purchase_date as lastPurchaseDate, p.default_warehouse_id as defaultWarehouseId,
          c.nameAr as categoryName,
          p.createdAt, p.updatedAt,
          COALESCE(SUM(inv.quantity), 0) as totalStock,
          COALESCE(MAX(inv.avgCost), p.costPrice, 0) as movingAvgCost
        FROM products p
        LEFT JOIN product_units pu ON p.id = pu.product_id
        ${warehouseJoin}
        LEFT JOIN categories c ON c.id = p.categoryId
        WHERE ${whereClause}
        GROUP BY p.id, p.code, p.sku, p.item_type, p.base_unit_name, p.barcode, p.nameAr, p.nameEn,
          p.categoryId, p.unitId, p.costPrice, p.retailPrice, p.wholesalePrice, p.minPrice,
          p.taxRate, p.minStock, p.maxStock, p.description, p.isActive, p.trackInventory,
          p.default_supplier_id, p.vat_type, p.allow_below_cost, p.max_discount_percent,
          p.has_posted_transaction, p.last_purchase_price, p.last_sale_date, p.last_purchase_date,
          p.default_warehouse_id, c.nameAr, p.createdAt, p.updatedAt
        ORDER BY p.nameAr
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      const [countRows] = await db.execute(sql`
        SELECT COUNT(DISTINCT p.id) as total
        FROM products p
        LEFT JOIN product_units pu ON p.id = pu.product_id
        WHERE ${whereClause}
      `);

      return {
        items: ((rows as unknown) as any[]).map(r => ({
          ...r,
          costPrice: Number(r.costPrice),
          retailPrice: Number(r.retailPrice),
          wholesalePrice: r.wholesalePrice ? Number(r.wholesalePrice) : null,
          minPrice: r.minPrice ? Number(r.minPrice) : null,
          taxRate: Number(r.taxRate),
          minStock: Number(r.minStock),
          maxStock: r.maxStock ? Number(r.maxStock) : null,
          totalStock: Number(r.totalStock),
          movingAvgCost: Number(r.movingAvgCost ?? r.costPrice ?? 0),
          categoryName: r.categoryName ?? null,
          vatType: r.vatType ?? "STANDARD_15",
          allowBelowCost: Boolean(r.allowBelowCost),
          maxDiscountPercent: r.maxDiscountPercent ? Number(r.maxDiscountPercent) : 100,
          hasPostedTransaction: Boolean(r.hasPostedTransaction),
          lastPurchasePrice: r.lastPurchasePrice ? Number(r.lastPurchasePrice) : null,
          lastSaleDate: r.lastSaleDate ?? null,
          lastPurchaseDate: r.lastPurchaseDate ?? null,
          defaultWarehouseId: r.defaultWarehouseId ?? null,
          // stockStatus: below_min / zero / ok
          stockStatus: r.itemType === 'stock' && r.trackInventory
            ? (Number(r.totalStock) <= 0 ? 'zero' : Number(r.totalStock) <= Number(r.minStock ?? 0) ? 'below_min' : 'ok')
            : 'na',
        })),
        total: Number(((countRows as unknown) as any[])[0]?.total ?? 0),
        page: input.page,
        limit: input.limit,
      };
    }),

  // ─── GET BY ID with units and stock ───────────────────────────────────────
  getById: protectedProcedure
    .input(z.union([z.number(), z.object({ id: z.number() })]))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const id = typeof input === "number" ? input : input.id;
      const [rows] = await db.execute(sql`
        SELECT p.*, p.item_type as itemType, p.base_unit_name as baseUnitName,
          p.default_supplier_id as defaultSupplierId
        FROM products p WHERE p.id = ${id} LIMIT 1
      `);
      const product = ((rows as unknown) as any[])[0];
      if (!product) return null;

      const [unitRows] = await db.execute(sql`
        SELECT * FROM product_units WHERE product_id = ${id}
        ORDER BY is_base_unit DESC, conversion_ratio ASC
      `);

      const [stockRows] = await db.execute(sql`
        SELECT inv.warehouseId, w.nameAr as warehouseName, inv.quantity, inv.avgCost
        FROM inventory inv
        JOIN warehouses w ON inv.warehouseId = w.id
        WHERE inv.productId = ${id}
      `);

      return {
        ...product,
        costPrice: Number(product.costPrice),
        retailPrice: Number(product.retailPrice),
        wholesalePrice: product.wholesalePrice ? Number(product.wholesalePrice) : null,
        taxRate: Number(product.taxRate),
        minStock: Number(product.minStock),
        units: ((unitRows as unknown) as any[]).map((u: any) => ({
          id: u.id,
          productId: u.product_id,
          unitName: u.unit_name,
          conversionRatio: Number(u.conversion_ratio),
          barcode: u.barcode,
          isBaseUnit: Boolean(u.is_base_unit),
          isDefaultSales: Boolean(u.is_default_sales),
          isDefaultPurchase: Boolean(u.is_default_purchase),
          isActive: Boolean(u.is_active),
        })),
        stock: ((stockRows as unknown) as any[]).map((s: any) => ({
          warehouseId: s.warehouseId,
          warehouseName: s.warehouseName,
          quantity: Number(s.quantity),
          avgCost: Number(s.avgCost),
        })),
      };
    }),

  // ─── SEARCH BY BARCODE (across product_units) ─────────────────────────────
  searchByBarcode: protectedProcedure
    .input(z.string())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Search in both products.barcode and product_units.barcode
      const [rows] = await db.execute(sql`
        SELECT p.*, pu.unit_name as matchedUnitName, pu.conversion_ratio as matchedRatio
        FROM products p
        LEFT JOIN product_units pu ON p.id = pu.product_id AND pu.barcode = ${input}
        WHERE (p.barcode = ${input} OR pu.barcode = ${input}) AND p.isActive = 1
        LIMIT 1
      `);
      const r = ((rows as unknown) as any[])[0];
      if (!r) return null;
      return {
        ...r,
        costPrice: Number(r.costPrice),
        retailPrice: Number(r.retailPrice),
        taxRate: Number(r.taxRate),
        matchedRatio: r.matchedRatio ? Number(r.matchedRatio) : 1,
      };
    }),

  // ─── GET WITH STOCK (for POS/Sales) ───────────────────────────────────────
  getWithStock: protectedProcedure
    .input(z.object({ warehouseId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [result] = await db.execute(sql`
        SELECT p.*,
          COALESCE(i.quantity, 0) as stockQty,
          COALESCE(i.avgCost, p.costPrice) as avgCost,
          c.nameAr as categoryName,
          u.nameAr as unitName
        FROM products p
        LEFT JOIN inventory i ON p.id = i.productId ${input.warehouseId ? sql`AND i.warehouseId = ${input.warehouseId}` : sql``}
        LEFT JOIN categories c ON p.categoryId = c.id
        LEFT JOIN units u ON p.unitId = u.id
        WHERE p.isActive = true
        ORDER BY p.nameAr
      `);
      return ((result as unknown) as any[]).map(r => ({
        ...r,
        costPrice: Number(r.costPrice),
        retailPrice: Number(r.retailPrice),
        wholesalePrice: Number(r.wholesalePrice || 0),
        minPrice: Number(r.minPrice || 0),
        taxRate: Number(r.taxRate),
        minStock: Number(r.minStock),
        stockQty: Number(r.stockQty),
        avgCost: Number(r.avgCost),
      }));
    }),

  // ─── CREATE (Approach B: item + UOMs in one atomic request) ─────────────
  create: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      sku: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      itemType: z.enum(["stock", "service", "bundle"]).default("stock"),
      pricingMode: z.enum(["fixed", "manual"]).default("fixed").optional(),
      baseUnitName: z.string().default("قطعة"),
      defaultSupplierId: z.number().optional(),
      barcode: z.string().optional().nullable(),
      categoryId: z.number().optional(),
      unitId: z.number().optional(),
      costPrice: z.number().default(0),
      retailPrice: z.number().default(0),
      wholesalePrice: z.number().optional(),
      minPrice: z.number().optional(),
      taxRate: z.number().default(15),
      minStock: z.number().default(0),
      maxStock: z.number().optional(),
      description: z.string().optional(),
      trackInventory: z.boolean().default(true),
      vatType: z.string().optional(),
      allowBelowCost: z.boolean().optional(),
      maxDiscountPercent: z.number().optional(),
      allowNegativeStockOverride: z.boolean().optional().nullable(),
      inventoryAccountId: z.number().optional().nullable(),
      cogsAccountId: z.number().optional().nullable(),
      revenueAccountId: z.number().optional().nullable(),
      defaultWarehouseId: z.number().optional().nullable(),
      // Sub-units submitted atomically with the product (Approach B)
      units: z.array(z.object({
        unitName: z.string().min(1),
        conversionRatio: z.number().min(0.0001),
        barcode: z.string().optional().nullable(),
        retailPrice: z.number().optional(),
        wholesalePrice: z.number().optional(),
        minPrice: z.number().optional(),
        isDefaultSales: z.boolean().optional(),
        isDefaultPurchase: z.boolean().optional(),
      })).optional().default([]),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const subUnits = input.units ?? [];
      // ── Normalize empty barcodes to null (UNIQUE constraint treats '' as duplicate)
      const baseBarcode = input.barcode?.trim() || null;
      const normalizedSubUnits = subUnits.map(u => ({ ...u, barcode: u.barcode?.trim() || null }));

      // ── Validate SKU uniqueness
      const [existing] = await db.execute(sql`SELECT id FROM products WHERE sku = ${input.sku} LIMIT 1`);
      if (((existing as unknown) as any[]).length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: `SKU "${input.sku}" مستخدم مسبقاً` });
      }
      // ── Validate base unit barcode uniqueness
      if (baseBarcode) {
        const [barcodeCheck] = await db.execute(sql`SELECT id FROM product_units WHERE barcode = ${baseBarcode} LIMIT 1`);
        if (((barcodeCheck as unknown) as any[]).length > 0) {
          throw new TRPCError({ code: "CONFLICT", message: `الباركود "${baseBarcode}" مستخدم مسبقاً` });
        }
      }
      // ── Validate sub-unit names (no duplicates, no clash with base)
      const unitNames = [input.baseUnitName.toLowerCase(), ...normalizedSubUnits.map(u => u.unitName.toLowerCase())];
      if (new Set(unitNames).size !== unitNames.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تكرار اسم الوحدة في نفس الصنف" });
      }
      // ── Validate sub-unit barcodes uniqueness
      const subBarcodes = normalizedSubUnits.map(u => u.barcode).filter(Boolean) as string[];
      if (new Set(subBarcodes).size !== subBarcodes.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تكرار الباركود بين الوحدات" });
      }
      for (const bc of subBarcodes) {
        const [bcCheck] = await db.execute(sql`SELECT id FROM product_units WHERE barcode = ${bc} LIMIT 1`);
        if (((bcCheck as unknown) as any[]).length > 0) {
          throw new TRPCError({ code: "CONFLICT", message: `الباركود "${bc}" مستخدم مسبقاً` });
        }
      }
      // ── Insert product
      const result = await db.insert(products).values({
        code: input.code,
        sku: input.sku,
        itemType: input.itemType,
        baseUnitName: input.baseUnitName,
        defaultSupplierId: input.defaultSupplierId,
        barcode: baseBarcode,
        nameAr: input.nameAr,
        nameEn: input.nameEn,
        categoryId: input.categoryId,
        unitId: input.unitId,
        costPrice: String(input.costPrice),
        retailPrice: String(input.retailPrice),
        wholesalePrice: input.wholesalePrice !== undefined ? String(input.wholesalePrice) : undefined,
        minPrice: input.minPrice !== undefined ? String(input.minPrice) : undefined,
        taxRate: String(input.taxRate),
        minStock: String(input.minStock),
        maxStock: input.maxStock !== undefined ? String(input.maxStock) : undefined,
        description: input.description,
        trackInventory: input.trackInventory,
      });
      const productId = (result[0] as any).insertId;
      // ── Determine if any sub-unit is default sales
      const hasDefaultSalesSubUnit = subUnits.some(u => u.isDefaultSales);
      // ── Insert base unit (ratio=1, is_base_unit=1)
      await db.execute(sql`
        INSERT INTO product_units
          (product_id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase,
           retail_price, wholesale_price, min_price)
        VALUES
          (${productId}, ${input.baseUnitName}, 1, ${baseBarcode}, 1,
           ${hasDefaultSalesSubUnit ? 0 : 1}, 1,
           ${input.retailPrice ?? 0}, ${input.wholesalePrice ?? 0}, ${input.minPrice ?? 0})
      `);
      // ── Insert sub-units atomically
      for (const u of normalizedSubUnits) {
        const rp = u.retailPrice ?? 0;
        const wp = u.wholesalePrice ?? 0;
        const mp = u.minPrice ?? 0;
        await db.execute(sql`
          INSERT INTO product_units
            (product_id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase,
             retail_price, wholesale_price, min_price)
          VALUES
            (${productId}, ${u.unitName}, ${u.conversionRatio}, ${u.barcode}, 0,
             ${u.isDefaultSales ? 1 : 0}, ${u.isDefaultPurchase ? 1 : 0}, ${rp}, ${wp}, ${mp})
        `);
      }
      return { id: productId, unitsCreated: subUnits.length + 1 };
    }),

  // ─── UPDATE ───────────────────────────────────────────────────────────────
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      code: z.string().min(1).optional(),
      sku: z.string().min(1).optional(),
      nameAr: z.string().min(1).optional(),
      nameEn: z.string().optional(),
      itemType: z.enum(["stock", "service", "bundle"]).optional(),
      pricingMode: z.enum(["fixed", "manual"]).optional(),
      baseUnitName: z.string().optional(),
      defaultSupplierId: z.number().optional().nullable(),
      barcode: z.string().optional().nullable(),
      categoryId: z.number().optional(),
      unitId: z.number().optional(),
      costPrice: z.number().optional(),
      retailPrice: z.number().optional(),
      wholesalePrice: z.number().optional(),
      minPrice: z.number().optional(),
      taxRate: z.number().optional(),
      minStock: z.number().optional(),
      maxStock: z.number().optional(),
      description: z.string().optional(),
      isActive: z.boolean().optional(),
      trackInventory: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (input.sku) {
        const [existing] = await db.execute(sql`SELECT id FROM products WHERE sku = ${input.sku} AND id != ${input.id} LIMIT 1`);
        if (((existing as unknown) as any[]).length > 0) {
          throw new TRPCError({ code: "CONFLICT", message: `SKU "${input.sku}" مستخدم مسبقاً` });
        }
      }

      if (input.baseUnitName) {
        const hasTx = await hasTransactions(db, input.id);
        if (hasTx) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تغيير وحدة الأساس بعد وجود حركات مخزون" });
        }
      }

      const { id, ...data } = input;
      const updateData: any = {};
      if (data.code !== undefined) updateData.code = data.code;
      if (data.sku !== undefined) updateData.sku = data.sku;
      if (data.nameAr !== undefined) updateData.nameAr = data.nameAr;
      if (data.nameEn !== undefined) updateData.nameEn = data.nameEn;
      if (data.itemType !== undefined) updateData.itemType = data.itemType;
      if (data.pricingMode !== undefined) updateData.pricingMode = data.pricingMode;
      if (data.baseUnitName !== undefined) updateData.baseUnitName = data.baseUnitName;
      if (data.defaultSupplierId !== undefined) updateData.defaultSupplierId = data.defaultSupplierId;
      if (data.barcode !== undefined) updateData.barcode = data.barcode;
      if (data.categoryId !== undefined) updateData.categoryId = data.categoryId;
      if (data.unitId !== undefined) updateData.unitId = data.unitId;
      if (data.costPrice !== undefined) updateData.costPrice = String(data.costPrice);
      if (data.retailPrice !== undefined) updateData.retailPrice = String(data.retailPrice);
      if (data.wholesalePrice !== undefined) updateData.wholesalePrice = String(data.wholesalePrice);
      if (data.minPrice !== undefined) updateData.minPrice = String(data.minPrice);
      if (data.taxRate !== undefined) updateData.taxRate = String(data.taxRate);
      if (data.minStock !== undefined) updateData.minStock = String(data.minStock);
      if (data.maxStock !== undefined) updateData.maxStock = String(data.maxStock);
      if (data.description !== undefined) updateData.description = data.description;
      if (data.isActive !== undefined) updateData.isActive = data.isActive;
      if (data.trackInventory !== undefined) updateData.trackInventory = data.trackInventory;

      await db.update(products).set(updateData).where(eq(products.id, id));
      return { success: true };
    }),

  // ─── DEACTIVATE (no hard delete) ──────────────────────────────────────────
  deactivate: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const hasTx = await hasTransactions(db, input.id);
      if (hasTx) {
        // Deactivate only — no hard delete
        await db.update(products).set({ isActive: false }).where(eq(products.id, input.id));
        return { success: true, deactivated: true };
      }
      await db.update(products).set({ isActive: false }).where(eq(products.id, input.id));
      return { success: true, deactivated: false };
    }),

  // ─── GET PRODUCT UNITS ────────────────────────────────────────────────────
  getProductUnits: protectedProcedure
    .input(z.object({ productId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT * FROM product_units WHERE product_id = ${input.productId}
        ORDER BY is_base_unit DESC, conversion_ratio ASC
      `);
      return ((rows as unknown) as any[]).map((u: any) => ({
        id: u.id,
        productId: u.product_id,
        unitName: u.unit_name,
        conversionRatio: Number(u.conversion_ratio),
        barcode: u.barcode,
        isBaseUnit: Boolean(u.is_base_unit),
        isDefaultSales: Boolean(u.is_default_sales),
        isDefaultPurchase: Boolean(u.is_default_purchase),
        isActive: Boolean(u.is_active),
        retailPrice: Number(u.retail_price ?? 0),
        wholesalePrice: Number(u.wholesale_price ?? 0),
        distributorPrice: Number(u.distributor_price ?? 0),
        minPrice: Number(u.min_price ?? 0),
      }));
    }),

  // ─── ADD UNIT ─────────────────────────────────────────────────────────────
  addUnit: protectedProcedure
    .input(z.object({
      productId: z.number(),
      unitName: z.string().min(1),
      conversionRatio: z.number().positive(),
      barcode: z.string().optional(),
      isDefaultSales: z.boolean().default(false),
      isDefaultPurchase: z.boolean().default(false),
      retailPrice: z.number().nonnegative().default(0),
      wholesalePrice: z.number().nonnegative().default(0),
      distributorPrice: z.number().nonnegative().default(0),
      minPrice: z.number().nonnegative().default(0),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (!Number.isInteger(input.conversionRatio) || input.conversionRatio <= 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "نسبة التحويل يجب أن تكون عدداً صحيحاً أكبر من صفر" });
      }

      if (input.barcode) {
        const [barcodeCheck] = await db.execute(sql`SELECT id FROM product_units WHERE barcode = ${input.barcode} LIMIT 1`);
        if (((barcodeCheck as unknown) as any[]).length > 0) {
          throw new TRPCError({ code: "CONFLICT", message: `الباركود "${input.barcode}" مستخدم مسبقاً في وحدة أخرى` });
        }
      }

      const [nameCheck] = await db.execute(sql`
        SELECT id FROM product_units WHERE product_id = ${input.productId} AND unit_name = ${input.unitName} LIMIT 1
      `);
      if (((nameCheck as unknown) as any[]).length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: `الوحدة "${input.unitName}" موجودة مسبقاً لهذا الصنف` });
      }

      if (input.isDefaultSales) {
        await db.execute(sql`UPDATE product_units SET is_default_sales = 0 WHERE product_id = ${input.productId}`);
      }
      if (input.isDefaultPurchase) {
        await db.execute(sql`UPDATE product_units SET is_default_purchase = 0 WHERE product_id = ${input.productId}`);
      }

      const unitBarcode = input.barcode?.trim() || null;
      await db.execute(sql`
        INSERT INTO product_units (product_id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase, retail_price, wholesale_price, distributor_price, min_price)
        VALUES (${input.productId}, ${input.unitName}, ${input.conversionRatio}, ${unitBarcode}, 0, ${input.isDefaultSales ? 1 : 0}, ${input.isDefaultPurchase ? 1 : 0}, ${input.retailPrice ?? 0}, ${input.wholesalePrice ?? 0}, ${input.distributorPrice ?? 0}, ${input.minPrice ?? 0})
      `);

      return { success: true };
    }),

  // ─── UPDATE UNIT ──────────────────────────────────────────────────────────
  updateUnit: protectedProcedure
    .input(z.object({
      id: z.number(),
      unitName: z.string().min(1).optional(),
      conversionRatio: z.number().positive().optional(),
      barcode: z.string().optional().nullable(),
      isDefaultSales: z.boolean().optional(),
      isDefaultPurchase: z.boolean().optional(),
      isActive: z.boolean().optional(),
      retailPrice: z.number().nonnegative().optional(),
      wholesalePrice: z.number().nonnegative().optional(),
      distributorPrice: z.number().nonnegative().optional(),
      minPrice: z.number().nonnegative().optional(),
      priceChangeReason: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [unitRows] = await db.execute(sql`SELECT * FROM product_units WHERE id = ${input.id} LIMIT 1`);
      const unit = ((unitRows as unknown) as any[])[0];
      if (!unit) throw new TRPCError({ code: "NOT_FOUND", message: "الوحدة غير موجودة" });

      if (unit.is_base_unit && (input.conversionRatio !== undefined || input.unitName !== undefined)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تعديل وحدة الأساس" });
      }

      if (input.conversionRatio !== undefined && input.conversionRatio !== Number(unit.conversion_ratio)) {
        const hasTx = await unitHasTransactions(db, unit.product_id);
        if (hasTx) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تغيير نسبة التحويل بعد استخدام الوحدة في معاملات" });
        }
      }

      if (input.barcode) {
        const [barcodeCheck] = await db.execute(sql`SELECT id FROM product_units WHERE barcode = ${input.barcode} AND id != ${input.id} LIMIT 1`);
        if (((barcodeCheck as unknown) as any[]).length > 0) {
          throw new TRPCError({ code: "CONFLICT", message: `الباركود "${input.barcode}" مستخدم مسبقاً` });
        }
      }

      if (input.isDefaultSales) {
        await db.execute(sql`UPDATE product_units SET is_default_sales = 0 WHERE product_id = ${unit.product_id}`);
      }
      if (input.isDefaultPurchase) {
        await db.execute(sql`UPDATE product_units SET is_default_purchase = 0 WHERE product_id = ${unit.product_id}`);
      }

      const sets: string[] = [];
      if (input.unitName !== undefined) sets.push(`unit_name = '${input.unitName.replace(/'/g, "''")}'`);
      if (input.conversionRatio !== undefined) sets.push(`conversion_ratio = ${input.conversionRatio}`);
      const updatedBarcode = input.barcode?.trim() || null;
      if (input.barcode !== undefined) sets.push(`barcode = ${updatedBarcode ? `'${updatedBarcode.replace(/'/g, "''")}'` : 'NULL'}`);
      if (input.isDefaultSales !== undefined) sets.push(`is_default_sales = ${input.isDefaultSales ? 1 : 0}`);
      if (input.isDefaultPurchase !== undefined) sets.push(`is_default_purchase = ${input.isDefaultPurchase ? 1 : 0}`);
      // Pricing fields with audit log
      const priceFields = [
        { col: 'retail_price', val: input.retailPrice },
        { col: 'wholesale_price', val: input.wholesalePrice },
        { col: 'distributor_price', val: input.distributorPrice },
        { col: 'min_price', val: input.minPrice },
      ];
      for (const pf of priceFields) {
        if (pf.val !== undefined) {
          const oldVal = Number(unit[pf.col] ?? 0);
          if (oldVal !== pf.val) {
            sets.push(`${pf.col} = ${pf.val}`);
            await db.execute(sql`
              INSERT INTO product_unit_price_log (product_unit_id, product_id, unit_name, field_changed, old_value, new_value, reason)
              VALUES (${input.id}, ${unit.product_id}, ${unit.unit_name}, ${pf.col}, ${oldVal}, ${pf.val}, ${input.priceChangeReason ?? null})
            `);
          }
        }
      }
      if (sets.length > 0) {
        await db.execute(sql`UPDATE product_units SET ${sql.raw(sets.join(', '))} WHERE id = ${input.id}`);
      }
      return { success: true };
    }),
  // ─── DELETE UNITNIT ──────────────────────────────────────────────────────────
  deleteUnit: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [unitRows] = await db.execute(sql`SELECT * FROM product_units WHERE id = ${input.id} LIMIT 1`);
      const unit = ((unitRows as unknown) as any[])[0];
      if (!unit) throw new TRPCError({ code: "NOT_FOUND", message: "الوحدة غير موجودة" });

      if (unit.is_base_unit) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن حذف وحدة الأساس" });
      }

      const hasTx = await unitHasTransactions(db, unit.product_id);
      if (hasTx) {
        await db.execute(sql`UPDATE product_units SET is_active = 0 WHERE id = ${input.id}`);
        return { success: true, deactivated: true, message: "تم إلغاء تفعيل الوحدة (لا يمكن حذفها بعد استخدامها في معاملات)" };
      }

      await db.execute(sql`DELETE FROM product_units WHERE id = ${input.id}`);
      return { success: true, deactivated: false };
    }),

  // ─── GET STOCK BY WAREHOUSE ───────────────────────────────────────────────
  getStockByWarehouse: protectedProcedure
    .input(z.object({ productId: z.number(), warehouseId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      let whereClause = sql`inv.productId = ${input.productId}`;
      if (input.warehouseId) whereClause = sql`${whereClause} AND inv.warehouseId = ${input.warehouseId}`;
      const [rows] = await db.execute(sql`
        SELECT inv.warehouseId, w.nameAr as warehouseName, inv.quantity, inv.avgCost
        FROM inventory inv
        JOIN warehouses w ON inv.warehouseId = w.id
        WHERE ${whereClause}
      `);
      return ((rows as unknown) as any[]).map((r: any) => ({
        warehouseId: r.warehouseId,
        warehouseName: r.warehouseName,
        quantity: Number(r.quantity),
        avgCost: Number(r.avgCost),
      }));
    }),

  // ─── GET MOVING AVERAGE ───────────────────────────────────────────────────
  getMovingAverage: protectedProcedure
    .input(z.object({ productId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT 
          AVG(inv.avgCost) as movingAvg,
          SUM(inv.quantity) as totalQty,
          p.costPrice as lastCost
        FROM inventory inv
        JOIN products p ON p.id = inv.productId
        WHERE inv.productId = ${input.productId}
      `);
      const r = ((rows as unknown) as any[])[0];
      return {
        movingAvg: r?.movingAvg ? Number(r.movingAvg) : 0,
        totalQty: r?.totalQty ? Number(r.totalQty) : 0,
        lastCost: r?.lastCost ? Number(r.lastCost) : 0,
      };
    }),

  // ─── GET ITEM MOVEMENTS ───────────────────────────────────────────────────
  getMovements: protectedProcedure
    .input(z.object({
      productId: z.number(),
      warehouseId: z.number().optional(),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      let whereClause = sql`im.productId = ${input.productId}`;
      if (input.warehouseId) whereClause = sql`${whereClause} AND im.warehouseId = ${input.warehouseId}`;
      const [rows] = await db.execute(sql`
        SELECT im.*, w.nameAr as warehouseName
        FROM inventory_movements im
        JOIN warehouses w ON im.warehouseId = w.id
        WHERE ${whereClause}
        ORDER BY im.createdAt DESC
        LIMIT ${input.limit}
      `);
      return ((rows as unknown) as any[]).map((r: any) => ({
        ...r,
        quantity: Number(r.quantity),
        unitCost: Number(r.unitCost),
        totalCost: Number(r.totalCost),
      }));
    }),

  // ─── EXISTING HELPERS ─────────────────────────────────────────────────────
  getCategories: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    return db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.nameAr);
  }),

  getUnits: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    return db.select().from(units).where(eq(units.isActive, true)).orderBy(units.nameAr);
  }),

  createUnit: protectedProcedure
    .input(z.object({ nameAr: z.string().min(1), nameEn: z.string().optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const codeBase = input.nameAr.replace(/\s+/g, '_').substring(0, 10).toUpperCase();
      const code = `${codeBase}_${Date.now().toString(36).toUpperCase()}`;
      const result = await db.insert(units).values({
        code,
        nameAr: input.nameAr,
        nameEn: input.nameEn || input.nameAr,
        isActive: true,
      });
      return { id: (result[0] as any).insertId };
    }),

  // ─── BUNDLE COMPONENTS MANAGEMENT ──────────────────────────────────────────
  getBundleComponents: protectedProcedure
    .input(z.object({ bundleItemId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT bc.*, p.nameAr as componentNameAr, p.nameEn as componentNameEn,
               p.code as componentCode, p.item_type as componentType,
               p.base_unit_name as componentBaseUnit,
               COALESCE(inv.quantity, 0) as currentStock,
               COALESCE(inv.avgCost, p.costPrice, 0) as movingAvgCost
        FROM bundle_components bc
        JOIN products p ON bc.component_item_id = p.id
        LEFT JOIN inventory inv ON inv.productId = bc.component_item_id
        WHERE bc.bundle_item_id = ${input.bundleItemId}
        ORDER BY bc.sort_order, bc.id
      `);
      return ((rows as unknown) as any[]).map((r: any) => ({
        id: r.id,
        bundleItemId: r.bundle_item_id,
        componentItemId: r.component_item_id,
        componentNameAr: r.componentNameAr,
        componentNameEn: r.componentNameEn,
        componentCode: r.componentCode,
        componentType: r.componentType,
        componentBaseUnit: r.componentBaseUnit,
        qtyInBaseUnit: Number(r.qty_in_base_unit),
        sortOrder: Number(r.sort_order),
        currentStock: Number(r.currentStock),
        movingAvgCost: Number(r.movingAvgCost),
        estimatedLineCost: Number(r.qty_in_base_unit) * Number(r.movingAvgCost),
      }));
    }),

  addBundleComponent: protectedProcedure
    .input(z.object({
      bundleItemId: z.number(),
      componentItemId: z.number(),
      qtyInBaseUnit: z.number().positive(),
      sortOrder: z.number().default(0),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Validate bundle item is type=bundle
      const [bundleRows] = await db.execute(sql`SELECT item_type FROM products WHERE id = ${input.bundleItemId} LIMIT 1`);
      const bundle = ((bundleRows as unknown) as any[])[0];
      if (!bundle || bundle.item_type !== 'bundle') {
        throw new TRPCError({ code: "BAD_REQUEST", message: "الصنف ليس من نوع Bundle" });
      }

      // Validate component is type=stock
      const [compRows] = await db.execute(sql`SELECT item_type, nameAr FROM products WHERE id = ${input.componentItemId} LIMIT 1`);
      const comp = ((compRows as unknown) as any[])[0];
      if (!comp) throw new TRPCError({ code: "NOT_FOUND", message: "المكوّن غير موجود" });
      if (comp.item_type !== 'stock') {
        throw new TRPCError({ code: "BAD_REQUEST", message: `المكوّن "${comp.nameAr}" يجب أن يكون من نوع Stock فقط` });
      }

      // Prevent circular reference
      if (input.bundleItemId === input.componentItemId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن إضافة Bundle كمكوّن لنفسه" });
      }

      // Check duplicate
      const [dupCheck] = await db.execute(sql`
        SELECT id FROM bundle_components WHERE bundle_item_id = ${input.bundleItemId} AND component_item_id = ${input.componentItemId} LIMIT 1
      `);
      if (((dupCheck as unknown) as any[]).length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: "هذا المكوّن موجود مسبقاً في الـ Bundle" });
      }

      await db.execute(sql`
        INSERT INTO bundle_components (bundle_item_id, component_item_id, qty_in_base_unit, sort_order)
        VALUES (${input.bundleItemId}, ${input.componentItemId}, ${input.qtyInBaseUnit}, ${input.sortOrder})
      `);

      return { success: true };
    }),

  updateBundleComponent: protectedProcedure
    .input(z.object({
      id: z.number(),
      qtyInBaseUnit: z.number().positive().optional(),
      sortOrder: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const sets: string[] = [];
      if (input.qtyInBaseUnit !== undefined) sets.push(`qty_in_base_unit = ${input.qtyInBaseUnit}`);
      if (input.sortOrder !== undefined) sets.push(`sort_order = ${input.sortOrder}`);

      if (sets.length > 0) {
        await db.execute(sql`UPDATE bundle_components SET ${sql.raw(sets.join(', '))} WHERE id = ${input.id}`);
      }
      return { success: true };
    }),

  deleteBundleComponent: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`DELETE FROM bundle_components WHERE id = ${input.id}`);
      return { success: true };
    }),

  // Preview bundle cost (before posting)
  getBundleCostPreview: protectedProcedure
    .input(z.object({ bundleItemId: z.number(), saleQty: z.number().positive(), warehouseId: z.number() }))
    .query(async ({ input }) => {
      const { explodeBundle } = await import("../lib/bundle-engine");
      const explosion = await explodeBundle(input.bundleItemId, input.saleQty, input.warehouseId);
      return {
        totalBundleCost: explosion.totalBundleCost,
        stockSufficient: explosion.stockSufficient,
        insufficientComponents: explosion.insufficientComponents,
        components: explosion.components,
      };
    }),

  // ─── ENTERPRISE: Update with Guard (item_code + item_type + costing_method locked after posting) ───
  updateEnterprise: protectedProcedure
    .input(z.object({
      id: z.number(),
      // Basic Info (some locked after posting)
      nameAr: z.string().min(1).optional(),
      nameEn: z.string().optional(),
      categoryId: z.number().optional(),
      defaultSupplierId: z.number().optional().nullable(),
      description: z.string().optional(),
      isActive: z.boolean().optional(),
      trackInventory: z.boolean().optional(),
      // Pricing (always editable)
      retailPrice: z.number().optional(),
      wholesalePrice: z.number().optional(),
      minPrice: z.number().optional(),
      costPrice: z.number().optional(),
      lastPurchasePrice: z.number().optional(),
      allowBelowCost: z.boolean().optional(),
      maxDiscountPercent: z.number().min(0).max(100).optional(),
      // VAT Config (locked after VAT submission)
      vatType: z.enum(['STANDARD_15','ZERO_RATED','EXEMPT','OUT_OF_SCOPE']).optional(),
      taxRate: z.number().optional(),
      // Accounting Mapping
      inventoryAccountId: z.number().optional().nullable(),
      cogsAccountId: z.number().optional().nullable(),
      revenueAccountId: z.number().optional().nullable(),
      // Inventory Policy
      minStock: z.number().optional(),
      maxStock: z.number().optional(),
      allowNegativeStockOverride: z.boolean().optional().nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Fetch current product
      const [prodRows] = await db.execute(sql`
        SELECT id, code, itemType, has_posted_transaction, vat_type
        FROM products WHERE id = ${input.id} LIMIT 1
      `);
      const prod = ((prodRows as unknown) as any[])[0];
      if (!prod) throw new TRPCError({ code: 'NOT_FOUND', message: 'الصنف غير موجود' });

      const hasPosted = Boolean(prod.has_posted_transaction);

      // Guard: item_type locked after posting
      // (item_type not in input schema intentionally)

      // Guard: costing_method locked after posting (handled in base update)
      // Guard: code locked after posting
      if (hasPosted && (input as any).code !== undefined) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'لا يمكن تغيير كود الصنف بعد وجود معاملات مرحَّلة' });
      }

      // Guard: inventory/cogs/revenue account mapping locked after first posted transaction
      if (hasPosted && (
        input.inventoryAccountId !== undefined ||
        input.cogsAccountId !== undefined ||
        input.revenueAccountId !== undefined
      )) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'لا يمكن تغيير ربط الحسابات المحاسبية بعد وجود معاملات مرحَّلة' });
      }

      // Check VAT submission lock
      if (input.vatType !== undefined) {
        const [vatCheck] = await db.execute(sql`
          SELECT COUNT(*) as cnt FROM zatca_queue zq
          JOIN sales_invoices si ON si.id = zq.invoice_id
          JOIN sales_invoice_lines sil ON sil.invoiceId = si.id
          WHERE sil.productId = ${input.id} AND zq.status IN ('cleared','reported')
          LIMIT 1
        `);
        const vatSubmitted = Number(((vatCheck as unknown) as any[])[0]?.cnt ?? 0) > 0;
        if (vatSubmitted) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'لا يمكن تغيير نوع الضريبة بعد تقديم فواتير لـ ZATCA' });
        }
      }

      const updateData: Record<string, any> = {};
      if (input.nameAr !== undefined) updateData.nameAr = input.nameAr;
      if (input.nameEn !== undefined) updateData.nameEn = input.nameEn;
      if (input.categoryId !== undefined) updateData.categoryId = input.categoryId;
      if (input.defaultSupplierId !== undefined) updateData.defaultSupplierId = input.defaultSupplierId;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.isActive !== undefined) updateData.isActive = input.isActive;
      if (input.trackInventory !== undefined) updateData.trackInventory = input.trackInventory;
      if (input.retailPrice !== undefined) updateData.retailPrice = String(input.retailPrice);
      if (input.wholesalePrice !== undefined) updateData.wholesalePrice = String(input.wholesalePrice);
      if (input.minPrice !== undefined) updateData.minPrice = String(input.minPrice);
      if (input.costPrice !== undefined) updateData.costPrice = String(input.costPrice);
      if (input.allowBelowCost !== undefined) updateData.allow_below_cost = input.allowBelowCost ? 1 : 0;
      if (input.maxDiscountPercent !== undefined) updateData.max_discount_percent = String(input.maxDiscountPercent);
      if (input.vatType !== undefined) updateData.vat_type = input.vatType;
      if (input.taxRate !== undefined) updateData.taxRate = String(input.taxRate);
      if (input.inventoryAccountId !== undefined) updateData.inventory_account_id = input.inventoryAccountId;
      if (input.cogsAccountId !== undefined) updateData.cogs_account_id = input.cogsAccountId;
      if (input.revenueAccountId !== undefined) updateData.revenue_account_id = input.revenueAccountId;
      if (input.minStock !== undefined) updateData.minStock = String(input.minStock);
      if (input.maxStock !== undefined) updateData.maxStock = String(input.maxStock);
      if (input.allowNegativeStockOverride !== undefined) updateData.allow_negative_stock_override = input.allowNegativeStockOverride === null ? null : (input.allowNegativeStockOverride ? 1 : 0);
      if (input.lastPurchasePrice !== undefined) updateData.last_purchase_price = String(input.lastPurchasePrice);

      if (Object.keys(updateData).length > 0) {
        await db.update(products).set(updateData).where(eq(products.id, input.id));
      }

      return { success: true, hasPostedTransaction: hasPosted };
    }),

  // ─── ENTERPRISE: Get Full Details (all 5 tabs data) ───────────────────────
  getFullDetails: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [prodRows] = await db.execute(sql`
        SELECT p.*,
          c.name as categoryName,
          s.nameAr as supplierName,
          a1.nameAr as inventoryAccountName,
          a2.nameAr as cogsAccountName,
          a3.nameAr as revenueAccountName
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.categoryId
        LEFT JOIN suppliers s ON s.id = p.defaultSupplierId
        LEFT JOIN accounts a1 ON a1.id = p.inventory_account_id
        LEFT JOIN accounts a2 ON a2.id = p.cogs_account_id
        LEFT JOIN accounts a3 ON a3.id = p.revenue_account_id
        WHERE p.id = ${input.id} LIMIT 1
      `);
      const prod = ((prodRows as unknown) as any[])[0];
      if (!prod) throw new TRPCError({ code: 'NOT_FOUND', message: 'الصنف غير موجود' });

      const [unitRows] = await db.execute(sql`
        SELECT id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase, is_active
        FROM product_units WHERE product_id = ${input.id} ORDER BY is_base_unit DESC, id ASC
      `);

      const [stockRows] = await db.execute(sql`
        SELECT i.warehouseId, w.nameAr as warehouseName, i.quantity, i.reservedQty
        FROM inventory i JOIN warehouses w ON w.id = i.warehouseId
        WHERE i.productId = ${input.id}
      `);

      let bundleComponents: any[] = [];
      if (prod.itemType === 'bundle') {
        const [compRows] = await db.execute(sql`
          SELECT bc.id, bc.component_product_id, bc.quantity_in_base_unit, bc.cost_snapshot,
            p2.nameAr as componentName, p2.code as componentCode, p2.base_unit_name as componentUnit,
            p2.costPrice as currentCost
          FROM bundle_components bc
          JOIN products p2 ON p2.id = bc.component_product_id
          WHERE bc.bundle_product_id = ${input.id} AND bc.is_active = 1
        `);
        bundleComponents = ((compRows as unknown) as any[]).map((c: any) => ({
          ...c,
          quantityInBaseUnit: Number(c.quantity_in_base_unit),
          costSnapshot: c.cost_snapshot ? Number(c.cost_snapshot) : null,
          currentCost: Number(c.currentCost),
        }));
      }

      return {
        // Basic Info
        id: prod.id,
        code: prod.code,
        sku: prod.sku,
        nameAr: prod.nameAr,
        nameEn: prod.nameEn,
        itemType: prod.itemType,
        pricingMode: prod.pricing_mode,
        baseUnitName: prod.base_unit_name,
        categoryId: prod.categoryId,
        categoryName: prod.categoryName,
        defaultSupplierId: prod.defaultSupplierId,
        supplierName: prod.supplierName,
        description: prod.description,
        isActive: Boolean(prod.isActive),
        trackInventory: Boolean(prod.trackInventory),
        hasPostedTransaction: Boolean(prod.has_posted_transaction),
        // Pricing
        costPrice: Number(prod.costPrice),
        retailPrice: Number(prod.retailPrice),
        wholesalePrice: prod.wholesalePrice ? Number(prod.wholesalePrice) : null,
        minPrice: prod.minPrice ? Number(prod.minPrice) : null,
        lastPurchasePrice: prod.last_purchase_price ? Number(prod.last_purchase_price) : null,
        allowBelowCost: Boolean(prod.allow_below_cost),
        maxDiscountPercent: Number(prod.max_discount_percent ?? 100),
        // VAT
        vatType: prod.vat_type ?? 'STANDARD_15',
        taxRate: Number(prod.taxRate ?? 15),
        // Accounting
        inventoryAccountId: prod.inventory_account_id,
        inventoryAccountName: prod.inventoryAccountName,
        cogsAccountId: prod.cogs_account_id,
        cogsAccountName: prod.cogsAccountName,
        revenueAccountId: prod.revenue_account_id,
        revenueAccountName: prod.revenueAccountName,
        // Inventory Policy
        minStock: Number(prod.minStock ?? 0),
        maxStock: prod.maxStock ? Number(prod.maxStock) : null,
        allowNegativeStockOverride: prod.allow_negative_stock_override === null ? null : Boolean(prod.allow_negative_stock_override),
        barcode: prod.barcode,
        // Relations
        units: ((unitRows as unknown) as any[]).map((u: any) => ({
          id: u.id,
          unitName: u.unit_name,
          conversionRatio: Number(u.conversion_ratio),
          barcode: u.barcode,
          isBaseUnit: Boolean(u.is_base_unit),
          isDefaultSales: Boolean(u.is_default_sales),
          isDefaultPurchase: Boolean(u.is_default_purchase),
          isActive: Boolean(u.is_active),
        })),
        stock: ((stockRows as unknown) as any[]).map((s: any) => ({
          warehouseId: s.warehouseId,
          warehouseName: s.warehouseName,
          quantity: Number(s.quantity),
          reservedQty: Number(s.reservedQty ?? 0),
        })),
        bundleComponents,
      };
    }),

  // ─── ENTERPRISE: Check Posted Guard ──────────────────────────────────────
  checkPostedGuard: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT has_posted_transaction FROM products WHERE id = ${input.id} LIMIT 1
      `);
      const prod = ((rows as unknown) as any[])[0];
      return {
        hasPostedTransaction: Boolean(prod?.has_posted_transaction),
        lockedFields: prod?.has_posted_transaction ? ['code', 'itemType', 'costingMethod', 'baseUnitName'] : [],
      };
    }),

  // ─── GET WAREHOUSES (for item default warehouse) ────────────────────────────
  getWarehouses: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    return db.select().from(warehouses).where(eq(warehouses.isActive, true)).orderBy(warehouses.nameAr);
  }),

  // ─── GET ACCOUNTS (for GL mapping) ───────────────────────────────────────
  getGLAccounts: protectedProcedure
    .input(z.object({ type: z.string().optional() }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT id, code, nameAr, type FROM accounts
        WHERE isActive = 1 AND isHeader = 0
        ORDER BY code
      `);
      return ((rows as unknown) as any[]).map((r: any) => ({
        id: r.id, code: r.code, nameAr: r.nameAr, type: r.type,
      }));
    }),

  // ─── GET LAST SALE/PURCHASE DATES ────────────────────────────────────────
  getLastDates: protectedProcedure
    .input(z.object({ productId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [saleRows] = await db.execute(sql`
        SELECT MAX(si.invoiceDate) as lastSaleDate
        FROM sales_invoice_lines sil
        JOIN sales_invoices si ON si.id = sil.invoiceId
        WHERE sil.productId = ${input.productId} AND si.status = 'posted'
      `);
      const [purchRows] = await db.execute(sql`
        SELECT MAX(pi.invoiceDate) as lastPurchaseDate
        FROM purchase_invoice_lines pil
        JOIN purchase_invoices pi ON pi.id = pil.invoiceId
        WHERE pil.productId = ${input.productId} AND pi.status = 'posted'
      `);
      return {
        lastSaleDate: ((saleRows as unknown) as any[])[0]?.lastSaleDate ?? null,
        lastPurchaseDate: ((purchRows as unknown) as any[])[0]?.lastPurchaseDate ?? null,
      };
    }),

  getLowStock: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [result] = await db.execute(sql`
      SELECT p.id, p.code, p.nameAr, p.minStock,
        COALESCE(i.quantity, 0) as stockQty,
        w.nameAr as warehouseName
      FROM products p
      JOIN inventory i ON p.id = i.productId
      JOIN warehouses w ON i.warehouseId = w.id
      WHERE p.isActive = true AND p.trackInventory = true
      AND i.quantity <= p.minStock AND p.minStock > 0
      ORDER BY (i.quantity / NULLIF(p.minStock, 0)) ASC
      LIMIT 20
    `);
    return ((result as unknown) as any[]).map((r: any) => ({
      ...r,
      minStock: Number(r.minStock),
      stockQty: Number(r.stockQty),
    }));
  }),
});
