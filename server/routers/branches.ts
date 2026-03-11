/**
 * Branches Router
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages branch entities for Multi-Branch Ready Architecture.
 * Currently operates in Single Branch mode (enable_multi_branch_ui = false).
 * All documents auto-populate branchId = default branch.
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Get default branch ID (cached per request)
// ─────────────────────────────────────────────────────────────────────────────
let _defaultBranchId: number | null = null;

export async function getDefaultBranchId(): Promise<number> {
  if (_defaultBranchId) return _defaultBranchId;
  const db = await getDb();
  if (!db) return 1;
  const [rows] = await db.execute(sql`
    SELECT id FROM branches WHERE isDefault = 1 AND isActive = 1 LIMIT 1
  `);
  const id = (rows as any)[0]?.id ?? 1;
  _defaultBranchId = id;
  return id;
}

/** Reset cache when branch settings change */
export function resetDefaultBranchCache() {
  _defaultBranchId = null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Check if multi-branch UI is enabled
// ─────────────────────────────────────────────────────────────────────────────
export async function isMultiBranchEnabled(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const [rows] = await db.execute(sql`
    SELECT value FROM settings WHERE \`key\` = 'enable_multi_branch_ui' LIMIT 1
  `);
  return (rows as any)[0]?.value === "true";
}

// ─────────────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────────────
export const branchesRouter = router({

  /** Get all branches */
  getAll: protectedProcedure
    .input(z.object({ activeOnly: z.boolean().default(true) }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const activeOnly = input?.activeOnly ?? true;
      const resAll = await db.execute(sql`
        SELECT id, code, nameAr, nameEn, address, phone, taxNumber,
               isDefault, isActive, createdAt
        FROM branches
        ${activeOnly ? sql`WHERE isActive = 1` : sql``}
        ORDER BY isDefault DESC, nameAr ASC
      `);
      const rows = (resAll as unknown as any[][])[0] ?? (resAll as unknown as any[]);
      return (rows as any[]).map(r => ({
        id: Number(r.id),
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        address: r.address,
        phone: r.phone,
        taxNumber: r.taxNumber,
        isDefault: Boolean(r.isDefault),
        isActive: Boolean(r.isActive),
        createdAt: r.createdAt,
      }));
    }),

  /** Get default branch */
  getDefault: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return null;
    const [rows] = await db.execute(sql`
      SELECT id, code, nameAr, nameEn, address, phone, taxNumber, isDefault, isActive
      FROM branches WHERE isDefault = 1 AND isActive = 1 LIMIT 1
    `);
    const r = (rows as any)[0];
    if (!r) return null;
    return {
      id: Number(r.id),
      code: r.code,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      address: r.address,
      phone: r.phone,
      taxNumber: r.taxNumber,
      isDefault: Boolean(r.isDefault),
      isActive: Boolean(r.isActive),
    };
  }),

  /** Get single branch by ID */
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const [rows] = await db.execute(sql`
        SELECT id, code, nameAr, nameEn, address, phone, taxNumber, isDefault, isActive, createdAt
        FROM branches WHERE id = ${input.id} LIMIT 1
      `);
      const r = (rows as any)[0];
      if (!r) return null;
      return {
        id: Number(r.id),
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        address: r.address,
        phone: r.phone,
        taxNumber: r.taxNumber,
        isDefault: Boolean(r.isDefault),
        isActive: Boolean(r.isActive),
        createdAt: r.createdAt,
      };
    }),

  /** Create new branch */
  create: protectedProcedure
    .input(z.object({
      code: z.string().min(1).max(20),
      nameAr: z.string().min(1).max(200),
      nameEn: z.string().max(200).optional(),
      address: z.string().optional(),
      phone: z.string().optional(),
      taxNumber: z.string().optional(),
      isDefault: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Check code uniqueness
      const resExist = await db.execute(sql`
        SELECT id FROM branches WHERE code = ${input.code} LIMIT 1
      `);
      const existing = (resExist as unknown as any[][])[0] ?? (resExist as unknown as any[]);
      if ((existing as any[]).length > 0) {
        throw new Error(`كود الفرع "${input.code}" مستخدم بالفعل`);
      }

      // If setting as default, clear existing default
      if (input.isDefault) {
        await db.execute(sql`UPDATE branches SET isDefault = 0`);
        resetDefaultBranchCache();
      }

      const result = await db.execute(sql`
        INSERT INTO branches (code, nameAr, nameEn, address, phone, taxNumber, isDefault, isActive)
        VALUES (
          ${input.code}, ${input.nameAr}, ${input.nameEn ?? null},
          ${input.address ?? null}, ${input.phone ?? null}, ${input.taxNumber ?? null},
          ${input.isDefault ? 1 : 0}, 1
        )
      `);
      return { id: (result as any).insertId ?? (result as any)[0]?.insertId };
    }),

  /** Update branch */
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      nameAr: z.string().min(1).max(200).optional(),
      nameEn: z.string().max(200).optional(),
      address: z.string().optional(),
      phone: z.string().optional(),
      taxNumber: z.string().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const { id, ...fields } = input;
      // Build update dynamically
      await db.execute(sql`
        UPDATE branches SET
          nameAr    = COALESCE(${fields.nameAr ?? null}, nameAr),
          nameEn    = COALESCE(${fields.nameEn ?? null}, nameEn),
          address   = COALESCE(${fields.address ?? null}, address),
          phone     = COALESCE(${fields.phone ?? null}, phone),
          taxNumber = COALESCE(${fields.taxNumber ?? null}, taxNumber),
          isActive  = COALESCE(${fields.isActive !== undefined ? (fields.isActive ? 1 : 0) : null}, isActive)
        WHERE id = ${id}
      `);
      resetDefaultBranchCache();
      return { success: true };
    }),

  /** Set branch as default */
  setDefault: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`UPDATE branches SET isDefault = 0`);
      await db.execute(sql`UPDATE branches SET isDefault = 1 WHERE id = ${input.id}`);
      resetDefaultBranchCache();
      return { success: true };
    }),

  /** Get multi-branch UI setting */
  getMultiBranchSetting: protectedProcedure.query(async () => {
    const enabled = await isMultiBranchEnabled();
    return { enabled };
  }),

  /** Toggle multi-branch UI */
  setMultiBranchSetting: protectedProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db.execute(sql`
        INSERT INTO settings (\`key\`, value, label, category)
        VALUES ('enable_multi_branch_ui', ${input.enabled ? 'true' : 'false'}, 'تفعيل واجهة الفروع المتعددة', 'system')
        ON DUPLICATE KEY UPDATE value = ${input.enabled ? 'true' : 'false'}
      `);
      return { success: true, enabled: input.enabled };
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // Branch-filtered Reports
  // ─────────────────────────────────────────────────────────────────────────

  /** Branch Sales Summary */
  getBranchSalesSummary: protectedProcedure
    .input(z.object({
      branchId: z.number().optional(),   // null = all branches
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const result1 = await db.execute(sql`
        SELECT
          b.id         AS branchId,
          b.nameAr     AS branchName,
          COUNT(si.id) AS invoiceCount,
          COALESCE(SUM(si.totalAmount), 0)    AS totalRevenue,
          COALESCE(SUM(si.discountAmount), 0) AS totalDiscount,
          COALESCE(SUM(si.vatTotal), 0)       AS totalVAT
        FROM branches b
        LEFT JOIN sales_invoices si
          ON si.branchId = b.id
          AND si.status = 'posted'
          ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
          ${input.toDate   ? sql`AND si.invoiceDate <= ${input.toDate}`   : sql``}
          ${input.branchId ? sql`AND si.branchId = ${input.branchId}`    : sql``}
        WHERE b.isActive = 1
        GROUP BY b.id, b.nameAr
        ORDER BY totalRevenue DESC
      `);
      const rows1 = (result1 as unknown as any[][])[0] ?? (result1 as unknown as any[]);
      return (rows1 as any[]).map(r => ({
        branchId:      Number(r.branchId),
        branchName:    r.branchName,
        invoiceCount:  Number(r.invoiceCount),
        totalRevenue:  Number(r.totalRevenue),
        totalDiscount: Number(r.totalDiscount),
        totalVAT:      Number(r.totalVAT),
      }));
    }),

  /** Branch GL Summary (Journal Entries by Branch) */
  getBranchGLSummary: protectedProcedure
    .input(z.object({
      branchId: z.number().optional(),
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const result2 = await db.execute(sql`
        SELECT
          b.id       AS branchId,
          b.nameAr   AS branchName,
          COUNT(je.id)                       AS entryCount,
          COALESCE(SUM(je.totalDebit), 0)    AS totalDebit,
          COALESCE(SUM(je.totalCredit), 0)   AS totalCredit,
          ABS(COALESCE(SUM(je.totalDebit), 0) - COALESCE(SUM(je.totalCredit), 0)) AS imbalance
        FROM branches b
        LEFT JOIN journal_entries je
          ON je.branchId = b.id
          AND je.status = 'posted'
          ${input.fromDate ? sql`AND je.entryDate >= ${input.fromDate}` : sql``}
          ${input.toDate   ? sql`AND je.entryDate <= ${input.toDate}`   : sql``}
          ${input.branchId ? sql`AND je.branchId = ${input.branchId}`  : sql``}
        WHERE b.isActive = 1
        GROUP BY b.id, b.nameAr
        ORDER BY b.nameAr
      `);
      const rows2 = (result2 as unknown as any[][])[0] ?? (result2 as unknown as any[]);
      return (rows2 as any[]).map(r => ({
        branchId:    Number(r.branchId),
        branchName:  r.branchName,
        entryCount:  Number(r.entryCount),
        totalDebit:  Number(r.totalDebit),
        totalCredit: Number(r.totalCredit),
        imbalance:   Number(r.imbalance),
        isBalanced:  Number(r.imbalance) < 0.01,
      }));
    }),

  /** Branch Comparison Report */
  getBranchComparison: protectedProcedure
    .input(z.object({
      fromDate: z.date().optional(),
      toDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const result3 = await db.execute(sql`
        SELECT
          b.id       AS branchId,
          b.nameAr   AS branchName,
          b.isDefault,
          COALESCE(s.revenue, 0)    AS revenue,
          COALESCE(s.cogs, 0)       AS cogs,
          COALESCE(s.grossProfit,0) AS grossProfit,
          COALESCE(s.invoiceCount,0) AS invoiceCount,
          COALESCE(p.totalPayments,0) AS totalPayments
        FROM branches b
        LEFT JOIN (
          SELECT
            si.branchId,
            SUM(si.totalAmount)    AS revenue,
            SUM(si.totalCost)      AS cogs,
            SUM(si.totalAmount - si.totalCost) AS grossProfit,
            COUNT(si.id)           AS invoiceCount
          FROM sales_invoices si
          WHERE si.status = 'posted'
            ${input.fromDate ? sql`AND si.invoiceDate >= ${input.fromDate}` : sql``}
            ${input.toDate   ? sql`AND si.invoiceDate <= ${input.toDate}`   : sql``}
          GROUP BY si.branchId
        ) s ON s.branchId = b.id
        LEFT JOIN (
          SELECT branchId, SUM(amount) AS totalPayments
          FROM payments
          WHERE status = 'posted'
            ${input.fromDate ? sql`AND paymentDate >= ${input.fromDate}` : sql``}
            ${input.toDate   ? sql`AND paymentDate <= ${input.toDate}`   : sql``}
          GROUP BY branchId
        ) p ON p.branchId = b.id
        WHERE b.isActive = 1
        ORDER BY revenue DESC
      `);
      const rows3 = (result3 as unknown as any[][])[0] ?? (result3 as unknown as any[]);
      return (rows3 as any[]).map(r => ({
        branchId:      Number(r.branchId),
        branchName:    r.branchName,
        isDefault:     Boolean(r.isDefault),
        revenue:       Number(r.revenue),
        cogs:          Number(r.cogs),
        grossProfit:   Number(r.grossProfit),
        margin:        r.revenue > 0 ? Number(r.grossProfit) / Number(r.revenue) * 100 : 0,
        invoiceCount:  Number(r.invoiceCount),
        totalPayments: Number(r.totalPayments),
      }));
    }),
});
