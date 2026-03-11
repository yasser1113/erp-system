/**
 * Expenses Module – Advanced
 * ─────────────────────────────────────────────────────────────────────────────
 * Full expense lifecycle:
 *  - Create draft expense with supplier, cost center, VAT
 *  - Post expense → double-entry GL (DR Expense, DR VAT Input, CR AP/Cash/Bank)
 *  - Expense reports (by period, cost center, category)
 *  - Reconciliation with GL
 */

import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import {
  createJournalEntry,
  getNextJournalNumber,
  writeAuditLog,
} from "../accounting-engine";

const ACCT = {
  CASH:         3,
  BANK:         4,
  PAYABLES:    13,
  VAT_PAYABLE: 14,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Get expense account ID by name/code
// ─────────────────────────────────────────────────────────────────────────────

async function getExpenseAccountId(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  accountId: number
): Promise<number> {
  const [row] = await db.execute(sql`
    SELECT id FROM accounts WHERE id = ${accountId} AND type = 'expense' LIMIT 1
  `);
  if (!row) throw new Error(`Expense account ${accountId} not found`);
  return accountId;
}

// ─────────────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────────────

export const expensesAdvancedRouter = router({

  // ── List expenses ──────────────────────────────────────────────────────────
  list: protectedProcedure
    .input(z.object({
      status: z.enum(["draft", "posted", "all"]).default("all"),
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
      costCenterId: z.number().optional(),
      supplierId: z.number().optional(),
      accountId: z.number().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const conditions: string[] = ["1=1"];
      if (input.status !== "all") conditions.push(`e.status = '${input.status}'`);
      if (input.fromDate) conditions.push(`e.expenseDate >= '${input.fromDate}'`);
      if (input.toDate) conditions.push(`e.expenseDate <= '${input.toDate} 23:59:59'`);
      if (input.costCenterId) conditions.push(`e.costCenterId = ${input.costCenterId}`);
      if (input.supplierId) conditions.push(`e.supplierId = ${input.supplierId}`);
      if (input.accountId) conditions.push(`e.accountId = ${input.accountId}`);

      const where = conditions.join(" AND ");
      const offset = (input.page - 1) * input.pageSize;

      const rows = await db.execute(sql.raw(`
        SELECT
          e.*,
          a.name as accountName, a.code as accountCode,
          s.name as supplierName,
          cc.name as costCenterName
        FROM expenses e
        LEFT JOIN accounts a ON a.id = e.accountId
        LEFT JOIN suppliers s ON s.id = e.supplierId
        LEFT JOIN cost_centers cc ON cc.id = e.costCenterId
        WHERE ${where}
        ORDER BY e.expenseDate DESC, e.id DESC
        LIMIT ${input.pageSize} OFFSET ${offset}
      `));

      const [countRow] = await db.execute(sql.raw(`
        SELECT COUNT(*) as total FROM expenses e WHERE ${where}
      `));

      const [sumRow] = await db.execute(sql.raw(`
        SELECT
          COALESCE(SUM(e.amount), 0) as totalAmount,
          COALESCE(SUM(e.taxAmount), 0) as totalTax,
          COALESCE(SUM(e.totalAmount), 0) as grandTotal
        FROM expenses e WHERE ${where}
      `));

      const arr = Array.isArray(rows) ? rows : (rows as any).rows ?? [];
      return {
        expenses: arr,
        total: Number((countRow as any)?.total ?? 0),
        summary: {
          totalAmount: Number((sumRow as any)?.totalAmount ?? 0),
          totalTax: Number((sumRow as any)?.totalTax ?? 0),
          grandTotal: Number((sumRow as any)?.grandTotal ?? 0),
        },
      };
    }),

  // ── Create expense ─────────────────────────────────────────────────────────
  create: protectedProcedure
    .input(z.object({
      accountId: z.number(),
      supplierId: z.number().optional(),
      costCenterId: z.number().optional(),
      amount: z.number().positive(),
      taxRate: z.number().min(0).max(100).default(0),
      description: z.string().min(1),
      referenceNumber: z.string().optional(),
      expenseDate: z.string(),
      paymentMethod: z.enum(["cash", "bank", "card", "credit"]).default("cash"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const taxAmount = input.amount * (input.taxRate / 100);
      const totalAmount = input.amount + taxAmount;

      // Generate expense number
      const year = new Date().getFullYear();
      const [cntRow] = await db.execute(sql.raw(
        `SELECT COUNT(*) + 1 as cnt FROM expenses WHERE expenseNumber LIKE 'EXP-${year}-%'`
      ));
      const cnt = Number((cntRow as any)?.cnt ?? 1);
      const expenseNumber = `EXP-${year}-${String(cnt).padStart(5, "0")}`;

      const result = await db.execute(sql`
        INSERT INTO expenses (
          expenseNumber, accountId, supplierId, costCenterId,
          amount, taxRate, taxAmount, totalAmount,
          description, referenceNumber, expenseDate, paymentMethod,
          status, createdBy, createdAt, updatedAt
        ) VALUES (
          ${expenseNumber}, ${input.accountId},
          ${input.supplierId ?? null}, ${input.costCenterId ?? null},
          ${input.amount.toFixed(4)}, ${input.taxRate},
          ${taxAmount.toFixed(4)}, ${totalAmount.toFixed(4)},
          ${input.description}, ${input.referenceNumber ?? null},
          ${input.expenseDate}, ${input.paymentMethod},
          'draft', ${ctx.user.id}, NOW(), NOW()
        )
      `);

      const expenseId = (result as any).insertId;

      await writeAuditLog({
        userId: ctx.user.id,
        action: "create",
        tableName: "expenses",
        recordId: expenseId,
        newValues: { expenseNumber, amount: input.amount, status: "draft" },
      });

      return { expenseId, expenseNumber };
    }),

  // ── Update expense (draft only) ────────────────────────────────────────────
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      accountId: z.number().optional(),
      supplierId: z.number().optional(),
      costCenterId: z.number().optional(),
      amount: z.number().positive().optional(),
      taxRate: z.number().min(0).max(100).optional(),
      description: z.string().optional(),
      referenceNumber: z.string().optional(),
      expenseDate: z.string().optional(),
      paymentMethod: z.enum(["cash", "bank", "card", "credit"]).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [expRow] = await db.execute(sql`
        SELECT * FROM expenses WHERE id = ${input.id} AND status = 'draft' LIMIT 1
      `);
      if (!expRow) throw new Error("Expense not found or already posted");
      const exp = expRow as any;

      const amount = input.amount ?? Number(exp.amount);
      const taxRate = input.taxRate ?? Number(exp.taxRate);
      const taxAmount = amount * (taxRate / 100);
      const totalAmount = amount + taxAmount;

      await db.execute(sql`
        UPDATE expenses SET
          accountId = ${input.accountId ?? exp.accountId},
          supplierId = ${input.supplierId ?? exp.supplierId},
          costCenterId = ${input.costCenterId ?? exp.costCenterId},
          amount = ${amount.toFixed(4)},
          taxRate = ${taxRate},
          taxAmount = ${taxAmount.toFixed(4)},
          totalAmount = ${totalAmount.toFixed(4)},
          description = ${input.description ?? exp.description},
          referenceNumber = ${input.referenceNumber ?? exp.referenceNumber},
          expenseDate = ${input.expenseDate ?? exp.expenseDate},
          paymentMethod = ${input.paymentMethod ?? exp.paymentMethod},
          updatedAt = NOW()
        WHERE id = ${input.id}
      `);

      return { success: true };
    }),

  // ── Post expense (creates GL entry) ───────────────────────────────────────
  post: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [expRow] = await db.execute(sql`
        SELECT e.*, a.id as acctId FROM expenses e
        LEFT JOIN accounts a ON a.id = e.accountId
        WHERE e.id = ${input.id} AND e.status = 'draft' LIMIT 1
      `);
      if (!expRow) throw new Error("Expense not found or already posted");
      const exp = expRow as any;

      const netAmount = Number(exp.amount);
      const taxAmount = Number(exp.taxAmount);
      const totalAmount = Number(exp.totalAmount);

      // Determine credit account based on payment method
      let creditAccountId: number;
      switch (exp.paymentMethod) {
        case "bank":  creditAccountId = ACCT.BANK; break;
        case "card":  creditAccountId = ACCT.BANK; break;
        case "credit": creditAccountId = ACCT.PAYABLES; break;
        default:      creditAccountId = ACCT.CASH; break;
      }

      // Build journal lines
      const jeLines: Array<{
        accountId: number; debit: number; credit: number;
        description: string; partyType?: "supplier"; partyId?: number;
      }> = [
        { accountId: exp.accountId, debit: netAmount, credit: 0, description: exp.description },
      ];

      if (taxAmount > 0) {
        // VAT on expenses is an input tax (deductible)
        jeLines.push({ accountId: ACCT.VAT_PAYABLE, debit: taxAmount, credit: 0, description: "ضريبة مدخلات على المصروف" });
      }

      jeLines.push({
        accountId: creditAccountId,
        debit: 0,
        credit: totalAmount,
        description: `دفع مصروف: ${exp.expenseNumber}`,
        ...(exp.paymentMethod === "credit" && exp.supplierId
          ? { partyType: "supplier" as const, partyId: exp.supplierId }
          : {}),
      });

      const jeNumber = await getNextJournalNumber("EXP");
      const jeId = await createJournalEntry({
        entryNumber: jeNumber,
        description: `مصروف: ${exp.expenseNumber} - ${exp.description}`,
        referenceType: "expense",
        referenceId: input.id,
        createdBy: ctx.user.id,
        autoPost: true,
        lines: jeLines,
      });

      // Update supplier AP balance if credit
      if (exp.paymentMethod === "credit" && exp.supplierId) {
        await db.execute(sql`
          UPDATE suppliers SET balance = balance + ${totalAmount} WHERE id = ${exp.supplierId}
        `);
      }

      await db.execute(sql`
        UPDATE expenses SET status = 'posted', journalEntryId = ${jeId},
        postedBy = ${ctx.user.id}, postedAt = NOW(), updatedAt = NOW()
        WHERE id = ${input.id}
      `);

      await writeAuditLog({
        userId: ctx.user.id,
        action: "post",
        tableName: "expenses",
        recordId: input.id,
        newValues: { status: "posted", journalEntryId: jeId },
      });

      return { success: true, journalEntryId: jeId };
    }),

  // ── Delete draft expense ───────────────────────────────────────────────────
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [expRow] = await db.execute(sql`
        SELECT status FROM expenses WHERE id = ${input.id} LIMIT 1
      `);
      if (!expRow) throw new Error("Expense not found");
      if ((expRow as any).status === "posted") throw new Error("Cannot delete posted expense");

      await db.execute(sql`DELETE FROM expenses WHERE id = ${input.id}`);
      return { success: true };
    }),

  // ── Expense Report by Period ───────────────────────────────────────────────
  reportByPeriod: protectedProcedure
    .input(z.object({
      fromDate: z.string(),
      toDate: z.string(),
      groupBy: z.enum(["day", "month", "account", "costCenter"]).default("month"),
      costCenterId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const conditions: string[] = [
        `e.status = 'posted'`,
        `e.expenseDate >= '${input.fromDate}'`,
        `e.expenseDate <= '${input.toDate} 23:59:59'`,
      ];
      if (input.costCenterId) conditions.push(`e.costCenterId = ${input.costCenterId}`);
      const where = conditions.join(" AND ");

      let groupExpr = "DATE_FORMAT(e.expenseDate, '%Y-%m')";
      let labelExpr = "DATE_FORMAT(e.expenseDate, '%Y-%m') as label";
      switch (input.groupBy) {
        case "day":
          groupExpr = "DATE(e.expenseDate)";
          labelExpr = "DATE(e.expenseDate) as label";
          break;
        case "month":
          groupExpr = "DATE_FORMAT(e.expenseDate, '%Y-%m')";
          labelExpr = "DATE_FORMAT(e.expenseDate, '%Y-%m') as label";
          break;
        case "account":
          groupExpr = "e.accountId";
          labelExpr = "a.name as label";
          break;
        case "costCenter":
          groupExpr = "e.costCenterId";
          labelExpr = "COALESCE(cc.name, 'غير محدد') as label";
          break;
      }

      const rows = await db.execute(sql.raw(`
        SELECT
          ${labelExpr},
          COUNT(*) as count,
          SUM(e.amount) as totalAmount,
          SUM(e.taxAmount) as totalTax,
          SUM(e.totalAmount) as grandTotal
        FROM expenses e
        LEFT JOIN accounts a ON a.id = e.accountId
        LEFT JOIN cost_centers cc ON cc.id = e.costCenterId
        WHERE ${where}
        GROUP BY ${groupExpr}
        ORDER BY ${groupExpr} ASC
      `));

      const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
      const grandTotal = arr.reduce((s: number, r: any) => s + Number(r.grandTotal), 0);

      return { rows: arr, grandTotal };
    }),

  // ── Expense Summary by Cost Center ────────────────────────────────────────
  reportByCostCenter: protectedProcedure
    .input(z.object({
      fromDate: z.string(),
      toDate: z.string(),
    }))
    .query(async ({ input: inp }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const input = inp;

      const rows = await db.execute(sql.raw(`
        SELECT
          COALESCE(cc.name, 'غير محدد') as costCenterName,
          cc.id as costCenterId,
          COUNT(*) as count,
          SUM(e.amount) as totalAmount,
          SUM(e.taxAmount) as totalTax,
          SUM(e.totalAmount) as grandTotal
        FROM expenses e
        LEFT JOIN cost_centers cc ON cc.id = e.costCenterId
        WHERE e.status = 'posted'
        AND e.expenseDate >= '${inp.fromDate}'
        AND e.expenseDate <= '${inp.toDate} 23:59:59'
        GROUP BY e.costCenterId
        ORDER BY grandTotal DESC
      `));

      const arr: any[] = Array.isArray(rows) ? rows as any[] : ((rows as any).rows ?? []);
      return { rows: arr };
    }),

  // ── Get single expense ─────────────────────────────────────────────────────
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [row] = await db.execute(sql`
        SELECT e.*, a.name as accountName, a.code as accountCode,
               s.name as supplierName, cc.name as costCenterName
        FROM expenses e
        LEFT JOIN accounts a ON a.id = e.accountId
        LEFT JOIN suppliers s ON s.id = e.supplierId
        LEFT JOIN cost_centers cc ON cc.id = e.costCenterId
        WHERE e.id = ${input.id} LIMIT 1
      `);
      if (!row) throw new Error("Expense not found");
      return row;
    }),
});
