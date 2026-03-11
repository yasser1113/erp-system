import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
// Phase 1-A: Import the GL posting function that was written but never wired
import { postDisposalJournalEntry } from "../accounting-engine";

export const disposalRouter = router({
  list: protectedProcedure
    .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { data: [], total: 0 };
      const offset = (input.page - 1) * input.limit;
      const where = input.status ? sql`WHERE dn.status = ${input.status}` : sql``;
      const rows = await db.execute(sql`
        SELECT dn.*, w.nameAr as warehouseName
        FROM disposal_notes dn
        JOIN warehouses w ON dn.warehouseId = w.id
        ${where}
        ORDER BY dn.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const [countRow] = await db.execute(sql`SELECT COUNT(*) as total FROM disposal_notes dn ${where}`);
      return { data: rows as any[], total: Number((countRow as any)?.total ?? 0) };
    }),

  getById: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return null;
    const [note] = await db.execute(sql`
      SELECT dn.*, w.nameAr as warehouseName
      FROM disposal_notes dn JOIN warehouses w ON dn.warehouseId = w.id
      WHERE dn.id = ${input.id}
    `);
    if (!note) return null;
    const lines = await db.execute(sql`
      SELECT dnl.*, p.nameAr, p.barcode
      FROM disposal_note_lines dnl JOIN products p ON dnl.productId = p.id
      WHERE dnl.disposalNoteId = ${input.id}
    `);
    return { ...(note as any), lines: lines as any[] };
  }),

  create: protectedProcedure
    .input(z.object({
      warehouseId: z.number(),
      reason: z.string().optional(),
      lines: z.array(z.object({
        productId: z.number(),
        quantity: z.number().min(0.001),
        notes: z.string().optional(),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const year = new Date().getFullYear();
      const [countRow] = await db.execute(sql`SELECT COUNT(*) as cnt FROM disposal_notes WHERE YEAR(createdAt) = ${year}`);
      const seq = Number((countRow as any)?.cnt ?? 0) + 1;
      const noteNumber = `DSP-${year}-${String(seq).padStart(4, "0")}`;

      const result = await db.execute(sql`
        INSERT INTO disposal_notes (noteNumber, warehouseId, reason, status, createdBy)
        VALUES (${noteNumber}, ${input.warehouseId}, ${input.reason ?? null}, 'draft', ${ctx.user.id})
      `);
      const noteId = (result as any).insertId;

      let totalCost = 0;
      for (const line of input.lines) {
        const [prod] = await db.execute(sql`SELECT costPrice FROM products WHERE id = ${line.productId}`);
        const cost = Number((prod as any)?.costPrice ?? 0);
        const lineTotal = cost * line.quantity;
        totalCost += lineTotal;
        await db.execute(sql`
          INSERT INTO disposal_note_lines (disposalNoteId, productId, quantity, costSnapshot, lineTotal, notes)
          VALUES (${noteId}, ${line.productId}, ${line.quantity}, ${cost}, ${lineTotal}, ${line.notes ?? null})
        `);
      }
      await db.execute(sql`UPDATE disposal_notes SET totalCost = ${totalCost} WHERE id = ${noteId}`);
      return { id: noteId, noteNumber };
    }),

  post: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [note] = await db.execute(sql`SELECT * FROM disposal_notes WHERE id = ${input.id}`);
      if (!note) throw new TRPCError({ code: "NOT_FOUND", message: "مذكرة الإتلاف غير موجودة" });
      if ((note as any).status !== "draft") throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن ترحيل هذه المذكرة" });

      const lines = await db.execute(sql`SELECT * FROM disposal_note_lines WHERE disposalNoteId = ${input.id}`);

      // Phase 3 P7: Wrap inventory deductions and status update in a transaction.
      // The GL entry (postDisposalJournalEntry) runs inside the transaction so
      // a GL failure rolls back the inventory deduction as well.
      await (db as any).transaction(async (tx: any) => {
        for (const line of lines as any[]) {
          await tx.execute(sql`
            UPDATE inventory SET quantity = quantity - ${line.quantity}
            WHERE productId = ${line.productId} AND warehouseId = ${(note as any).warehouseId}
          `);
          await tx.execute(sql`
            INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
            VALUES (${line.productId}, ${(note as any).warehouseId}, 'disposal', ${line.quantity}, ${line.costSnapshot}, ${line.lineTotal}, 'disposal_note', ${input.id}, 'مذكرة إتلاف', ${ctx.user.id})
          `);
        }
        await tx.execute(sql`UPDATE disposal_notes SET status = 'posted', postedBy = ${ctx.user.id}, postedAt = NOW() WHERE id = ${input.id}`);

        // Phase 1-A GL wiring inside transaction
        await postDisposalJournalEntry({
          disposalId: input.id,
          disposalNumber: (note as any).noteNumber,
          totalCost: Number((note as any).totalCost ?? 0),
          createdBy: ctx.user.id,
        });
        // Transaction commits here — inventory + GL are atomic.
      });

      return { success: true };
    }),

  cancel: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Phase 2D: Explicitly load and check status before any write.
      // The old query used WHERE status = 'draft' which silently did nothing
      // on posted records — the caller had no way to distinguish a successful
      // cancel from a no-op.  We now throw FORBIDDEN on posted records to make
      // the protection explicit and visible to the caller.
      const [note] = await db.execute(sql`SELECT status FROM disposal_notes WHERE id = ${input.id}`) as any[];
      const current = (note as any)?.status;
      if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "مذكرة الإتلاف غير موجودة" });
      if (current === "posted") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "IMMUTABLE_VIOLATION: لا يمكن إلغاء مذكرة إتلاف مرحَّلة. استخدم إجراء العكس.",
        });
      }

      await db.execute(sql`UPDATE disposal_notes SET status = 'cancelled' WHERE id = ${input.id} AND status = 'draft'`);
      return { success: true };
    }),
});
