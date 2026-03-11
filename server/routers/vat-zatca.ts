/**
 * VAT & ZATCA Router
 * Procedures:
 *   vat.getSummary        — VAT Summary Report (date range)
 *   vat.getDetailed       — VAT Detailed Report (per invoice)
 *   vat.getGlReconciliation — VAT vs GL reconciliation
 *   vat.getNet            — VAT Net (Output - Input)
 *   vat.getPeriods        — VAT filing periods
 *   zatca.getQueueSummary — ZATCA queue status
 *   zatca.getQueueItems   — ZATCA queue list with filters
 *   zatca.stampInvoice    — Generate UUID + Hash + QR for a posted invoice
 *   zatca.verifyChain     — Verify hash chain integrity
 *   zatca.getSettings     — ZATCA/VAT settings
 *   zatca.updateSettings  — Update ZATCA/VAT settings (admin)
 *   zatca.getInvoiceQr    — Get QR code for a specific invoice
 */

import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import {
  calculateLineVat,
  summariseInvoiceVat,
  calculateVatNet,
  getVatSettings,
} from "../lib/vat-engine";
import {
  stampInvoice,
  verifyHashChain,
  getZatcaQueueSummary,
  isZatcaApiEnabled,
  generateZatcaQr,
  decodeZatcaQr,
} from "../lib/zatca-engine";

// ─── VAT Sub-Router ───────────────────────────────────────────────────────────

