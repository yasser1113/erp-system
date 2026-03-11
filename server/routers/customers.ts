import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { customers } from "../../drizzle/schema";
import { eq, like, or, and, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAuditLog } from "../accounting-engine";
import { TRPCError } from "@trpc/server";

export const customersRouter = router({
  // ── List ────────────────────────────────────────────────────────────────────
  list: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      isActive: z.boolean().optional(),
      blocked: z.boolean().optional(),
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
          like(customers.nameAr, `%${input.search}%`),
          like(customers.nameEn, `%${input.search}%`),
          like(customers.phone, `%${input.search}%`),
          like(customers.code, `%${input.search}%`),
          like(customers.taxNumber, `%${input.search}%`)
        ));
      }
      if (input.isActive !== undefined) conditions.push(eq(customers.isActive, input.isActive));
      if (input.blocked !== undefined) conditions.push(eq(customers.blockCustomer, input.blocked));

      const [data, countResult] = await Promise.all([
        conditions.length > 0
          ? db.select().from(customers).where(and(...conditions)).orderBy(customers.nameAr).limit(input.limit).offset(offset)
          : db.select().from(customers).orderBy(customers.nameAr).limit(input.limit).offset(offset),
        db.select({ count: sql<number>`count(*)` }).from(customers)
          .where(conditions.length > 0 ? and(...conditions) : undefined),
      ]);

      return {
        data: data.map(c => ({
          ...c,
          balance: Number(c.balance),
          creditLimit: Number(c.creditLimit),
          creditBalance: Number(c.creditBalance),
        })),
        total: Number(countResult[0]?.count || 0),
      };
    }),

  // ── Get By ID ───────────────────────────────────────────────────────────────
  getById: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const result = await db.select().from(customers).where(eq(customers.id, input)).limit(1);
    if (!result[0]) return null;
    const [invoicesRaw, paymentsRaw, totalsRaw] = await Promise.all([
      db.execute(sql`
        SELECT id, invoiceNumber, invoiceDate, totalAmount, paidAmount, remainingAmount, status, invoice_category
        FROM sales_invoices WHERE customerId = ${input} AND type = 'sale' ORDER BY invoiceDate DESC LIMIT 20
      `),
      db.execute(sql`
        SELECT id, paymentDate, amount, paymentMethod, notes, status
        FROM payments WHERE partyType = 'customer' AND partyId = ${input} ORDER BY paymentDate DESC LIMIT 20
      `),
      db.execute(sql`
        SELECT
          COALESCE(SUM(totalAmount), 0) as totalSales,
          COALESCE(SUM(CASE WHEN status IN ('posted','partial') THEN remainingAmount ELSE 0 END), 0) as totalOutstanding
        FROM sales_invoices WHERE customerId = ${input} AND type = 'sale' AND status != 'cancelled'
      `),
    ]);
    const totals = (totalsRaw as unknown as any[])[0] || {};
    return {
      ...result[0],
      balance: Number(result[0].balance),
      creditLimit: Number(result[0].creditLimit),
      creditBalance: Number(result[0].creditBalance),
      invoices: (invoicesRaw as unknown as any[]).map(r => ({
        ...r,
        totalAmount: Number(r.totalAmount),
        paidAmount: Number(r.paidAmount),
        remainingAmount: Number(r.remainingAmount),
      })),
      payments: (paymentsRaw as unknown as any[]).map(r => ({
        ...r,
        amount: Number(r.amount),
      })),
      totalSales: Number(totals.totalSales || 0),
      totalOutstanding: Number(totals.totalOutstanding || 0),
    };
  }),

  // ── Create ──────────────────────────────────────────────────────────────────
  create: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      phone2: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      taxNumber: z.string().optional(),
      creditLimit: z.number().default(0),
      creditDays: z.number().default(30),
      allowCreditSales: z.boolean().default(true),
      blockCustomer: z.boolean().default(false),
      showLastPrice: z.boolean().default(true),
      salesRepId: z.number().optional(),
      priceListId: z.number().optional(),
      departmentId: z.number().optional(),
      paymentTerms: z.number().default(0),
      customerType: z.enum(["retail", "wholesale"]).default("retail"),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(customers).values({
        ...input,
        creditLimit: String(input.creditLimit),
        balance: "0",
        creditBalance: "0",
      });
      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "CREATE",
        tableName: "customers",
        recordId: (result as any).insertId,
        newValues: { code: input.code, nameAr: input.nameAr, creditLimit: input.creditLimit },
      });
      return { id: (result as any).insertId };
    }),

  // ── Update ──────────────────────────────────────────────────────────────────
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().optional(),
      nameEn: z.string().optional(),
      phone: z.string().optional(),
      phone2: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      taxNumber: z.string().optional(),
      creditLimit: z.number().optional(),
      creditDays: z.number().optional(),
      allowCreditSales: z.boolean().optional(),
      blockCustomer: z.boolean().optional(),
      showLastPrice: z.boolean().optional(),
      salesRepId: z.number().optional(),
      priceListId: z.number().optional(),
      departmentId: z.number().optional(),
      paymentTerms: z.number().optional(),
      customerType: z.enum(["retail", "wholesale"]).optional(),
      notes: z.string().optional(),
      isActive: z.boolean().optional(),
      supervisorPin: z.string().optional(), // required when changing creditLimit
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Get old values for audit
      const [old] = await db.select().from(customers).where(eq(customers.id, input.id)).limit(1);
      if (!old) throw new TRPCError({ code: "NOT_FOUND", message: "العميل غير موجود" });

      // If creditLimit is changing, require supervisor PIN
      if (input.creditLimit !== undefined && Number(old.creditLimit) !== input.creditLimit) {
        if (input.supervisorPin) {
          const [pinRow] = await db.execute(sql`
            SELECT value FROM settings WHERE key = 'supervisor_pin' LIMIT 1
          `);
          const storedPin = (pinRow as unknown as any[])[0]?.value;
          if (storedPin && input.supervisorPin !== storedPin) {
            throw new TRPCError({ code: "FORBIDDEN", message: "رمز المشرف غير صحيح" });
          }
        }
        // Log credit limit change
      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "CREDIT_LIMIT_CHANGE",
          tableName: "customers",
          recordId: input.id,
          oldValues: { creditLimit: Number(old.creditLimit) },
          newValues: { creditLimit: input.creditLimit },
          notes: `تغيير حد الائتمان من ${old.creditLimit} إلى ${input.creditLimit}`,
        });
      }

      const { id, supervisorPin, creditLimit, ...rest } = input;
      const updateData: any = { ...rest };
      if (creditLimit !== undefined) updateData.creditLimit = String(creditLimit);
      await db.update(customers).set(updateData).where(eq(customers.id, id));

      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "UPDATE",
        tableName: "customers",
        recordId: id,
        oldValues: { nameAr: old.nameAr, blockCustomer: old.blockCustomer },
        newValues: updateData,
      });
      return { success: true };
    }),

  // ── Delete (deactivate only if no transactions) ──────────────────────────────
  delete: protectedProcedure.input(z.number()).mutation(async ({ input, ctx }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    // Check for transactions
    const [txCheck] = await db.execute(sql`
      SELECT COUNT(*) as cnt FROM sales_invoices WHERE customerId = ${input}
      UNION ALL
      SELECT COUNT(*) as cnt FROM payments WHERE partyType = 'customer' AND partyId = ${input}
    `);
    const rows = txCheck as unknown as any[];
    const hasTransactions = rows.some((r: any) => Number(r.cnt) > 0);
    if (hasTransactions) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "لا يمكن حذف العميل لوجود معاملات مرتبطة به. يمكن تعطيله بدلاً من ذلك.",
      });
    }

    await db.update(customers).set({ isActive: false }).where(eq(customers.id, input));
    await writeAuditLog({
      userId: ctx.user?.id,
      userName: ctx.user?.name ?? undefined,
      action: "DEACTIVATE",
      tableName: "customers",
      recordId: input,
    });
    return { success: true };
  }),

  // ── Customer Statement (كشف الحساب) ─────────────────────────────────────────
  getStatement: protectedProcedure
    .input(z.object({
      customerId: z.number(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Opening balance before fromDate
      let openingBalance = 0;
      if (input.fromDate) {
        const [obResult] = await db.execute(sql`
          SELECT
            COALESCE(SUM(CASE WHEN t = 'invoice' THEN amt ELSE -amt END), 0) as ob
          FROM (
            SELECT 'invoice' as t, totalAmount as amt FROM sales_invoices
            WHERE customerId = ${input.customerId} AND type = 'sale' AND status != 'cancelled'
              AND invoiceDate < ${input.fromDate}
            UNION ALL
            SELECT 'payment' as t, amount as amt FROM payments
            WHERE partyType = 'customer' AND partyId = ${input.customerId}
              AND status != 'cancelled' AND paymentDate < ${input.fromDate}
          ) sub
        `);
        openingBalance = Number((obResult as unknown as any[])[0]?.ob || 0);
      }

      const result = await db.execute(sql`
        SELECT
          'invoice' as txType,
          si.id as docId,
          si.invoiceNumber as ref,
          si.invoiceDate as txDate,
          si.totalAmount as debit,
          0 as credit,
          si.status,
          si.notes,
          si.invoice_category as category,
          si.remainingAmount
        FROM sales_invoices si
        WHERE si.customerId = ${input.customerId} AND si.type = 'sale' AND si.status != 'cancelled'
          ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
          ${input.toDate ? sql`AND si.invoiceDate <= ${input.toDate}` : sql``}
        UNION ALL
        SELECT
          'payment' as txType,
          p.id as docId,
          p.paymentNumber as ref,
          p.paymentDate as txDate,
          0 as debit,
          p.amount as credit,
          p.status,
          p.notes,
          p.paymentMethod as category,
          0 as remainingAmount
        FROM payments p
        WHERE p.partyType = 'customer' AND p.partyId = ${input.customerId} AND p.status != 'cancelled'
          ${input.fromDate ? sql`AND p.paymentDate >= ${input.fromDate}` : sql``}
          ${input.toDate ? sql`AND p.paymentDate <= ${input.toDate}` : sql``}
        ORDER BY txDate ASC, docId ASC
      `);

      const rows = (result as unknown as any[]).map(r => ({
        ...r,
        debit: Number(r.debit),
        credit: Number(r.credit),
        remainingAmount: Number(r.remainingAmount),
      }));

      // Compute running balance
      let runningBalance = openingBalance;
      const rowsWithBalance = rows.map(r => {
        runningBalance += r.debit - r.credit;
        return { ...r, runningBalance };
      });

      return {
        openingBalance,
        rows: rowsWithBalance,
        closingBalance: runningBalance,
        totalDebit: rows.reduce((s, r) => s + r.debit, 0),
        totalCredit: rows.reduce((s, r) => s + r.credit, 0),
      };
    }),

  // ── Aging Report ─────────────────────────────────────────────────────────────
  getAgingReport: protectedProcedure
    .input(z.object({
      asOfDate: z.date().optional(),
      basedOn: z.enum(["dueDate", "invoiceDate"]).default("dueDate"),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const asOf = input.asOfDate || new Date();

      const dateField = input.basedOn === "dueDate"
        ? sql`COALESCE(DATE_ADD(si.invoiceDate, INTERVAL COALESCE(c.creditDays, 30) DAY), si.invoiceDate)`
        : sql`si.invoiceDate`;

      const result = await db.execute(sql`
        SELECT
          c.id as customerId,
          c.code,
          c.nameAr,
          c.phone,
          c.creditLimit,
          COALESCE(SUM(CASE WHEN DATEDIFF(${asOf}, ${dateField}) <= 30 THEN si.remainingAmount ELSE 0 END), 0) as age0_30,
          COALESCE(SUM(CASE WHEN DATEDIFF(${asOf}, ${dateField}) BETWEEN 31 AND 60 THEN si.remainingAmount ELSE 0 END), 0) as age31_60,
          COALESCE(SUM(CASE WHEN DATEDIFF(${asOf}, ${dateField}) BETWEEN 61 AND 90 THEN si.remainingAmount ELSE 0 END), 0) as age61_90,
          COALESCE(SUM(CASE WHEN DATEDIFF(${asOf}, ${dateField}) > 90 THEN si.remainingAmount ELSE 0 END), 0) as ageOver90,
          COALESCE(SUM(si.remainingAmount), 0) as total
        FROM customers c
        JOIN sales_invoices si ON c.id = si.customerId
        WHERE si.status IN ('posted', 'partial') AND si.type = 'sale'
        GROUP BY c.id, c.code, c.nameAr, c.phone, c.creditLimit
        HAVING total > 0
        ORDER BY total DESC
      `);

      const rows = (result as unknown as any[]).map(r => ({
        customerId: Number(r.customerId),
        code: String(r.code),
        nameAr: String(r.nameAr),
        phone: r.phone ? String(r.phone) : null,
        creditLimit: Number(r.creditLimit || 0),
        age0_30: Number(r.age0_30),
        age31_60: Number(r.age31_60),
        age61_90: Number(r.age61_90),
        ageOver90: Number(r.ageOver90),
        total: Number(r.total),
      }));

      return {
        rows,
        totals: {
          age0_30: rows.reduce((s, r) => s + r.age0_30, 0),
          age31_60: rows.reduce((s, r) => s + r.age31_60, 0),
          age61_90: rows.reduce((s, r) => s + r.age61_90, 0),
          ageOver90: rows.reduce((s, r) => s + r.ageOver90, 0),
          total: rows.reduce((s, r) => s + r.total, 0),
        },
      };
    }),

  // ── Get Next Code ────────────────────────────────────────────────────────────
  getNextCode: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [result] = await db.execute(sql`SELECT MAX(CAST(SUBSTRING(code, 3) AS UNSIGNED)) as maxNum FROM customers WHERE code LIKE 'C-%'`);
    const rows = (result as unknown as any[]);
    const maxNum = Number(rows[0]?.maxNum || 0);
    return `C-${String(maxNum + 1).padStart(3, "0")}`;
  }),
});
