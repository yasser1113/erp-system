import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { inventory, inventoryMovements, warehouses, products } from "../../drizzle/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { z } from "zod";

export const inventoryRouter = router({
  getStock: protectedProcedure
    .input(z.object({ warehouseId: z.number().optional(), productId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const conditions = [];
      if (input.warehouseId) conditions.push(eq(inventory.warehouseId, input.warehouseId));
      if (input.productId) conditions.push(eq(inventory.productId, input.productId));
      const result = await db.execute(sql`
        SELECT i.*, p.nameAr, p.code, p.barcode, p.minStock, p.retailPrice, w.nameAr as warehouseName
        FROM inventory i
        JOIN products p ON i.productId = p.id
        JOIN warehouses w ON i.warehouseId = w.id
        WHERE p.isActive = true
        ${input.warehouseId ? sql`AND i.warehouseId = ${input.warehouseId}` : sql``}
        ${input.productId ? sql`AND i.productId = ${input.productId}` : sql``}
        ORDER BY p.nameAr
      `);
      return (result as unknown as any[]).map(r => ({
        ...r,
        quantity: Number(r.quantity),
        avgCost: Number(r.avgCost),
        minStock: Number(r.minStock),
        retailPrice: Number(r.retailPrice),
      }));
    }),

  getMovements: protectedProcedure
    .input(z.object({
      productId: z.number().optional(),
      warehouseId: z.number().optional(),
      type: z.string().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;
      const result = await db.execute(sql`
        SELECT im.*, p.nameAr as productName, p.code as productCode, w.nameAr as warehouseName, u.name as userName
        FROM inventory_movements im
        JOIN products p ON im.productId = p.id
        JOIN warehouses w ON im.warehouseId = w.id
        LEFT JOIN users u ON im.createdBy = u.id
        ${input.productId ? sql`WHERE im.productId = ${input.productId}` : sql`WHERE 1=1`}
        ${input.warehouseId ? sql`AND im.warehouseId = ${input.warehouseId}` : sql``}
        ${input.type ? sql`AND im.type = ${input.type}` : sql``}
        ORDER BY im.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      return (result as unknown as any[]).map(r => ({
        ...r,
        quantity: Number(r.quantity),
        unitCost: Number(r.unitCost),
        totalCost: Number(r.totalCost),
      }));
    }),

  getWarehouses: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    return db.select().from(warehouses).where(eq(warehouses.isActive, true)).orderBy(warehouses.nameAr);
  }),

  adjust: protectedProcedure
    .input(z.object({
      productId: z.number(),
      warehouseId: z.number(),
      quantity: z.number(),
      type: z.enum(["adjustment", "disposal"]),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Update inventory
      await db.execute(sql`
        INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
        VALUES (${input.productId}, ${input.warehouseId}, ${input.quantity}, 0)
        ON DUPLICATE KEY UPDATE quantity = quantity + ${input.quantity}
      `);

      // Record movement
      await db.insert(inventoryMovements).values({
        productId: input.productId,
        warehouseId: input.warehouseId,
        type: input.type,
        quantity: String(input.quantity),
        notes: input.notes,
        createdBy: ctx.user?.id,
      });

      return { success: true };
    }),
});
