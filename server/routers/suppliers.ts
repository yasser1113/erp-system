import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { suppliers, purchaseInvoices, payments, paymentAllocations, journalEntries, auditLogs } from "../../drizzle/schema";
import { eq, like, or, and, sql, desc, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";

export const suppliersRouter = router({
  list: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      isActive: z.boolean().optional(),
      blockSupplier: z.boolean().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;
      const conditions = [];
      if (input.search) {
        conditions.push(or(
          like(suppliers.nameAr, `%${input.search}%`),
          like(suppliers.nameEn, `%${input.search}%`),
          like(suppliers.phone, `%${input.search}%`),
          like(suppliers.code, `%${input.search}%`),
          like(suppliers.taxNumber, `%${input.search}%`)
        ));
      }
      if (input.isActive !== undefined) conditions.push(eq(suppliers.isActive, input.isActive));
      if (input.blockSupplier !== undefined) conditions.push(eq(suppliers.blockSupplier, input.blockSupplier));

      const [data, countResult] = await Promise.all([
        conditions.length > 0
          ? db.select().from(suppliers).where(and(...conditions)).orderBy(suppliers.nameAr).limit(input.limit).offset(offset)
          : db.select().from(suppliers).orderBy(suppliers.nameAr).limit(input.limit).offset(offset),
        db.select({ count: sql<number>`count(*)` }).from(suppliers)
          .where(conditions.length > 0 ? and(...conditions) : undefined),
      ]);

      return {
        data: data.map(s => ({
          ...s,
          balance: Number(s.balance),
          creditLimit: Number(s.creditLimit || 0),
          creditBalance: Number(s.creditBalance || 0),
        })),
        total: Number(countResult[0]?.count || 0),
      };
    }),

  getById: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const result = await db.select().from(suppliers).where(eq(suppliers.id, input)).limit(1);
    if (!result[0]) return null;
    return {
      ...result[0],
      balance: Number(result[0].balance),
      creditLimit: Number(result[0].creditLimit || 0),
      creditBalance: Number(result[0].creditBalance || 0),
    };
  }),

  create: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      taxNumber: z.string().optional(),
      paymentTerms: z.number().default(0),
      creditDays: z.number().default(30),
      creditLimit: z.number().default(0),
      allowCreditPurchases: z.boolean().default(true),
      glAccountId: z.number().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(suppliers).values({
        ...input,
        balance: "0",
        creditBalance: "0",
        creditLimit: String(input.creditLimit),
      });
      // Audit log
      await db.insert(auditLogs).values({
        userId: ctx.user.id,
        action: "CREATE",
        tableName: "suppliers",
        recordId: (result as any).insertId,
        newValues: input,
        ipAddress: "system",
      }).catch(() => {});
      return { id: (result as any).insertId };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().optional(),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      taxNumber: z.string().optional(),
      paymentTerms: z.number().optional(),
      creditDays: z.number().optional(),
      creditLimit: z.number().optional(),
      allowCreditPurchases: z.boolean().optional(),
      blockSupplier: z.boolean().optional(),
      glAccountId: z.number().optional(),
      notes: z.string().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { id, ...data } = input;

      // Fetch old values for audit
      const [old] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
      if (!old) throw new TRPCError({ code: "NOT_FOUND", message: "المورد غير موجود" });

      const updateData: Record<string, unknown> = { ...data };
      if (data.creditLimit !== undefined) updateData.creditLimit = String(data.creditLimit);

      await db.update(suppliers).set(updateData).where(eq(suppliers.id, id));

      // Audit log for credit limit changes
      if (data.creditLimit !== undefined && Number(old.creditLimit) !== data.creditLimit) {
      await db.insert(auditLogs).values({
        userId: ctx.user.id,
        action: "CREDIT_LIMIT_CHANGE",
        tableName: "suppliers",
        recordId: id,
        oldValues: { creditLimit: old.creditLimit },
        newValues: { creditLimit: data.creditLimit },
        ipAddress: "system",
      }).catch(() => {});
      }
      return { success: true };
    }),

  delete: protectedProcedure.input(z.number()).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    // Check for transactions
    const invCountResult = await db.execute(sql`SELECT COUNT(*) as cnt FROM purchase_invoices WHERE supplierId = ${input}`);
    const payCountResult = await db.execute(sql`SELECT COUNT(*) as cnt FROM payments WHERE partyId = ${input} AND partyType = 'supplier'`);
    const invRows = (invCountResult as unknown as any[][])[0] || [];
    const payRows = (payCountResult as unknown as any[][])[0] || [];
    if (Number(invRows[0]?.cnt) > 0 || Number(payRows[0]?.cnt) > 0) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يمكن حذف مورد له معاملات. يمكن تعطيله بدلاً من ذلك." });
    }
    await db.delete(suppliers).where(eq(suppliers.id, input));
    return { success: true };
  }),

  getStatement: protectedProcedure
    .input(z.object({
      supplierId: z.number(),
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const conditions = [`pi.supplierId = ${input.supplierId}`];
      if (input.fromDate) conditions.push(`pi.invoiceDate >= '${input.fromDate}'`);
      if (input.toDate) conditions.push(`pi.invoiceDate <= '${input.toDate} 23:59:59'`);

      const invoiceResult = await db.execute(sql.raw(`
        SELECT
          pi.id,
          pi.invoiceNumber,
          pi.type,
          pi.invoiceDate,
          pi.dueDate,
          pi.totalAmount,
          pi.paidAmount,
          pi.remainingAmount,
          pi.status,
          pi.paymentMethod
        FROM purchase_invoices pi
        WHERE ${conditions.join(' AND ')}
        ORDER BY pi.invoiceDate ASC, pi.id ASC
      `));
      const invoiceRows = (invoiceResult as unknown as any[][])[0] || [];

      const paymentResult = await db.execute(sql.raw(`
        SELECT
          p.id,
          p.paymentNumber,
          p.paymentDate,
          p.amount,
          p.paymentMethod,
          p.status,
          p.notes
        FROM payments p
        WHERE p.partyId = ${input.supplierId}
          AND p.partyType = 'supplier'
          AND p.status = 'posted'
          ${input.fromDate ? `AND p.paymentDate >= '${input.fromDate}'` : ''}
          ${input.toDate ? `AND p.paymentDate <= '${input.toDate} 23:59:59'` : ''}
        ORDER BY p.paymentDate ASC, p.id ASC
      `));
      const paymentRows = (paymentResult as unknown as any[][])[0] || [];

      // Build statement with running balance
      const transactions: Array<{
        date: string;
        type: string;
        reference: string;
        debit: number;
        credit: number;
        balance: number;
        id: number;
        docType: string;
      }> = [];

      let balance = 0;

      // Merge and sort by date
      const allRows = [
        ...(invoiceRows as any[]).map(r => ({ ...r, _type: 'invoice' })),
        ...(paymentRows as any[]).map(r => ({ ...r, _type: 'payment' })),
      ].sort((a, b) => new Date(a.invoiceDate || a.paymentDate).getTime() - new Date(b.invoiceDate || b.paymentDate).getTime());

      for (const row of allRows) {
        if (row._type === 'invoice') {
          const amount = Number(row.totalAmount);
          if (row.type === 'purchase') {
            balance += amount;
            transactions.push({ date: row.invoiceDate, type: 'فاتورة مشتريات', reference: row.invoiceNumber, debit: 0, credit: amount, balance, id: row.id, docType: 'purchase_invoice' });
          } else {
            balance -= amount;
            transactions.push({ date: row.invoiceDate, type: 'مرتجع مشتريات', reference: row.invoiceNumber, debit: amount, credit: 0, balance, id: row.id, docType: 'purchase_return' });
          }
        } else {
          const amount = Number(row.amount);
          balance -= amount;
          transactions.push({ date: row.paymentDate, type: 'سند دفع', reference: row.paymentNumber, debit: amount, credit: 0, balance, id: row.id, docType: 'supplier_payment' });
        }
      }

      const [supplierRow] = await db.select().from(suppliers).where(eq(suppliers.id, input.supplierId)).limit(1);

      return {
        supplier: supplierRow ? { ...supplierRow, balance: Number(supplierRow.balance), creditLimit: Number(supplierRow.creditLimit || 0) } : null,
        transactions,
        totalOutstanding: balance,
      };
    }),

  getNextCode: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [result] = await db.execute(sql`SELECT MAX(CAST(SUBSTRING(code, 3) AS UNSIGNED)) as maxNum FROM suppliers WHERE code LIKE 'S-%'`);
    const rows = (result as unknown as any[]);
    const maxNum = Number(rows[0]?.maxNum || 0);
    return `S-${String(maxNum + 1).padStart(3, "0")}`;
  }),
});
