import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

export const priceListsRouter = router({
  list: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.execute(sql`SELECT * FROM price_lists WHERE isActive = true ORDER BY isDefault DESC, nameAr`);
    return rows as any[];
  }),

  getItems: protectedProcedure
    .input(z.object({ priceListId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT pli.*, p.nameAr, p.nameEn, p.code as sku, p.retailPrice as defaultPrice
        FROM price_list_items pli
        JOIN products p ON pli.productId = p.id
        WHERE pli.priceListId = ${input.priceListId}
        ORDER BY p.nameAr
      `);
      return rows as any[];
    }),

  create: protectedProcedure
    .input(z.object({
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      description: z.string().optional(),
      isDefault: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      if (input.isDefault) {
        await db.execute(sql`UPDATE price_lists SET isDefault = false`);
      }
      const result = await db.execute(sql`
        INSERT INTO price_lists (nameAr, nameEn, description, isDefault)
        VALUES (${input.nameAr}, ${input.nameEn ?? null}, ${input.description ?? null}, ${input.isDefault})
      `);
      return { id: (result as any).insertId };
    }),

  setItemPrice: protectedProcedure
    .input(z.object({
      priceListId: z.number(),
      productId: z.number(),
      price: z.number().min(0),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`
        INSERT INTO price_list_items (priceListId, productId, price)
        VALUES (${input.priceListId}, ${input.productId}, ${input.price})
        ON DUPLICATE KEY UPDATE price = ${input.price}
      `);
      return { success: true };
    }),

  bulkSetPrices: protectedProcedure
    .input(z.object({
      priceListId: z.number(),
      items: z.array(z.object({ productId: z.number(), price: z.number().min(0) })),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      for (const item of input.items) {
        await db.execute(sql`
          INSERT INTO price_list_items (priceListId, productId, price)
          VALUES (${input.priceListId}, ${item.productId}, ${item.price})
          ON DUPLICATE KEY UPDATE price = ${item.price}
        `);
      }
      return { success: true, count: input.items.length };
    }),

  getProductPrice: protectedProcedure
    .input(z.object({ priceListId: z.number(), productId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [row] = await db.execute(sql`
        SELECT pli.price, pl.nameAr as listName
        FROM price_list_items pli
        JOIN price_lists pl ON pli.priceListId = pl.id
        WHERE pli.priceListId = ${input.priceListId} AND pli.productId = ${input.productId}
      `);
      return row as any ?? null;
    }),
});
