/**
 * Aging Report Router — Dynamic Bucket Engine
 * ─────────────────────────────────────────────
 * • Buckets are fully configurable (no hard-coded 30/60/90 days)
 * • Live calculation — no pre-stored aging values
 * • Based on outstanding balances AFTER FIFO allocations
 * • Supports dueDate or invoiceDate as the reference date
 * • Integrity check compares totals vs AR account in Trial Balance
 */
import { z } from "zod";
import { sql } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";

// ── Bucket Validation ─────────────────────────────────────────────────────────
function validateBuckets(
  buckets: { sortOrder: number; fromDays: number; toDays: number | null; isOpenEnded: boolean; label: string }[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (buckets.length === 0) {
    errors.push("يجب تعريف bucket واحد على الأقل");
    return { valid: false, errors };
  }

  // Sort by fromDays
  const sorted = [...buckets].sort((a, b) => a.fromDays - b.fromDays);

  // First bucket must start at 0
  if (sorted[0].fromDays !== 0) {
    errors.push("أول bucket يجب أن يبدأ من 0 يوم");
  }

  // Check for gaps and overlaps
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    const isLast = i === sorted.length - 1;

    if (isLast) {
      // Last bucket must be open-ended
      if (!b.isOpenEnded) {
        errors.push(`آخر bucket "${b.label}" يجب أن يكون مفتوح النهاية (isOpenEnded=true)`);
      }
    } else {
      // Non-last buckets must have toDays
      if (b.toDays === null || b.toDays === undefined) {
        errors.push(`Bucket "${b.label}" يجب أن يحدد toDays (ليس مفتوح النهاية)`);
      }
      // Check next bucket starts right after this one ends
      const next = sorted[i + 1];
      if (b.toDays !== null && b.toDays !== undefined) {
        if (next.fromDays !== b.toDays + 1) {
          errors.push(
            `فجوة أو تداخل بين "${b.label}" (ينتهي عند ${b.toDays}) و"${next.label}" (يبدأ من ${next.fromDays})`
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

// ── Router ────────────────────────────────────────────────────────────────────
export const agingRouter = router({

  // ── Get Buckets ─────────────────────────────────────────────────────────────
  getBuckets: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [rows] = await db.execute(sql`
      SELECT id, sortOrder, label, fromDays, toDays, isOpenEnded, isActive
      FROM aging_bucket_settings
      WHERE isActive = true
      ORDER BY sortOrder ASC
    `);
    return (rows as unknown as any[]).map(r => ({
      id: Number(r.id),
      sortOrder: Number(r.sortOrder),
      label: String(r.label),
      fromDays: Number(r.fromDays),
      toDays: r.toDays !== null && r.toDays !== undefined ? Number(r.toDays) : null,
      isOpenEnded: Boolean(r.isOpenEnded),
      isActive: Boolean(r.isActive),
    }));
  }),

  // ── Save Buckets (replace all) ───────────────────────────────────────────────
  saveBuckets: protectedProcedure
    .input(z.object({
      buckets: z.array(z.object({
        sortOrder: z.number().int().positive(),
        label: z.string().min(1).max(100),
        fromDays: z.number().int().min(0),
        toDays: z.number().int().positive().nullable(),
        isOpenEnded: z.boolean(),
      })),
    }))
    .mutation(async ({ input }) => {
      const validation = validateBuckets(input.buckets);
      if (!validation.valid) {
        throw new Error("تعريف Buckets غير صحيح: " + validation.errors.join(" | "));
      }
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Replace all buckets
      await db.execute(sql`DELETE FROM aging_bucket_settings`);
      for (const b of input.buckets) {
        await db.execute(sql`
          INSERT INTO aging_bucket_settings (sortOrder, label, fromDays, toDays, isOpenEnded, isActive, createdAt, updatedAt)
          VALUES (${b.sortOrder}, ${b.label}, ${b.fromDays}, ${b.toDays}, ${b.isOpenEnded}, true, ${Date.now()}, ${Date.now()})
        `);
      }
      return { success: true };
    }),

  // ── Validate Buckets (dry-run) ───────────────────────────────────────────────
  validateBuckets: protectedProcedure
    .input(z.object({
      buckets: z.array(z.object({
        sortOrder: z.number().int(),
        label: z.string(),
        fromDays: z.number().int(),
        toDays: z.number().int().nullable(),
        isOpenEnded: z.boolean(),
      })),
    }))
    .mutation(({ input }) => {
      return validateBuckets(input.buckets);
    }),

  // ── Summary Report (dynamic columns) ────────────────────────────────────────
  getSummary: protectedProcedure
    .input(z.object({
      asOfDate: z.string().optional(),          // ISO date string
      basedOn: z.enum(["dueDate", "invoiceDate"]).default("dueDate"),
      salesRepId: z.number().int().optional(),
      departmentId: z.number().int().optional(),
      customerId: z.number().int().optional(),
      onlyOverdue: z.boolean().default(false),
      exceedingCreditLimit: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // 1. Load buckets
      const [bucketRows] = await db.execute(sql`
        SELECT id, sortOrder, label, fromDays, toDays, isOpenEnded
        FROM aging_bucket_settings
        WHERE isActive = true
        ORDER BY sortOrder ASC
      `);
      const buckets = (bucketRows as unknown as any[]).map(r => ({
        id: Number(r.id),
        sortOrder: Number(r.sortOrder),
        label: String(r.label),
        fromDays: Number(r.fromDays),
        toDays: r.toDays !== null ? Number(r.toDays) : null,
        isOpenEnded: Boolean(r.isOpenEnded),
      }));

      if (buckets.length === 0) {
        return { buckets: [], rows: [], totals: {} };
      }

      const asOf = input.asOfDate ? new Date(input.asOfDate) : new Date();
      const asOfStr = asOf.toISOString().split("T")[0];

      // 2. Build the reference date expression
      const dateExpr = input.basedOn === "dueDate"
        ? `COALESCE(DATE_ADD(si.invoiceDate, INTERVAL COALESCE(c.creditDays, 30) DAY), si.invoiceDate)`
        : `si.invoiceDate`;

      // 3. Build dynamic CASE expressions for each bucket
      const bucketCases = buckets.map((b, idx) => {
        const colName = `bucket_${idx}`;
        if (b.isOpenEnded) {
          return `COALESCE(SUM(CASE WHEN DATEDIFF('${asOfStr}', ${dateExpr}) >= ${b.fromDays} AND si.remainingAmount > 0 THEN si.remainingAmount ELSE 0 END), 0) AS \`${colName}\``;
        } else {
          return `COALESCE(SUM(CASE WHEN DATEDIFF('${asOfStr}', ${dateExpr}) BETWEEN ${b.fromDays} AND ${b.toDays} AND si.remainingAmount > 0 THEN si.remainingAmount ELSE 0 END), 0) AS \`${colName}\``;
        }
      }).join(",\n          ");

      // 4. Build WHERE clause
      const whereClauses = [
        `si.status IN ('posted', 'partial')`,
        `si.type = 'sale'`,
        `si.remainingAmount > 0`,
      ];
      if (input.salesRepId) whereClauses.push(`si.salesRepId = ${input.salesRepId}`);
      if (input.departmentId) whereClauses.push(`c.departmentId = ${input.departmentId}`);
      if (input.customerId) whereClauses.push(`c.id = ${input.customerId}`);
      if (input.onlyOverdue) whereClauses.push(`DATEDIFF('${asOfStr}', ${dateExpr}) > 0`);

      const whereStr = whereClauses.join(" AND ");

      // 5. Execute query
      const [rows] = await db.execute(sql.raw(`
        SELECT
          c.id AS customerId,
          c.code,
          c.nameAr,
          c.phone,
          c.creditLimit,
          c.creditBalance,
          COALESCE(SUM(si.remainingAmount), 0) AS totalOutstanding,
          ${bucketCases}
        FROM customers c
        JOIN sales_invoices si ON c.id = si.customerId
        WHERE ${whereStr}
        GROUP BY c.id, c.code, c.nameAr, c.phone, c.creditLimit, c.creditBalance
        HAVING totalOutstanding > 0
        ORDER BY totalOutstanding DESC
      `));

      let result = (rows as unknown as any[]).map(r => {
        const row: Record<string, any> = {
          customerId: Number(r.customerId),
          code: String(r.code),
          nameAr: String(r.nameAr),
          phone: r.phone ? String(r.phone) : null,
          creditLimit: Number(r.creditLimit || 0),
          creditBalance: Number(r.creditBalance || 0),
          totalOutstanding: Number(r.totalOutstanding),
          creditUsagePct: Number(r.creditLimit) > 0
            ? Math.round((Number(r.totalOutstanding) / Number(r.creditLimit)) * 100)
            : null,
        };
        buckets.forEach((b, idx) => {
          row[`bucket_${idx}`] = Number(r[`bucket_${idx}`] || 0);
        });
        return row;
      });

      // Filter: exceeding credit limit
      if (input.exceedingCreditLimit) {
        result = result.filter(r => r.creditLimit > 0 && r.totalOutstanding > r.creditLimit);
      }

      // 6. Compute totals
      const totals: Record<string, number> = {
        totalOutstanding: result.reduce((s, r) => s + r.totalOutstanding, 0),
        creditBalance: result.reduce((s, r) => s + r.creditBalance, 0),
      };
      buckets.forEach((_, idx) => {
        totals[`bucket_${idx}`] = result.reduce((s, r) => s + (r[`bucket_${idx}`] || 0), 0);
      });

      return { buckets, rows: result, totals };
    }),

  // ── Detailed Report (invoice-level) ─────────────────────────────────────────
  getDetail: protectedProcedure
    .input(z.object({
      asOfDate: z.string().optional(),
      basedOn: z.enum(["dueDate", "invoiceDate"]).default("dueDate"),
      customerId: z.number().int().optional(),
      salesRepId: z.number().int().optional(),
      onlyOverdue: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Load buckets
      const [bucketRows] = await db.execute(sql`
        SELECT id, sortOrder, label, fromDays, toDays, isOpenEnded
        FROM aging_bucket_settings
        WHERE isActive = true
        ORDER BY sortOrder ASC
      `);
      const buckets = (bucketRows as unknown as any[]).map(r => ({
        id: Number(r.id),
        sortOrder: Number(r.sortOrder),
        label: String(r.label),
        fromDays: Number(r.fromDays),
        toDays: r.toDays !== null ? Number(r.toDays) : null,
        isOpenEnded: Boolean(r.isOpenEnded),
      }));

      const asOf = input.asOfDate ? new Date(input.asOfDate) : new Date();
      const asOfStr = asOf.toISOString().split("T")[0];

      const dateExpr = input.basedOn === "dueDate"
        ? `COALESCE(DATE_ADD(si.invoiceDate, INTERVAL COALESCE(c.creditDays, 30) DAY), si.invoiceDate)`
        : `si.invoiceDate`;

      const whereClauses = [
        `si.status IN ('posted', 'partial')`,
        `si.type = 'sale'`,
        `si.remainingAmount > 0`,
      ];
      if (input.customerId) whereClauses.push(`c.id = ${input.customerId}`);
      if (input.salesRepId) whereClauses.push(`si.salesRepId = ${input.salesRepId}`);
      if (input.onlyOverdue) whereClauses.push(`DATEDIFF('${asOfStr}', ${dateExpr}) > 0`);

      const whereStr = whereClauses.join(" AND ");

      const [rows] = await db.execute(sql.raw(`
        SELECT
          si.id AS invoiceId,
          si.invoiceNumber,
          si.invoiceDate,
          ${dateExpr} AS dueDate,
          si.totalAmount,
          si.remainingAmount,
          DATEDIFF('${asOfStr}', ${dateExpr}) AS daysOverdue,
          c.id AS customerId,
          c.nameAr AS customerName,
          c.code AS customerCode
        FROM sales_invoices si
        JOIN customers c ON si.customerId = c.id
        WHERE ${whereStr}
        ORDER BY c.nameAr ASC, daysOverdue DESC
      `));

      // Assign bucket label to each invoice
      const invoices = (rows as unknown as any[]).map(r => {
        const days = Number(r.daysOverdue);
        let bucketLabel = "—";
        for (const b of buckets) {
          if (b.isOpenEnded) {
            if (days >= b.fromDays) { bucketLabel = b.label; break; }
          } else {
            if (days >= b.fromDays && days <= (b.toDays ?? Infinity)) { bucketLabel = b.label; break; }
          }
        }
        return {
          invoiceId: Number(r.invoiceId),
          invoiceNumber: String(r.invoiceNumber),
          invoiceDate: String(r.invoiceDate),
          dueDate: r.dueDate ? String(r.dueDate) : null,
          totalAmount: Number(r.totalAmount),
          remainingAmount: Number(r.remainingAmount),
          daysOverdue: days,
          bucketLabel,
          customerId: Number(r.customerId),
          customerName: String(r.customerName),
          customerCode: String(r.customerCode),
        };
      });

      return { buckets, invoices };
    }),

  // ── Integrity Check ──────────────────────────────────────────────────────────
  checkIntegrity: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    // Total from aging (sum of remainingAmount on open invoices)
    const [agingResult] = await db.execute(sql`
      SELECT COALESCE(SUM(remainingAmount), 0) AS agingTotal
      FROM sales_invoices
      WHERE status IN ('posted', 'partial') AND type = 'sale' AND remainingAmount > 0
    `);
    const agingTotal = Number((agingResult as unknown as any[])[0]?.agingTotal || 0);

    // Total from AR account in journal_entry_lines
    const [arResult] = await db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN jel.type = 'debit' THEN jel.amount ELSE 0 END), 0) -
        COALESCE(SUM(CASE WHEN jel.type = 'credit' THEN jel.amount ELSE 0 END), 0) AS arBalance
      FROM journal_entry_lines jel
      JOIN accounts a ON jel.accountId = a.id
      WHERE a.code LIKE '1200%' OR a.type = 'receivable' OR a.nameAr LIKE '%ذمم%' OR a.nameAr LIKE '%مدينون%'
    `);
    const arBalance = Number((arResult as unknown as any[])[0]?.arBalance || 0);

    // Customer statement total (sum of all customer balances)
    const [stmtResult] = await db.execute(sql`
      SELECT COALESCE(SUM(remainingAmount), 0) AS stmtTotal
      FROM sales_invoices
      WHERE status IN ('posted', 'partial') AND type = 'sale'
    `);
    const stmtTotal = Number((stmtResult as unknown as any[])[0]?.stmtTotal || 0);

    const diff = Math.abs(agingTotal - arBalance);
    const isBalanced = diff < 0.01;

    return {
      agingTotal: Math.round(agingTotal * 100) / 100,
      arBalance: Math.round(arBalance * 100) / 100,
      stmtTotal: Math.round(stmtTotal * 100) / 100,
      diff: Math.round(diff * 100) / 100,
      isBalanced,
      message: isBalanced
        ? "✅ الأرصدة متطابقة — تقرير الأعمار يتوافق مع حساب الذمم المدينة"
        : `⚠️ فارق ${diff.toFixed(2)} — تقرير الأعمار لا يتطابق مع حساب الذمم المدينة`,
    };
  }),
});