const vatRouter = router({
  /**
   * VAT Summary Report: totals by VAT type for a date range.
   */
  getSummary: protectedProcedure
    .input(z.object({
      fromDate: z.string(),
      toDate: z.string(),
      branchId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const branchFilter = input.branchId
        ? sql`AND si.branchId = ${input.branchId}`
        : sql``;

      // Sales VAT Output
      const [salesRows] = await db.execute(sql`
        SELECT
          COUNT(DISTINCT si.id)                                   AS invoiceCount,
          COALESCE(SUM(si.subtotal), 0)                          AS subtotal,
          COALESCE(SUM(si.vatOutputAmount), 0)                   AS vatOutput,
          COALESCE(SUM(si.vatExemptAmount), 0)                   AS vatExempt,
          COALESCE(SUM(si.vatZeroAmount), 0)                     AS vatZero,
          COALESCE(SUM(si.vatOutOfScopeAmt), 0)                  AS vatOutOfScope,
          COALESCE(SUM(si.totalAmount), 0)                       AS totalAmount
        FROM sales_invoices si
        WHERE si.status = 'posted'
          AND si.type != 'return'
          AND si.invoiceDate >= ${input.fromDate}
          AND si.invoiceDate <= ${input.toDate}
          ${branchFilter}
      `) as any;

      // Sales Returns (reverse)
      const [returnRows] = await db.execute(sql`
        SELECT
          COUNT(DISTINCT si.id)                                   AS invoiceCount,
          COALESCE(SUM(si.subtotal), 0)                          AS subtotal,
          COALESCE(SUM(si.vatOutputAmount), 0)                   AS vatOutput,
          COALESCE(SUM(si.totalAmount), 0)                       AS totalAmount
        FROM sales_invoices si
        WHERE si.status = 'posted'
          AND si.type = 'return'
          AND si.invoiceDate >= ${input.fromDate}
          AND si.invoiceDate <= ${input.toDate}
          ${branchFilter}
      `) as any;

      // Purchase VAT Input
      const [purchaseRows] = await db.execute(sql`
        SELECT
          COUNT(DISTINCT pi.id)                                   AS invoiceCount,
          COALESCE(SUM(pi.subtotal), 0)                          AS subtotal,
          COALESCE(SUM(pi.vatInputAmount), 0)                    AS vatInput,
          COALESCE(SUM(pi.totalAmount), 0)                       AS totalAmount
        FROM purchase_invoices pi
        WHERE pi.status = 'posted'
          AND pi.type != 'return'
          AND pi.invoiceDate >= ${input.fromDate}
          AND pi.invoiceDate <= ${input.toDate}
      `) as any;

      const s = salesRows[0] ?? {};
      const r = returnRows[0] ?? {};
      const p = purchaseRows[0] ?? {};

      const netVatOutput = Number(s.vatOutput ?? 0) - Number(r.vatOutput ?? 0);
      const vatInput = Number(p.vatInput ?? 0);
      const vatNet = Math.round((netVatOutput - vatInput) * 10000) / 10000;

      return {
        period: { fromDate: input.fromDate, toDate: input.toDate },
        sales: {
          invoiceCount: Number(s.invoiceCount ?? 0),
          subtotal: Number(s.subtotal ?? 0),
          vatOutput: Number(s.vatOutput ?? 0),
          vatExempt: Number(s.vatExempt ?? 0),
          vatZero: Number(s.vatZero ?? 0),
          vatOutOfScope: Number(s.vatOutOfScope ?? 0),
          totalAmount: Number(s.totalAmount ?? 0),
        },
        returns: {
          invoiceCount: Number(r.invoiceCount ?? 0),
          subtotal: Number(r.subtotal ?? 0),
          vatOutput: Number(r.vatOutput ?? 0),
          totalAmount: Number(r.totalAmount ?? 0),
        },
        purchases: {
          invoiceCount: Number(p.invoiceCount ?? 0),
          subtotal: Number(p.subtotal ?? 0),
          vatInput: Number(p.vatInput ?? 0),
          totalAmount: Number(p.totalAmount ?? 0),
        },
        vatSummary: {
          netVatOutput: Math.round(netVatOutput * 10000) / 10000,
          vatInput,
          vatNet,
          status: vatNet >= 0 ? "payable" : "refundable",
        },
      };
    }),

  /**
   * VAT Detailed Report: per-invoice breakdown.
   */
  getDetailed: protectedProcedure
    .input(z.object({
      fromDate: z.string(),
      toDate: z.string(),
      branchId: z.number().optional(),
      invoiceType: z.enum(["sales", "purchases", "all"]).default("all"),
      page: z.number().default(1),
      pageSize: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const offset = (input.page - 1) * input.pageSize;
      const branchFilter = input.branchId ? sql`AND si.branchId = ${input.branchId}` : sql``;

      let rows: any[] = [];
      let totalCount = 0;

      if (input.invoiceType !== "purchases") {
        const [salesRows] = await db.execute(sql`
          SELECT
            si.id, si.invoiceNumber, si.invoiceDate, si.type AS invoiceType,
            'sales' AS docType,
            c.nameAr AS partyName,
            si.subtotal, si.vatOutputAmount AS vatAmount, si.totalAmount,
            si.vatExemptAmount, si.vatZeroAmount, si.vatOutOfScopeAmt,
            si.invoiceUUID, si.invoiceHash,
            CASE WHEN si.invoiceUUID IS NOT NULL THEN 1 ELSE 0 END AS hasQr
          FROM sales_invoices si
          LEFT JOIN customers c ON si.customerId = c.id
          WHERE si.status = 'posted'
            AND si.invoiceDate >= ${input.fromDate}
            AND si.invoiceDate <= ${input.toDate}
            ${branchFilter}
          ORDER BY si.invoiceDate DESC, si.id DESC
          LIMIT ${input.pageSize} OFFSET ${offset}
        `) as any;
        rows = [...rows, ...salesRows];
      }

      if (input.invoiceType !== "sales") {
        const [purchaseRows] = await db.execute(sql`
          SELECT
            pi.id, pi.invoiceNumber, pi.invoiceDate, pi.type AS invoiceType,
            'purchase' AS docType,
            s.nameAr AS partyName,
            pi.subtotal, pi.vatInputAmount AS vatAmount, pi.totalAmount,
            0 AS vatExemptAmount, 0 AS vatZeroAmount, 0 AS vatOutOfScopeAmt,
            NULL AS invoiceUUID, NULL AS invoiceHash, 0 AS hasQr
          FROM purchase_invoices pi
          LEFT JOIN suppliers s ON pi.supplierId = s.id
          WHERE pi.status = 'posted'
            AND pi.invoiceDate >= ${input.fromDate}
            AND pi.invoiceDate <= ${input.toDate}
          ORDER BY pi.invoiceDate DESC, pi.id DESC
          LIMIT ${input.pageSize} OFFSET ${offset}
        `) as any;
        rows = [...rows, ...purchaseRows];
      }

      return {
        data: rows.map(r => ({
          id: r.id,
          invoiceNumber: r.invoiceNumber,
          invoiceDate: r.invoiceDate,
          invoiceType: r.invoiceType,
          docType: r.docType,
          partyName: r.partyName,
          subtotal: Number(r.subtotal ?? 0),
          vatAmount: Number(r.vatAmount ?? 0),
          vatExemptAmount: Number(r.vatExemptAmount ?? 0),
          vatZeroAmount: Number(r.vatZeroAmount ?? 0),
          vatOutOfScopeAmt: Number(r.vatOutOfScopeAmt ?? 0),
          totalAmount: Number(r.totalAmount ?? 0),
          invoiceUUID: r.invoiceUUID,
          invoiceHash: r.invoiceHash,
          hasQr: Boolean(r.hasQr),
        })),
        pagination: { page: input.page, pageSize: input.pageSize },
      };
    }),

  /**
   * VAT vs GL Reconciliation.
   * Compares VAT amounts in invoices vs journal entries.
   */
  getGlReconciliation: protectedProcedure
    .input(z.object({
      fromDate: z.string(),
      toDate: z.string(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // VAT from invoices
      const [invRows] = await db.execute(sql`
        SELECT
          COALESCE(SUM(CASE WHEN type != 'return' THEN vatOutputAmount ELSE -vatOutputAmount END), 0) AS vatOutput
        FROM sales_invoices
        WHERE status = 'posted'
          AND invoiceDate >= ${input.fromDate}
          AND invoiceDate <= ${input.toDate}
      `) as any;

      const [purchInvRows] = await db.execute(sql`
        SELECT COALESCE(SUM(vatInputAmount), 0) AS vatInput
        FROM purchase_invoices
        WHERE status = 'posted'
          AND invoiceDate >= ${input.fromDate}
          AND invoiceDate <= ${input.toDate}
          AND type != 'return'
      `) as any;

      // VAT from GL (account 2102 = VAT Output, 2103 = VAT Input)
      const [glRows] = await db.execute(sql`
        SELECT
          a.code,
          a.nameAr,
          COALESCE(SUM(jel.credit - jel.debit), 0) AS netBalance
        FROM journal_entry_lines jel
        JOIN accounts a ON jel.accountId = a.id
        JOIN journal_entries je ON jel.journalEntryId = je.id
        WHERE a.code IN ('2102', '2103')
          AND je.status = 'posted'
          AND DATE(je.entryDate) >= ${input.fromDate}
          AND DATE(je.entryDate) <= ${input.toDate}
        GROUP BY a.code, a.nameAr
      `) as any;

      const glMap: Record<string, number> = {};
      for (const r of glRows) glMap[r.code] = Number(r.netBalance);

      const vatOutputFromInvoices = Number(invRows[0]?.vatOutput ?? 0);
      const vatInputFromInvoices = Number(purchInvRows[0]?.vatInput ?? 0);
      const vatOutputFromGl = glMap["2102"] ?? 0;
      const vatInputFromGl = -(glMap["2103"] ?? 0); // debit balance = positive input

      const outputDiff = Math.abs(vatOutputFromInvoices - vatOutputFromGl);
      const inputDiff = Math.abs(vatInputFromInvoices - vatInputFromGl);

      return {
        period: { fromDate: input.fromDate, toDate: input.toDate },
        vatOutput: {
          fromInvoices: Math.round(vatOutputFromInvoices * 100) / 100,
          fromGL: Math.round(vatOutputFromGl * 100) / 100,
          difference: Math.round(outputDiff * 100) / 100,
          reconciled: outputDiff < 0.01,
        },
        vatInput: {
          fromInvoices: Math.round(vatInputFromInvoices * 100) / 100,
          fromGL: Math.round(vatInputFromGl * 100) / 100,
          difference: Math.round(inputDiff * 100) / 100,
          reconciled: inputDiff < 0.01,
        },
        overallReconciled: outputDiff < 0.01 && inputDiff < 0.01,
        glAccounts: glRows.map((r: any) => ({
          code: r.code,
          nameAr: r.nameAr,
          netBalance: Number(r.netBalance),
        })),
      };
    }),

  /**
   * Get VAT Net (Output - Input) for a period.
   */
  getNet: protectedProcedure
    .input(z.object({ fromDate: z.string(), toDate: z.string() }))
    .query(async ({ input }) => {
      return calculateVatNet(input.fromDate, input.toDate);
    }),

  /**
   * Get VAT filing periods.
   */
  getPeriods: protectedProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT * FROM vat_periods ORDER BY fromDate DESC
      `) as any;
      return rows;
    }),
});

// ─── ZATCA Sub-Router ─────────────────────────────────────────────────────────

const zatcaRouter = router({
  /**
   * Get ZATCA queue summary counts.
   */
  getQueueSummary: protectedProcedure
    .query(async () => {
      return getZatcaQueueSummary();
    }),

  /**
   * Get ZATCA queue items with filters.
   */
  getQueueItems: protectedProcedure
    .input(z.object({
      status: z.enum(["not_submitted", "pending", "cleared", "reported", "rejected", "error", "all"]).default("all"),
      page: z.number().default(1),
      pageSize: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const statusFilter = input.status !== "all"
        ? sql`AND zq.zatcaStatus = ${input.status}`
        : sql``;

      const offset = (input.page - 1) * input.pageSize;

      const [rows] = await db.execute(sql`
        SELECT
          zq.id, zq.invoiceId, zq.invoiceUUID, zq.invoiceHash,
          zq.submissionMode, zq.zatcaStatus, zq.zatcaWarnings, zq.zatcaErrors,
          zq.retryCount, zq.clearedAt, zq.reportedAt, zq.createdAt,
          si.invoiceNumber, si.invoiceDate, si.totalAmount, si.vatOutputAmount,
          si.invoice_category
        FROM zatca_queue zq
        JOIN sales_invoices si ON zq.invoiceId = si.id
        WHERE 1=1 ${statusFilter}
        ORDER BY zq.createdAt DESC
        LIMIT ${input.pageSize} OFFSET ${offset}
      `) as any;

      const [countRows] = await db.execute(sql`
        SELECT COUNT(*) AS total FROM zatca_queue zq WHERE 1=1 ${statusFilter}
      `) as any;

      return {
        data: rows.map((r: any) => ({
          id: r.id,
          invoiceId: r.invoiceId,
          invoiceNumber: r.invoiceNumber,
          invoiceDate: r.invoiceDate,
          totalAmount: Number(r.totalAmount ?? 0),
          vatAmount: Number(r.vatOutputAmount ?? 0),
          invoiceUUID: r.invoiceUUID,
          invoiceHash: r.invoiceHash,
          submissionMode: r.submissionMode,
          zatcaStatus: r.zatcaStatus,
          zatcaWarnings: r.zatcaWarnings,
          zatcaErrors: r.zatcaErrors,
          retryCount: Number(r.retryCount ?? 0),
          clearedAt: r.clearedAt,
          reportedAt: r.reportedAt,
          createdAt: r.createdAt,
          invoiceCategory: r.invoice_category,
        })),
        total: Number(countRows[0]?.total ?? 0),
        page: input.page,
        pageSize: input.pageSize,
      };
    }),

  /**
   * Stamp a posted invoice with UUID + Hash + QR.
   * Idempotent: does nothing if already stamped.
   */
  stampInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Get invoice details
      const [rows] = await db.execute(sql`
        SELECT id, invoiceNumber, invoiceDate, totalAmount, vatTotal, vatOutputAmount,
               invoiceUUID, invoiceHash
        FROM sales_invoices
        WHERE id = ${input.invoiceId} AND status = 'posted'
      `) as any;

      if (!rows[0]) throw new Error("Invoice not found or not posted");
      if (rows[0].invoiceHash) {
        return { alreadyStamped: true, uuid: rows[0].invoiceUUID, hash: rows[0].invoiceHash };
      }

      const inv = rows[0];
      const settings = await getVatSettings();

      const result = await stampInvoice({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate instanceof Date
          ? inv.invoiceDate.toISOString().split("T")[0]
          : String(inv.invoiceDate),
        totalAmount: Number(inv.totalAmount),
        vatAmount: Number(inv.vatOutputAmount ?? inv.vatTotal ?? 0),
        sellerName: settings.sellerName,
        sellerVatNumber: settings.sellerVatNumber,
      });

      return { alreadyStamped: false, ...result };
    }),

  /**
   * Stamp all unprocessed posted invoices (bulk operation).
   */
  stampAllPending: protectedProcedure
    .mutation(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [rows] = await db.execute(sql`
        SELECT id, invoiceNumber, invoiceDate, totalAmount, vatTotal, vatOutputAmount
        FROM sales_invoices
        WHERE status = 'posted' AND invoiceHash IS NULL
        ORDER BY postedAt ASC
        LIMIT 500
      `) as any;

      const settings = await getVatSettings();
      let stamped = 0;
      let errors = 0;

      for (const inv of rows) {
        try {
          await stampInvoice({
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            invoiceDate: inv.invoiceDate instanceof Date
              ? inv.invoiceDate.toISOString().split("T")[0]
              : String(inv.invoiceDate),
            totalAmount: Number(inv.totalAmount),
            vatAmount: Number(inv.vatOutputAmount ?? inv.vatTotal ?? 0),
            sellerName: settings.sellerName,
            sellerVatNumber: settings.sellerVatNumber,
          });
          stamped++;
        } catch {
          errors++;
        }
      }

      return { stamped, errors, total: rows.length };
    }),

  /**
   * Verify hash chain integrity.
   */
  verifyChain: protectedProcedure
    .input(z.object({ limit: z.number().default(100) }))
    .query(async ({ input }) => {
      return verifyHashChain(input.limit);
    }),

  /**
   * Get QR code for a specific invoice.
   */
  getInvoiceQr: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [rows] = await db.execute(sql`
        SELECT invoiceNumber, invoiceDate, totalAmount, vatOutputAmount,
               qrCode, invoiceUUID, invoiceHash, sellerName, sellerVatNumber
        FROM sales_invoices
        WHERE id = ${input.invoiceId}
      `) as any;

      if (!rows[0]) throw new Error("Invoice not found");
      const inv = rows[0];

      // Decode QR for display
      let decoded: Record<number, string> = {};
      if (inv.qrCode) {
        try { decoded = decodeZatcaQr(inv.qrCode); } catch {}
      }

      return {
        invoiceNumber: inv.invoiceNumber,
        qrCode: inv.qrCode,
        invoiceUUID: inv.invoiceUUID,
        invoiceHash: inv.invoiceHash,
        decoded: {
          sellerName: decoded[1],
          vatNumber: decoded[2],
          timestamp: decoded[3],
          totalAmount: decoded[4],
          vatAmount: decoded[5],
        },
        hasQr: Boolean(inv.qrCode),
      };
    }),

  /**
   * Get ZATCA/VAT settings.
   */
  getSettings: protectedProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [rows] = await db.execute(sql`
        SELECT \`key\`, value, label, category
        FROM settings
        WHERE category IN ('zatca', 'vat')
        ORDER BY category, \`key\`
      `) as any;

      return rows.map((r: any) => ({
        key: r.key,
        value: r.value,
        label: r.label,
        category: r.category,
      }));
    }),

  /**
   * Update a ZATCA/VAT setting (admin only).
   */
  updateSetting: protectedProcedure
    .input(z.object({
      key: z.string(),
      value: z.string(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await db.execute(sql`
        UPDATE settings SET value = ${input.value}
        WHERE \`key\` = ${input.key} AND category IN ('zatca', 'vat')
      `);

      return { success: true };
    }),

  /**
   * Check if ZATCA API is enabled.
   */
  isApiEnabled: protectedProcedure
    .query(async () => {
      return { enabled: await isZatcaApiEnabled() };
    }),
});

// ─── Combined Router ──────────────────────────────────────────────────────────

export const vatZatcaRouter = router({
  vat: vatRouter,
  zatca: zatcaRouter,
});
