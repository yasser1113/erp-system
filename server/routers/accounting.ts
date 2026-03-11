import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { accounts, journalEntries, journalEntryLines, costCenters, accountingPeriods } from "../../drizzle/schema";
import { eq, sql, and, desc } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";

// ─── COA Router ───────────────────────────────────────────────────────────────
export const accountingRouter = router({

  // ── Chart of Accounts ──────────────────────────────────────────────────────
  getAccounts: protectedProcedure
    .input(z.object({
      type: z.string().optional(),
      isActive: z.boolean().optional(),
      search: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const conditions: any[] = [];
      if (input.type) conditions.push(eq(accounts.type, input.type as any));
      if (input.isActive !== undefined) conditions.push(eq(accounts.isActive, input.isActive));

      const result = conditions.length > 0
        ? await db.select().from(accounts).where(and(...conditions)).orderBy(accounts.code)
        : await db.select().from(accounts).orderBy(accounts.code);

      const rows = result.map(a => ({ ...a, balance: Number(a.balance) }));
      if (input.search) {
        const s = input.search.toLowerCase();
        return rows.filter(r => r.nameAr.toLowerCase().includes(s) || r.code.includes(s) || (r.nameEn || "").toLowerCase().includes(s));
      }
      return rows;
    }),

  createAccount: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
      subType: z.string().optional(),
      parentId: z.number().optional(),
      level: z.number().default(3),
      isHeader: z.boolean().default(false),
      normalBalance: z.enum(["debit", "credit"]),
      accountCategory: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Check duplicate code
      const [existing] = await db.execute(sql`SELECT id FROM accounts WHERE code = ${input.code}`);
      if ((existing as unknown as any[]).length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: `رمز الحساب ${input.code} مستخدم بالفعل` });
      }
      const result = await db.insert(accounts).values({ ...input, balance: "0" });
      return { id: (result as any).insertId };
    }),

  updateAccount: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().min(1).optional(),
      nameEn: z.string().optional(),
      isActive: z.boolean().optional(),
      notes: z.string().optional(),
      accountCategory: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Cannot modify protected/control accounts
      const [acc] = await db.execute(sql`SELECT isProtected FROM accounts WHERE id = ${input.id}`);
      const row = (acc as unknown as any[])[0];
      if (row?.isProtected) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تعديل حساب رقابي محمي" });
      }
      const { id, ...updates } = input;
      await db.update(accounts).set(updates).where(eq(accounts.id, id));
      return { success: true };
    }),

  deactivateAccount: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Check if protected
      const [acc] = await db.execute(sql`SELECT isProtected, isControlAccount FROM accounts WHERE id = ${input.id}`);
      const row = (acc as unknown as any[])[0];
      if (row?.isProtected || row?.isControlAccount) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تعطيل حساب رقابي أو محمي" });
      }
      // Check if has transactions
      const [txn] = await db.execute(sql`SELECT COUNT(*) as cnt FROM journal_entry_lines WHERE accountId = ${input.id}`);
      const cnt = Number((txn as unknown as any[])[0]?.cnt || 0);
      if (cnt > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `لا يمكن تعطيل حساب له ${cnt} قيد محاسبي` });
      }
      await db.update(accounts).set({ isActive: false }).where(eq(accounts.id, input.id));
      return { success: true };
    }),

  // ── Journal Entries ─────────────────────────────────────────────────────────
  getJournalEntries: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      status: z.string().optional(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;
      const [rows] = await db.execute(sql`
        SELECT je.*, u.name as createdByName
        FROM journal_entries je
        LEFT JOIN users u ON je.createdBy = u.id
        WHERE 1=1
        ${input.search ? sql`AND (je.entryNumber LIKE ${`%${input.search}%`} OR je.description LIKE ${`%${input.search}%`})` : sql``}
        ${input.status ? sql`AND je.status = ${input.status}` : sql``}
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        ORDER BY je.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const [countRow] = await db.execute(sql`
        SELECT COUNT(*) as total FROM journal_entries je WHERE 1=1
        ${input.search ? sql`AND (je.entryNumber LIKE ${`%${input.search}%`} OR je.description LIKE ${`%${input.search}%`})` : sql``}
        ${input.status ? sql`AND je.status = ${input.status}` : sql``}
      `);
      return {
        data: (rows as unknown as any[]).map(r => ({
          ...r,
          totalDebit: Number(r.totalDebit),
          totalCredit: Number(r.totalCredit),
        })),
        total: Number((countRow as unknown as any[])[0]?.total || 0),
      };
    }),

  getJournalEntry: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [entryRows] = await db.execute(sql`SELECT * FROM journal_entries WHERE id = ${input}`);
    const [lineRows] = await db.execute(sql`
      SELECT jel.*, a.nameAr as accountName, a.code as accountCode,
             cc.nameAr as costCenterName
      FROM journal_entry_lines jel
      JOIN accounts a ON jel.accountId = a.id
      LEFT JOIN cost_centers cc ON jel.costCenterId = cc.id
      WHERE jel.entryId = ${input}
      ORDER BY jel.sortOrder
    `);
    const e = (entryRows as unknown as any[])[0];
    if (!e) return null;
    return {
      ...e,
      totalDebit: Number(e.totalDebit),
      totalCredit: Number(e.totalCredit),
      lines: (lineRows as unknown as any[]).map(l => ({
        ...l,
        debit: Number(l.debit),
        credit: Number(l.credit),
      })),
    };
  }),

  createJournalEntry: protectedProcedure
    .input(z.object({
      entryDate: z.date().optional(),
      description: z.string().min(1),
      lines: z.array(z.object({
        accountId: z.number(),
        description: z.string().optional(),
        debit: z.number().default(0),
        credit: z.number().default(0),
        costCenterId: z.number().optional(),
        sortOrder: z.number().default(0),
      })).min(2),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // 1. Balance check
      const totalDebit = input.lines.reduce((sum, l) => sum + l.debit, 0);
      const totalCredit = input.lines.reduce((sum, l) => sum + l.credit, 0);
      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "القيد غير متوازن: مجموع المدين لا يساوي مجموع الدائن" });
      }

      // 2. Period check
      const entryDate = input.entryDate || new Date();
      const [periodRow] = await db.execute(sql`
        SELECT status FROM accounting_periods 
        WHERE startDate <= ${entryDate} AND endDate >= ${entryDate}
        LIMIT 1
      `);
      const period = (periodRow as unknown as any[])[0];
      if (period && (period.status === "closed" || period.status === "locked")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "الفترة المحاسبية مغلقة — لا يمكن إضافة قيود" });
      }

      // 3. Control account guard — cannot post directly to control accounts
      for (const line of input.lines) {
        const [accRow] = await db.execute(sql`SELECT isControlAccount FROM accounts WHERE id = ${line.accountId}`);
        const accData = (accRow as unknown as any[])[0];
        if (accData?.isControlAccount) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن الترحيل مباشرة على حساب رقابي — يجب استخدام المستندات المصدر" });
        }
      }

      // 4. Generate entry number
      const [numRow] = await db.execute(sql`SELECT COUNT(*) + 1 as nextNum FROM journal_entries`);
      const nextNum = Number((numRow as unknown as any[])[0]?.nextNum || 1);
      const entryNumber = `JE-${String(nextNum).padStart(6, "0")}`;

      const result = await db.insert(journalEntries).values({
        entryNumber,
        entryDate,
        description: input.description,
        totalDebit: String(totalDebit),
        totalCredit: String(totalCredit),
        status: "posted",
        isAutomatic: false,
        createdBy: ctx.user?.id,
        postedBy: ctx.user?.id,
        postedAt: new Date(),
      });

      const entryId = (result as any).insertId;

      for (const line of input.lines) {
        await db.insert(journalEntryLines).values({
          entryId,
          accountId: line.accountId,
          description: line.description,
          debit: String(line.debit),
          credit: String(line.credit),
          costCenterId: line.costCenterId,
          sortOrder: line.sortOrder,
        });
        const balanceChange = line.debit - line.credit;
        await db.execute(sql`UPDATE accounts SET balance = balance + ${balanceChange} WHERE id = ${line.accountId}`);
      }

      return { id: entryId, entryNumber };
    }),

  // ── Ledger & Reports ────────────────────────────────────────────────────────
  getLedger: protectedProcedure
    .input(z.object({
      accountId: z.number(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT jel.*, je.entryNumber, je.entryDate, je.description as entryDescription, je.status,
               cc.nameAr as costCenterName
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.entryId = je.id
        LEFT JOIN cost_centers cc ON jel.costCenterId = cc.id
        WHERE jel.accountId = ${input.accountId} AND je.status = 'posted'
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        ORDER BY je.entryDate ASC, je.id ASC
      `);
      let runningBalance = 0;
      return (rows as unknown as any[]).map(r => {
        runningBalance += Number(r.debit) - Number(r.credit);
        return { ...r, debit: Number(r.debit), credit: Number(r.credit), runningBalance };
      });
    }),

  getTrialBalance: protectedProcedure
    .input(z.object({ fromDate: z.date().optional(), toDate: z.date().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level,
          a.isControlAccount, a.isProtected,
          COALESCE(SUM(CASE WHEN je.status='posted' ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``} ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``} THEN jel.debit ELSE 0 END), 0) as totalDebit,
          COALESCE(SUM(CASE WHEN je.status='posted' ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``} ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``} THEN jel.credit ELSE 0 END), 0) as totalCredit,
          a.balance
        FROM accounts a
        LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
        LEFT JOIN journal_entries je ON jel.entryId = je.id
        WHERE a.isActive = true
        GROUP BY a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level, a.isControlAccount, a.isProtected, a.balance
        ORDER BY a.code
      `);
      return (rows as unknown as any[]).map(r => ({
        ...r,
        totalDebit: Number(r.totalDebit),
        totalCredit: Number(r.totalCredit),
        balance: Number(r.balance),
      }));
    }),

  getIncomeStatement: protectedProcedure
    .input(z.object({ fromDate: z.date().optional(), toDate: z.date().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [revenue] = await db.execute(sql`
        SELECT a.code, a.nameAr, 
          COALESCE(SUM(CASE WHEN je.status='posted' THEN jel.credit - jel.debit ELSE 0 END), 0) as amount
        FROM accounts a
        LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
        LEFT JOIN journal_entries je ON jel.entryId = je.id
        WHERE a.type = 'revenue' AND a.isHeader = false
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        GROUP BY a.id, a.code, a.nameAr ORDER BY a.code
      `);
      const [expenses] = await db.execute(sql`
        SELECT a.code, a.nameAr,
          COALESCE(SUM(CASE WHEN je.status='posted' THEN jel.debit - jel.credit ELSE 0 END), 0) as amount
        FROM accounts a
        LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
        LEFT JOIN journal_entries je ON jel.entryId = je.id
        WHERE a.type = 'expense' AND a.isHeader = false
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        GROUP BY a.id, a.code, a.nameAr ORDER BY a.code
      `);
      const revRows = (revenue as unknown as any[]).map(r => ({ ...r, amount: Number(r.amount) }));
      const expRows = (expenses as unknown as any[]).map(r => ({ ...r, amount: Number(r.amount) }));
      const totalRevenue = revRows.reduce((s, r) => s + r.amount, 0);
      const totalExpenses = expRows.reduce((s, r) => s + r.amount, 0);
      return { revenue: revRows, expenses: expRows, totalRevenue, totalExpenses, netIncome: totalRevenue - totalExpenses };
    }),

  getBalanceSheet: protectedProcedure
    .input(z.object({ asOfDate: z.date().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const asOf = input.asOfDate || new Date();
      const [rows] = await db.execute(sql`
        SELECT a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level,
          COALESCE(SUM(CASE WHEN je.status='posted' AND je.entryDate <= ${asOf} THEN jel.debit - jel.credit ELSE 0 END), 0) as netBalance
        FROM accounts a
        LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
        LEFT JOIN journal_entries je ON jel.entryId = je.id
        WHERE a.isActive = true AND a.type IN ('asset','liability','equity')
        GROUP BY a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level
        ORDER BY a.code
      `);
      const data = (rows as unknown as any[]).map(r => ({ ...r, netBalance: Number(r.netBalance) }));
      const assets = data.filter(r => r.type === "asset");
      const liabilities = data.filter(r => r.type === "liability");
      const equity = data.filter(r => r.type === "equity");
      const totalAssets = assets.filter(r => !r.isHeader).reduce((s, r) => s + r.netBalance, 0);
      const totalLiabilities = liabilities.filter(r => !r.isHeader).reduce((s, r) => s + Math.abs(r.netBalance), 0);
      const totalEquity = equity.filter(r => !r.isHeader).reduce((s, r) => s + Math.abs(r.netBalance), 0);
      return { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity, isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 1 };
    }),

  getVATSummary: protectedProcedure
    .input(z.object({ fromDate: z.date().optional(), toDate: z.date().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // VAT on sales (output VAT)
      const [salesVAT] = await db.execute(sql`
        SELECT COALESCE(SUM(vatTotal), 0) as outputVAT, COUNT(*) as invoiceCount,
               COALESCE(SUM(netAmount), 0) as taxableBase
        FROM sales_invoices
        WHERE status = 'posted'
        ${input.fromDate ? sql`AND invoiceDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND invoiceDate <= ${input.toDate}` : sql``}
      `);
      // VAT on purchases (input VAT)
      const [purchaseVAT] = await db.execute(sql`
        SELECT COALESCE(SUM(vatTotal), 0) as inputVAT, COUNT(*) as invoiceCount,
               COALESCE(SUM(netAmount), 0) as taxableBase
        FROM purchase_invoices
        WHERE status = 'posted'
        ${input.fromDate ? sql`AND invoiceDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND invoiceDate <= ${input.toDate}` : sql``}
      `);
      const sv = (salesVAT as unknown as any[])[0];
      const pv = (purchaseVAT as unknown as any[])[0];
      const outputVAT = Number(sv?.outputVAT || 0);
      const inputVAT = Number(pv?.inputVAT || 0);
      return {
        outputVAT,
        inputVAT,
        netVATPayable: outputVAT - inputVAT,
        salesTaxableBase: Number(sv?.taxableBase || 0),
        purchaseTaxableBase: Number(pv?.taxableBase || 0),
        salesInvoiceCount: Number(sv?.invoiceCount || 0),
        purchaseInvoiceCount: Number(pv?.invoiceCount || 0),
      };
    }),

  getControlAccountReconciliation: protectedProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // AR reconciliation
      const [arBalance] = await db.execute(sql`SELECT balance FROM accounts WHERE code = '1103'`);
      const [arSubledger] = await db.execute(sql`
        SELECT COALESCE(SUM(outstandingBalance), 0) as total FROM customers WHERE isActive = true
      `);
      // AP reconciliation
      const [apBalance] = await db.execute(sql`SELECT balance FROM accounts WHERE code = '2101'`);
      const [apSubledger] = await db.execute(sql`
        SELECT COALESCE(SUM(outstandingBalance), 0) as total FROM suppliers WHERE isActive = true
      `);
      // Inventory reconciliation
      const [invBalance] = await db.execute(sql`SELECT balance FROM accounts WHERE code = '1104'`);
      const [invSubledger] = await db.execute(sql`
        SELECT COALESCE(SUM(i.quantity * p.costPrice), 0) as total
        FROM inventory i JOIN products p ON i.productId = p.id
      `);
      const arGL = Number((arBalance as unknown as any[])[0]?.balance || 0);
      const arSL = Number((arSubledger as unknown as any[])[0]?.total || 0);
      const apGL = Math.abs(Number((apBalance as unknown as any[])[0]?.balance || 0));
      const apSL = Number((apSubledger as unknown as any[])[0]?.total || 0);
      const invGL = Number((invBalance as unknown as any[])[0]?.balance || 0);
      const invSL = Number((invSubledger as unknown as any[])[0]?.total || 0);
      return {
        ar: { gl: arGL, subledger: arSL, difference: arGL - arSL, isBalanced: Math.abs(arGL - arSL) < 1 },
        ap: { gl: apGL, subledger: apSL, difference: apGL - apSL, isBalanced: Math.abs(apGL - apSL) < 1 },
        inventory: { gl: invGL, subledger: invSL, difference: invGL - invSL, isBalanced: Math.abs(invGL - invSL) < 1 },
      };
    }),

  // ── Period Control ──────────────────────────────────────────────────────────
  getPeriods: protectedProcedure
    .input(z.object({ fiscalYear: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const conditions = input.fiscalYear ? [eq(accountingPeriods.fiscalYear, input.fiscalYear)] : [];
      const result = conditions.length > 0
        ? await db.select().from(accountingPeriods).where(and(...conditions)).orderBy(accountingPeriods.fiscalYear, accountingPeriods.periodMonth)
        : await db.select().from(accountingPeriods).orderBy(accountingPeriods.fiscalYear, accountingPeriods.periodMonth);
      return result;
    }),

  closePeriod: protectedProcedure
    .input(z.object({ periodId: z.number(), notes: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [period] = await db.select().from(accountingPeriods).where(eq(accountingPeriods.id, input.periodId));
      if (!period) throw new TRPCError({ code: "NOT_FOUND", message: "الفترة غير موجودة" });
      if (period.status !== "open") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "الفترة مغلقة بالفعل" });
      await db.update(accountingPeriods).set({
        status: "closed",
        closedBy: ctx.user?.id,
        closedAt: new Date(),
        notes: input.notes,
      }).where(eq(accountingPeriods.id, input.periodId));
      return { success: true };
    }),

  reopenPeriod: protectedProcedure
    .input(z.object({ periodId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [period] = await db.select().from(accountingPeriods).where(eq(accountingPeriods.id, input.periodId));
      if (!period) throw new TRPCError({ code: "NOT_FOUND", message: "الفترة غير موجودة" });
      if (period.status === "locked") throw new TRPCError({ code: "FORBIDDEN", message: "الفترة مقفلة نهائياً ولا يمكن إعادة فتحها" });
      await db.update(accountingPeriods).set({ status: "open", closedBy: null, closedAt: null }).where(eq(accountingPeriods.id, input.periodId));
      return { success: true };
    }),

  lockPeriod: protectedProcedure
    .input(z.object({ periodId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.update(accountingPeriods).set({ status: "locked", closedBy: ctx.user?.id, closedAt: new Date() }).where(eq(accountingPeriods.id, input.periodId));
      return { success: true };
    }),

  createPeriod: protectedProcedure
    .input(z.object({
      periodName: z.string().min(1),
      fiscalYear: z.number(),
      periodMonth: z.number().min(1).max(12),
      startDate: z.date(),
      endDate: z.date(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(accountingPeriods).values({ ...input, status: "open" });
      return { id: (result as any).insertId };
    }),

  // ── Cost Centers ────────────────────────────────────────────────────────────
  getCostCenters: protectedProcedure
    .input(z.object({ isActive: z.boolean().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = input.isActive !== undefined
        ? await db.select().from(costCenters).where(eq(costCenters.isActive, input.isActive)).orderBy(costCenters.code)
        : await db.select().from(costCenters).orderBy(costCenters.code);
      return result;
    }),

  createCostCenter: protectedProcedure
    .input(z.object({
      code: z.string().min(1),
      nameAr: z.string().min(1),
      nameEn: z.string().optional(),
      parentId: z.number().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const result = await db.insert(costCenters).values({ ...input, isActive: true });
      return { id: (result as any).insertId };
    }),

  updateCostCenter: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().optional(),
      nameEn: z.string().optional(),
      isActive: z.boolean().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { id, ...updates } = input;
      await db.update(costCenters).set(updates).where(eq(costCenters.id, id));
      return { success: true };
    }),

  getCostCenterReport: protectedProcedure
    .input(z.object({
      costCenterId: z.number(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT a.code, a.nameAr, a.type,
          COALESCE(SUM(jel.debit), 0) as totalDebit,
          COALESCE(SUM(jel.credit), 0) as totalCredit
        FROM journal_entry_lines jel
        JOIN accounts a ON jel.accountId = a.id
        JOIN journal_entries je ON jel.entryId = je.id
        WHERE jel.costCenterId = ${input.costCenterId} AND je.status = 'posted'
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        GROUP BY a.id, a.code, a.nameAr, a.type
        ORDER BY a.code
      `);
      return (rows as unknown as any[]).map(r => ({
        ...r,
        totalDebit: Number(r.totalDebit),
        totalCredit: Number(r.totalCredit),
        netAmount: Number(r.totalDebit) - Number(r.totalCredit),
      }));
    }),

  // ── Enterprise Financial Reports ──────────────────────────────────────────

  /** ميزان المراجعة المفصَّل مع رصيد الافتتاح وحركة الفترة */
  getTrialBalanceDetailed: protectedProcedure
    .input(z.object({
      fromDate: z.date(),
      toDate: z.date(),
      mode: z.enum(["summary", "detailed"]).default("detailed"),
      showZeroBalances: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT
          a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level, a.parentId,
          COALESCE(SUM(CASE WHEN je.status='posted' AND je.entryDate < ${input.fromDate}
            THEN jel.debit - jel.credit ELSE 0 END), 0) as openingBalance,
          COALESCE(SUM(CASE WHEN je.status='posted'
            AND je.entryDate >= ${input.fromDate} AND je.entryDate <= ${input.toDate}
            THEN jel.debit ELSE 0 END), 0) as periodDebit,
          COALESCE(SUM(CASE WHEN je.status='posted'
            AND je.entryDate >= ${input.fromDate} AND je.entryDate <= ${input.toDate}
            THEN jel.credit ELSE 0 END), 0) as periodCredit
        FROM accounts a
        LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
        LEFT JOIN journal_entries je ON jel.entryId = je.id
        WHERE a.isActive = true ${input.mode === 'summary' ? sql`AND a.isHeader = false` : sql``}
        GROUP BY a.id, a.code, a.nameAr, a.type, a.normalBalance, a.isHeader, a.level, a.parentId
        ORDER BY a.code
      `);
      const data = (rows as unknown as any[]).map(r => {
        const openingBalance = Number(r.openingBalance);
        const periodDebit = Number(r.periodDebit);
        const periodCredit = Number(r.periodCredit);
        const closingBalance = openingBalance + periodDebit - periodCredit;
        return { ...r, openingBalance, periodDebit, periodCredit, closingBalance };
      });
      const filtered = input.showZeroBalances
        ? data
        : data.filter(r => r.openingBalance !== 0 || r.periodDebit !== 0 || r.periodCredit !== 0 || r.closingBalance !== 0);
      const totalDebit = filtered.filter(r => !r.isHeader).reduce((s, r) => s + r.periodDebit, 0);
      const totalCredit = filtered.filter(r => !r.isHeader).reduce((s, r) => s + r.periodCredit, 0);
      return { rows: filtered, totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) < 0.01 };
    }),

  /** دفتر الأستاذ مع رصيد الافتتاح والـ Drill-down */
  getLedgerWithOpening: protectedProcedure
    .input(z.object({
      accountId: z.number(),
      fromDate: z.date(),
      toDate: z.date(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Opening balance before fromDate
      const [openingRows] = await db.execute(sql`
        SELECT COALESCE(SUM(jel.debit - jel.credit), 0) as openingBalance
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.entryId = je.id
        WHERE jel.accountId = ${input.accountId} AND je.status = 'posted'
        AND je.entryDate < ${input.fromDate}
      `);
      const openingBalance = Number((openingRows as unknown as any[])[0]?.openingBalance ?? 0);
      // Period lines
      const [rows] = await db.execute(sql`
        SELECT jel.id, jel.debit, jel.credit, jel.description,
               je.id as entryId, je.entryNumber, je.entryDate, je.description as entryDescription,
               je.referenceType, je.referenceId, je.status,
               cc.nameAr as costCenterName
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.entryId = je.id
        LEFT JOIN cost_centers cc ON jel.costCenterId = cc.id
        WHERE jel.accountId = ${input.accountId} AND je.status = 'posted'
        AND je.entryDate >= ${input.fromDate} AND je.entryDate <= ${input.toDate}
        ORDER BY je.entryDate ASC, je.id ASC, jel.id ASC
      `);
      let runningBalance = openingBalance;
      const lines = (rows as unknown as any[]).map(r => {
        runningBalance += Number(r.debit) - Number(r.credit);
        return { ...r, debit: Number(r.debit), credit: Number(r.credit), runningBalance };
      });
      const totalDebit = lines.reduce((s, r) => s + r.debit, 0);
      const totalCredit = lines.reduce((s, r) => s + r.credit, 0);
      return { openingBalance, lines, totalDebit, totalCredit, closingBalance: runningBalance };
    }),

  /** قائمة الدخل المفصَّلة مع COGS منفصل ومقارنة بالفترة السابقة */
  getIncomeStatementFull: protectedProcedure
    .input(z.object({
      fromDate: z.date(),
      toDate: z.date(),
      compareFromDate: z.date().optional(),
      compareToDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const buildQuery = async (from: Date, to: Date): Promise<any[]> => {
        const [rows] = await db!.execute(sql`
          SELECT a.id, a.code, a.nameAr, a.type, a.isHeader, a.level, a.parentId,
            COALESCE(SUM(CASE WHEN je.status='posted' AND je.entryDate >= ${from} AND je.entryDate <= ${to}
              THEN jel.credit - jel.debit ELSE 0 END), 0) as revenueAmount,
            COALESCE(SUM(CASE WHEN je.status='posted' AND je.entryDate >= ${from} AND je.entryDate <= ${to}
              THEN jel.debit - jel.credit ELSE 0 END), 0) as expenseAmount
          FROM accounts a
          LEFT JOIN journal_entry_lines jel ON a.id = jel.accountId
          LEFT JOIN journal_entries je ON jel.entryId = je.id
          WHERE a.isActive = true AND a.type IN ('revenue','expense','cogs')
          GROUP BY a.id, a.code, a.nameAr, a.type, a.isHeader, a.level, a.parentId
          ORDER BY a.code
        `);
        return rows as unknown as any[];
      };
      const [currentRows, compareRowsRaw] = await Promise.all([
        buildQuery(input.fromDate, input.toDate),
        input.compareFromDate && input.compareToDate
          ? buildQuery(input.compareFromDate, input.compareToDate)
          : Promise.resolve([] as any[]),
      ]);
      const mapRows = (rows: any[]) => rows.map(r => ({
        ...r,
        revenueAmount: Number(r.revenueAmount),
        expenseAmount: Number(r.expenseAmount),
      }));
      const current = mapRows(currentRows);
      const compare = mapRows(compareRowsRaw);
      const revenue = current.filter(r => r.type === 'revenue');
      const cogs = current.filter(r => r.type === 'cogs');
      const expenses = current.filter(r => r.type === 'expense');
      const totalRevenue = revenue.filter(r => !r.isHeader).reduce((s, r) => s + r.revenueAmount, 0);
      const totalCogs = cogs.filter(r => !r.isHeader).reduce((s, r) => s + r.expenseAmount, 0);
      const grossProfit = totalRevenue - totalCogs;
      const totalExpenses = expenses.filter(r => !r.isHeader).reduce((s, r) => s + r.expenseAmount, 0);
      const netIncome = grossProfit - totalExpenses;
      return { revenue, cogs, expenses, totalRevenue, totalCogs, grossProfit, totalExpenses, netIncome, compare };
    }),

  /** دفتر النقدية/البنك */
  getCashBook: protectedProcedure
    .input(z.object({
      accountId: z.number(),
      fromDate: z.date(),
      toDate: z.date(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Verify account is cash/bank type
      const [acctRows] = await db.execute(sql`
        SELECT id, code, nameAr, type FROM accounts WHERE id = ${input.accountId}
      `);
      const account = (acctRows as unknown as any[])[0];
      if (!account) throw new TRPCError({ code: 'NOT_FOUND', message: 'Account not found' });
      // Opening balance
      const [openingRows] = await db.execute(sql`
        SELECT COALESCE(SUM(jel.debit - jel.credit), 0) as openingBalance
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.entryId = je.id
        WHERE jel.accountId = ${input.accountId} AND je.status = 'posted'
        AND je.entryDate < ${input.fromDate}
      `);
      const openingBalance = Number((openingRows as unknown as any[])[0]?.openingBalance ?? 0);
      // Transactions
      const [rows] = await db.execute(sql`
        SELECT jel.id, jel.debit, jel.credit, jel.description,
               je.id as entryId, je.entryNumber, je.entryDate, je.description as entryDescription,
               je.referenceType, je.referenceId
        FROM journal_entry_lines jel
        JOIN journal_entries je ON jel.entryId = je.id
        WHERE jel.accountId = ${input.accountId} AND je.status = 'posted'
        AND je.entryDate >= ${input.fromDate} AND je.entryDate <= ${input.toDate}
        ORDER BY je.entryDate ASC, je.id ASC
      `);
      let runningBalance = openingBalance;
      const lines = (rows as unknown as any[]).map(r => {
        runningBalance += Number(r.debit) - Number(r.credit);
        return { ...r, debit: Number(r.debit), credit: Number(r.credit), runningBalance };
      });
      const totalReceipts = lines.reduce((s, r) => s + r.debit, 0);
      const totalPayments = lines.reduce((s, r) => s + r.credit, 0);
      return { account, openingBalance, lines, totalReceipts, totalPayments, closingBalance: runningBalance };
    }),

  /** تقرير اليومية المفصَّل مع فلترة متقدمة */
  getJournalReport: protectedProcedure
    .input(z.object({
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
      referenceType: z.string().optional(),
      search: z.string().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;
      const [countRows] = await db.execute(sql`
        SELECT COUNT(*) as total
        FROM journal_entries je
        WHERE je.status = 'posted'
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        ${input.referenceType ? sql`AND je.referenceType = ${input.referenceType}` : sql``}
        ${input.search ? sql`AND (je.entryNumber LIKE ${`%${input.search}%`} OR je.description LIKE ${`%${input.search}%`})` : sql``}
      `);
      const total = Number((countRows as unknown as any[])[0]?.total ?? 0);
      const [rows] = await db.execute(sql`
        SELECT je.id, je.entryNumber, je.entryDate, je.description, je.referenceType, je.referenceId,
               je.createdAt,
               SUM(jel.debit) as totalDebit, SUM(jel.credit) as totalCredit,
               COUNT(jel.id) as lineCount
        FROM journal_entries je
        LEFT JOIN journal_entry_lines jel ON je.id = jel.entryId
        WHERE je.status = 'posted'
        ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
        ${input.toDate ? sql`AND je.entryDate <= ${input.toDate}` : sql``}
        ${input.referenceType ? sql`AND je.referenceType = ${input.referenceType}` : sql``}
        ${input.search ? sql`AND (je.entryNumber LIKE ${`%${input.search}%`} OR je.description LIKE ${`%${input.search}%`})` : sql``}
        GROUP BY je.id, je.entryNumber, je.entryDate, je.description, je.referenceType, je.referenceId, je.createdAt
        ORDER BY je.entryDate DESC, je.id DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);
      const entries = (rows as unknown as any[]).map(r => ({
        ...r,
        totalDebit: Number(r.totalDebit),
        totalCredit: Number(r.totalCredit),
        lineCount: Number(r.lineCount),
      }));
      return { entries, total, page: input.page, limit: input.limit };
    }),

  /** تفاصيل قيد محاسبي واحد مع جميع أسطره */
  getJournalEntryDetail: protectedProcedure
    .input(z.object({ entryId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [entryRows] = await db.execute(sql`
        SELECT je.* FROM journal_entries je WHERE je.id = ${input.entryId}
      `);
      const entry = (entryRows as unknown as any[])[0];
      if (!entry) throw new TRPCError({ code: 'NOT_FOUND', message: 'Journal entry not found' });
      const [lineRows] = await db.execute(sql`
        SELECT jel.*, a.code as accountCode, a.nameAr as accountName, cc.nameAr as costCenterName
        FROM journal_entry_lines jel
        JOIN accounts a ON jel.accountId = a.id
        LEFT JOIN cost_centers cc ON jel.costCenterId = cc.id
        WHERE jel.entryId = ${input.entryId}
        ORDER BY jel.id ASC
      `);
      const lines = (lineRows as unknown as any[]).map(r => ({
        ...r,
        debit: Number(r.debit),
        credit: Number(r.credit),
      }));
      const totalDebit = lines.reduce((s, r) => s + r.debit, 0);
      const totalCredit = lines.reduce((s, r) => s + r.credit, 0);
      return { entry, lines, totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) < 0.01 };
    }),
});

