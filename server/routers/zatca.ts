import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import * as crypto from "crypto";

// توليد QR Code بيانات ZATCA (TLV Encoding)
function generateZATCAQR(params: {
  sellerName: string;
  vatNumber: string;
  invoiceDate: string;
  invoiceTotal: string;
  vatTotal: string;
}): string {
  const encode = (tag: number, value: string): Buffer => {
    const valueBuffer = Buffer.from(value, "utf8");
    return Buffer.concat([
      Buffer.from([tag]),
      Buffer.from([valueBuffer.length]),
      valueBuffer,
    ]);
  };
  const tlv = Buffer.concat([
    encode(1, params.sellerName),
    encode(2, params.vatNumber),
    encode(3, params.invoiceDate),
    encode(4, params.invoiceTotal),
    encode(5, params.vatTotal),
  ]);
  return tlv.toString("base64");
}

export const zatcaRouter = router({
  getQueue: protectedProcedure
    .input(z.object({ status: z.string().optional(), page: z.number().default(1), limit: z.number().default(20) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const offset = (input.page - 1) * input.limit;
      const where = input.status ? sql`WHERE zq.status = ${input.status}` : sql``;
      const rows = await db.execute(sql`
        SELECT zq.*, si.invoiceNumber, si.totalAmount, si.vatTotal
        FROM zatca_queue zq
        JOIN sales_invoices si ON zq.invoiceId = si.id
        ${where}
        ORDER BY zq.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const [countRow] = await db.execute(sql`SELECT COUNT(*) as total FROM zatca_queue zq ${where}`);
      return { data: rows as any[], total: Number((countRow as any)?.total ?? 0) };
    }),

  generateQR: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [invoice] = await db.execute(sql`
        SELECT si.*, c.nameAr as customerName, c.taxNumber as customerTax
        FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        WHERE si.id = ${input.invoiceId}
      `);
      if (!invoice) throw new Error("الفاتورة غير موجودة");
      const inv = invoice as any;
      const settings = await db.execute(sql`SELECT * FROM system_settings WHERE settingKey IN ('company_name', 'vat_number')`);
      const settingsMap: Record<string, string> = {};
      (settings as any[]).forEach(s => { settingsMap[s.settingKey] = s.settingValue; });

      const qrData = generateZATCAQR({
        sellerName: settingsMap["company_name"] || "الشركة",
        vatNumber: settingsMap["vat_number"] || "300000000000003",
        invoiceDate: new Date(inv.invoiceDate || inv.createdAt).toISOString(),
        invoiceTotal: String(inv.totalAmount || 0),
        vatTotal: String(inv.vatTotal || 0),
      });
      return { qrData, invoice: inv };
    }),

  addToQueue: protectedProcedure
    .input(z.object({ invoiceId: z.number(), invoiceType: z.enum(["B2B", "B2C"]).default("B2C") }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [existing] = await db.execute(sql`SELECT id FROM zatca_queue WHERE invoiceId = ${input.invoiceId} AND status IN ('pending','processing','success')`);
      if (existing) return { success: true, message: "الفاتورة موجودة بالفعل في الطابور" };
      await db.execute(sql`
        INSERT INTO zatca_queue (invoiceId, invoiceType, status)
        VALUES (${input.invoiceId}, ${input.invoiceType}, 'pending')
      `);
      return { success: true };
    }),

  getStats: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { pending: 0, success: 0, failed: 0, total: 0 };
    const [stats] = await db.execute(sql`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
      FROM zatca_queue
    `);
    return stats as any;
  }),

  retry: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`UPDATE zatca_queue SET status = 'pending', retryCount = retryCount + 1, nextRetryAt = NULL WHERE id = ${input.id}`);
      return { success: true };
    }),
});
