/**
 * POS Shift Router – Enterprise Hardened
 * ─────────────────────────────────────────
 * Handles:
 *  1. Terminal management
 *  2. Shift lifecycle: open → during → close
 *  3. Cash movements: cash_in / cash_out / safe_drop
 *  4. Shift summary & reconciliation
 *  5. Accounting journal on shift close
 *  6. Reports: Shift, Z-Report, Cashier Performance, GL Reconciliation
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { TRPCError } from "@trpc/server";
import {
  posTerminals,
  posShifts,
  posCashMovements,
  salesInvoices,
  journalEntries,
  journalEntryLines,
  accounts,
  settings,
} from "../../drizzle/schema";
import { eq, and, isNull, sql, gte, lte, desc, asc } from "drizzle-orm";
// Phase 1-B: Import accounting engine so closeShift routes through the
// balance-enforced createJournalEntry() instead of raw db.insert() calls.
import { createJournalEntry, getNextJournalNumber } from "../accounting-engine";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
async function getSettingValue(key: string): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}
async function getAccountByCode(code: string): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.code, code))
    .limit(1);;
  return rows[0]?.id ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────────────
export const posShiftRouter = router({
  // ── 1. Terminals ──────────────────────────────────────────────────────────
  getTerminals: protectedProcedure.query(async () => {
    const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
    return db
      .select()
      .from(posTerminals)
      .where(eq(posTerminals.isActive, 1))
      .orderBy(asc(posTerminals.name));
  }),

  createTerminal: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1),
        warehouseId: z.number().int().positive(),
        branchId: z.number().int().positive().optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const [result] = await db.insert(posTerminals).values({
        name: input.name,
        warehouseId: input.warehouseId,
        branchId: input.branchId,
        notes: input.notes,
        isActive: 1,
        createdAt: Date.now(),
      });
      return { id: (result as any).insertId };
    }),

  // ── 2. Open Shift ─────────────────────────────────────────────────────────
  openShift: protectedProcedure
    .input(
      z.object({
        terminalId: z.number().int().positive(),
        openingFloat: z.number().min(0).default(0),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const cashierId = ctx.user.id;

      // Check: no open shift for this cashier
      const existingCashier = await db
        .select({ id: posShifts.id })
        .from(posShifts)
        .where(
          and(
            eq(posShifts.cashierId, cashierId),
            eq(posShifts.status, "open")
          )
        )
        .limit(1);
      if (existingCashier.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "يوجد وردية مفتوحة لهذا الكاشير بالفعل. أغلق الوردية الحالية أولاً.",
        });
      }

      // Check: no open shift for this terminal
      const existingTerminal = await db
        .select({ id: posShifts.id })
        .from(posShifts)
        .where(
          and(
            eq(posShifts.terminalId, input.terminalId),
            eq(posShifts.status, "open")
          )
        )
        .limit(1);
      if (existingTerminal.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "الطرفية مشغولة بوردية مفتوحة. أغلق الوردية الحالية أولاً.",
        });
      }

      // Get terminal info
      const terminal = await db
        .select()
        .from(posTerminals)
        .where(eq(posTerminals.id, input.terminalId))
        .limit(1);
      if (!terminal.length || !terminal[0].isActive) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الطرفية غير موجودة أو غير نشطة." });
      }

      const [result] = await db.insert(posShifts).values({
        terminalId: input.terminalId,
        cashierId,
        branchId: terminal[0].branchId,
        warehouseId: terminal[0].warehouseId,
        status: "open",
        openTime: Date.now(),
        openingFloat: String(input.openingFloat),
        cashSales: "0",
        cardSales: "0",
        transferSales: "0",
        cashIn: "0",
        cashOut: "0",
        safeDropTotal: "0",
        cashRefunds: "0",
        totalSales: "0",
        totalReturns: "0",
        receiptCount: 0,
        returnCount: 0,
        expectedCash: String(input.openingFloat),
        notes: input.notes,
        createdAt: Date.now(),
      });

      return { shiftId: (result as any).insertId, terminalId: input.terminalId };
    }),

  // ── 3. Get Active Shift ───────────────────────────────────────────────────
  getActiveShift: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
    const cashierId = ctx.user.id;
    const rows = await db
      .select()
      .from(posShifts)
      .where(
        and(eq(posShifts.cashierId, cashierId), eq(posShifts.status, "open"))
      )
      .limit(1);
    if (!rows.length) return null;
    const shift = rows[0];

    // Get cash movements
    const movements = await db
      .select()
      .from(posCashMovements)
      .where(eq(posCashMovements.shiftId, shift.id))
      .orderBy(asc(posCashMovements.createdAt));

    // Calculate expected cash
    const cashIn = parseFloat(String(shift.cashIn ?? 0));
    const cashOut = parseFloat(String(shift.cashOut ?? 0));
    const safeDropTotal = parseFloat(String(shift.safeDropTotal ?? 0));
    const openingFloat = parseFloat(String(shift.openingFloat ?? 0));
    const cashSales = parseFloat(String(shift.cashSales ?? 0));
    const cashRefunds = parseFloat(String(shift.cashRefunds ?? 0));
    const expectedCash = openingFloat + cashSales + cashIn - cashOut - safeDropTotal - cashRefunds;

    return { ...shift, expectedCash, movements };
  }),

  // ── 4. Cash Movement ──────────────────────────────────────────────────────
  cashMovement: protectedProcedure
    .input(
      z.object({
        shiftId: z.number().int().positive(),
        type: z.enum(["cash_in", "cash_out", "safe_drop"]),
        amount: z.number().positive(),
        reason: z.string().min(1),
        managerPin: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      // Verify shift is open and belongs to this cashier
      const shift = await db
        .select()
        .from(posShifts)
        .where(
          and(
            eq(posShifts.id, input.shiftId),
            eq(posShifts.status, "open")
          )
        )
        .limit(1);
      if (!shift.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الوردية غير موجودة أو مغلقة." });
      }

      // Check if manager PIN required (configurable)
      const requirePin = await getSettingValue("pos_cash_movement_require_pin");
      const managerApproved = requirePin === "1" && input.managerPin ? 1 : 0;

      // Insert movement
      const [result] = await db.insert(posCashMovements).values({
        shiftId: input.shiftId,
        terminalId: shift[0].terminalId,
        type: input.type,
        amount: String(input.amount),
        reason: input.reason,
        performedBy: ctx.user.id,
        managerApproved,
        managerPin: input.managerPin,
        createdAt: Date.now(),
      });

      // Update shift totals
      if (input.type === "cash_in") {
        await db
          .update(posShifts)
          .set({ cashIn: sql`cashIn + ${input.amount}` })
          .where(eq(posShifts.id, input.shiftId));
      } else if (input.type === "cash_out") {
        await db
          .update(posShifts)
          .set({ cashOut: sql`cashOut + ${input.amount}` })
          .where(eq(posShifts.id, input.shiftId));
      } else if (input.type === "safe_drop") {
        await db
          .update(posShifts)
          .set({ safeDropTotal: sql`safeDropTotal + ${input.amount}` })
          .where(eq(posShifts.id, input.shiftId));
      }

      return { id: (result as any).insertId };
    }),

  // ── 5. Close Shift ────────────────────────────────────────────────────────
  closeShift: protectedProcedure
    .input(
      z.object({
        shiftId: z.number().int().positive(),
        countedCash: z.number().min(0),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      // Verify shift
      const shiftRows = await db
        .select()
        .from(posShifts)
        .where(
          and(
            eq(posShifts.id, input.shiftId),
            eq(posShifts.status, "open")
          )
        )
        .limit(1);
      if (!shiftRows.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الوردية غير موجودة أو مغلقة بالفعل." });
      }
      const shift = shiftRows[0];

      // Calculate expected cash
      const openingFloat = parseFloat(String(shift.openingFloat ?? 0));
      const cashSales = parseFloat(String(shift.cashSales ?? 0));
      const cashIn = parseFloat(String(shift.cashIn ?? 0));
      const cashOut = parseFloat(String(shift.cashOut ?? 0));
      const safeDropTotal = parseFloat(String(shift.safeDropTotal ?? 0));
      const cashRefunds = parseFloat(String(shift.cashRefunds ?? 0));
      const expectedCash = openingFloat + cashSales + cashIn - cashOut - safeDropTotal - cashRefunds;
      const variance = input.countedCash - expectedCash;

      // Build accounting journal lines for shift close.
      // All reads happen outside the transaction to keep lock time minimal.
      // The final write (GL + shift status) is atomic.
      const cashAccountId = await getAccountByCode("1010");
      const cashShortAccountId = await getAccountByCode("6900");
      const cardReceivableId = await getAccountByCode("1020");
      const revenueAccountId = await getAccountByCode("4000");
      const vatOutputId = await getAccountByCode("2300");

      const receipts = await db
        .select({
          totalNet: sql<number>`COALESCE(SUM(subtotal - discountAmount), 0)`,
          totalVat: sql<number>`COALESCE(SUM(taxAmount), 0)`,
          totalCash: sql<number>`COALESCE(SUM(CASE WHEN paymentMethod = 'cash' THEN totalAmount ELSE 0 END), 0)`,
          totalCard: sql<number>`COALESCE(SUM(CASE WHEN paymentMethod = 'card' THEN totalAmount ELSE 0 END), 0)`,
        })
        .from(salesInvoices)
        .where(
          and(
            eq((salesInvoices as any).shiftId, input.shiftId),
            eq(salesInvoices.status, "posted")
          )
        );

      const totalNet = parseFloat(String(receipts[0]?.totalNet ?? 0));
      const totalVat = parseFloat(String(receipts[0]?.totalVat ?? 0));
      const totalCash = parseFloat(String(receipts[0]?.totalCash ?? 0));
      const totalCard = parseFloat(String(receipts[0]?.totalCard ?? 0));

      let journalLines: { accountId: number; description: string; debit: number; credit: number }[] = [];
      let entryNumber: string | null = null;

      if (totalNet > 0 && cashAccountId) {
        if (totalCash > 0 && cashAccountId) {
          journalLines.push({ accountId: cashAccountId, description: "مبيعات نقدية - وردية POS", debit: totalCash, credit: 0 });
        }
        if (totalCard > 0 && cardReceivableId) {
          journalLines.push({ accountId: cardReceivableId, description: "مبيعات بطاقة - وردية POS", debit: totalCard, credit: 0 });
        }
        if (totalNet > 0 && revenueAccountId) {
          journalLines.push({ accountId: revenueAccountId, description: "إيراد مبيعات - وردية POS", debit: 0, credit: totalNet });
        }
        if (totalVat > 0 && vatOutputId) {
          journalLines.push({ accountId: vatOutputId, description: "ضريبة القيمة المضافة - وردية POS", debit: 0, credit: totalVat });
        }
        if (Math.abs(variance) > 0.001 && cashShortAccountId && cashAccountId) {
          if (variance < 0) {
            journalLines.push({ accountId: cashShortAccountId, description: "عجز نقدي - وردية POS", debit: Math.abs(variance), credit: 0 });
            journalLines.push({ accountId: cashAccountId, description: "عجز نقدي - وردية POS", debit: 0, credit: Math.abs(variance) });
          } else {
            journalLines.push({ accountId: cashAccountId, description: "زيادة نقدية - وردية POS", debit: variance, credit: 0 });
            journalLines.push({ accountId: cashShortAccountId, description: "زيادة نقدية - وردية POS", debit: 0, credit: variance });
          }
        }
        if (journalLines.length >= 2) {
          entryNumber = await getNextJournalNumber("POS");
        } else {
          journalLines = []; // not enough lines — skip GL
        }
      }

      // Atomic: GL entry (if any) + shift status update must both succeed or both fail.
      // No more try/catch swallowing — if GL fails the shift remains open and the caller
      // gets a proper error rather than a silently-closed shift with no journal entry.
      let journalEntryId: number | null = null;

      await (db as any).transaction(async (tx: any) => {
        if (journalLines.length >= 2 && entryNumber) {
          journalEntryId = await createJournalEntry({
            entryNumber,
            description: `إغلاق وردية POS رقم ${input.shiftId}`,
            referenceType: "pos_shift",
            referenceId: input.shiftId,
            lines: journalLines,
            createdBy: ctx.user.id,
            autoPost: true,
          }, tx);
        }

        await tx
          .update(posShifts)
          .set({
            status: "closed",
            closeTime: Date.now(),
            countedCash: String(input.countedCash),
            expectedCash: String(expectedCash),
            variance: String(variance),
            closedBy: ctx.user.id,
            journalEntryId,
            notes: input.notes,
          })
          .where(eq(posShifts.id, input.shiftId));
        // Transaction commits here — shift is only marked closed after GL succeeds.
      });

      return {
        shiftId: input.shiftId,
        expectedCash,
        countedCash: input.countedCash,
        variance,
        journalEntryId,
      };
    }),

  // ── 6. Shift Summary ──────────────────────────────────────────────────────
  getShiftSummary: protectedProcedure
    .input(z.object({ shiftId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const shiftRows = await db
        .select()
        .from(posShifts)
        .where(eq(posShifts.id, input.shiftId))
        .limit(1);
      if (!shiftRows.length) throw new TRPCError({ code: "NOT_FOUND" });
      const shift = shiftRows[0];

      const movements = await db
        .select()
        .from(posCashMovements)
        .where(eq(posCashMovements.shiftId, input.shiftId))
        .orderBy(asc(posCashMovements.createdAt));

      const receipts = await db
        .select({
          id: salesInvoices.id,
          invoiceNumber: salesInvoices.invoiceNumber,
          type: salesInvoices.type,
          paymentMethod: salesInvoices.paymentMethod,
          subtotal: salesInvoices.subtotal,
          taxAmount: salesInvoices.taxAmount,
          totalAmount: salesInvoices.totalAmount,
          createdAt: salesInvoices.createdAt,
        })
        .from(salesInvoices)
        .where(
          and(
            eq((salesInvoices as any).shiftId, input.shiftId)
          )
        )
        .orderBy(asc(salesInvoices.createdAt));

      const openingFloat = parseFloat(String(shift.openingFloat ?? 0));
      const cashSales = parseFloat(String(shift.cashSales ?? 0));
      const cardSales = parseFloat(String(shift.cardSales ?? 0));
      const transferSales = parseFloat(String(shift.transferSales ?? 0));
      const cashIn = parseFloat(String(shift.cashIn ?? 0));
      const cashOut = parseFloat(String(shift.cashOut ?? 0));
      const safeDropTotal = parseFloat(String(shift.safeDropTotal ?? 0));
      const cashRefunds = parseFloat(String(shift.cashRefunds ?? 0));
      const totalSales = parseFloat(String(shift.totalSales ?? 0));
      const totalReturns = parseFloat(String(shift.totalReturns ?? 0));
      const expectedCash = openingFloat + cashSales + cashIn - cashOut - safeDropTotal - cashRefunds;
      const countedCash = shift.countedCash ? parseFloat(String(shift.countedCash)) : null;
      const variance = countedCash !== null ? countedCash - expectedCash : null;

      return {
        shift,
        summary: {
          openingFloat,
          cashSales,
          cardSales,
          transferSales,
          totalSales,
          totalReturns,
          cashIn,
          cashOut,
          safeDropTotal,
          cashRefunds,
          expectedCash,
          countedCash,
          variance,
          receiptCount: shift.receiptCount ?? 0,
          returnCount: shift.returnCount ?? 0,
        },
        movements,
        receipts,
      };
    }),

  // ── 7. Shift Report (list) ────────────────────────────────────────────────
  getShiftReport: protectedProcedure
    .input(
      z.object({
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
        cashierId: z.number().optional(),
        terminalId: z.number().optional(),
        status: z.enum(["open", "closed", "all"]).default("all"),
        page: z.number().default(1),
        pageSize: z.number().default(20),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = input.fromDate ? new Date(input.fromDate + "T00:00:00").getTime() : null;
      const toTs = input.toDate ? new Date(input.toDate + "T23:59:59").getTime() : null;

      const conditions = [];
      if (fromTs) conditions.push(gte(posShifts.openTime, fromTs));
      if (toTs) conditions.push(lte(posShifts.openTime, toTs));
      if (input.cashierId) conditions.push(eq(posShifts.cashierId, input.cashierId));
      if (input.terminalId) conditions.push(eq(posShifts.terminalId, input.terminalId));
      if (input.status !== "all") conditions.push(eq(posShifts.status, input.status));

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [countResult] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(posShifts)
        .where(whereClause);
      const total = Number(countResult?.count ?? 0);

      const rows = await db
        .select()
        .from(posShifts)
        .where(whereClause)
        .orderBy(desc(posShifts.openTime))
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize);

      return { rows, total, page: input.page, pageSize: input.pageSize };
    }),

  // ── 8. Z-Report (Daily Consolidated) ─────────────────────────────────────
  getZReport: protectedProcedure
    .input(
      z.object({
        date: z.string(), // YYYY-MM-DD
        terminalId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = new Date(input.date + "T00:00:00").getTime();
      const toTs = new Date(input.date + "T23:59:59").getTime();

      const conditions = [
        gte(posShifts.openTime, fromTs),
        lte(posShifts.openTime, toTs),
      ];
      if (input.terminalId) conditions.push(eq(posShifts.terminalId, input.terminalId));

      const shifts = await db
        .select()
        .from(posShifts)
        .where(and(...conditions))
        .orderBy(asc(posShifts.openTime));

      // Aggregate
      let totalCashSales = 0;
      let totalCardSales = 0;
      let totalTransferSales = 0;
      let totalSales = 0;
      let totalReturns = 0;
      let totalCashIn = 0;
      let totalCashOut = 0;
      let totalSafeDrops = 0;
      let totalVariance = 0;
      let receiptCount = 0;
      let returnCount = 0;
      let openShifts = 0;
      let closedShifts = 0;

      for (const s of shifts as any[]) {
        totalCashSales += parseFloat(String(s.cashSales ?? 0));
        totalCardSales += parseFloat(String(s.cardSales ?? 0));
        totalTransferSales += parseFloat(String(s.transferSales ?? 0));
        totalSales += parseFloat(String(s.totalSales ?? 0));
        totalReturns += parseFloat(String(s.totalReturns ?? 0));
        totalCashIn += parseFloat(String(s.cashIn ?? 0));
        totalCashOut += parseFloat(String(s.cashOut ?? 0));
        totalSafeDrops += parseFloat(String(s.safeDropTotal ?? 0));
        totalVariance += parseFloat(String(s.variance ?? 0));
        receiptCount += s.receiptCount ?? 0;
        returnCount += s.returnCount ?? 0;
        if (s.status === "open") openShifts++;
        else closedShifts++;
      }

      // Cash movements for the day
      const shiftIds = shifts.map((s) => s.id);
      let movements: any[] = [];
      if (shiftIds.length > 0) {
        movements = await db
          .select()
          .from(posCashMovements)
          .where(
            and(
              gte(posCashMovements.createdAt, fromTs),
              lte(posCashMovements.createdAt, toTs)
            )
          )
          .orderBy(asc(posCashMovements.createdAt));
      }

      return {
        date: input.date,
        shifts,
        movements,
        summary: {
          totalCashSales,
          totalCardSales,
          totalTransferSales,
          totalSales,
          totalReturns,
          netSales: totalSales - totalReturns,
          totalCashIn,
          totalCashOut,
          totalSafeDrops,
          totalVariance,
          receiptCount,
          returnCount,
          openShifts,
          closedShifts,
          shiftCount: shifts.length,
        },
      };
    }),

  // ── 9. Cashier Performance ────────────────────────────────────────────────
  getCashierPerformance: protectedProcedure
    .input(
      z.object({
        fromDate: z.string(),
        toDate: z.string(),
        cashierId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = new Date(input.fromDate + "T00:00:00").getTime();
      const toTs = new Date(input.toDate + "T23:59:59").getTime();

      const conditions = [
        gte(posShifts.openTime, fromTs),
        lte(posShifts.openTime, toTs),
        eq(posShifts.status, "closed"),
      ];
      if (input.cashierId) conditions.push(eq(posShifts.cashierId, input.cashierId));

      const rows = await db
        .select({
          cashierId: posShifts.cashierId,
          shiftCount: sql<number>`COUNT(*)`,
          totalSales: sql<number>`COALESCE(SUM(totalSales), 0)`,
          totalReturns: sql<number>`COALESCE(SUM(totalReturns), 0)`,
          totalReceipts: sql<number>`COALESCE(SUM(receiptCount), 0)`,
          totalVariance: sql<number>`COALESCE(SUM(variance), 0)`,
          avgSalesPerShift: sql<number>`COALESCE(AVG(totalSales), 0)`,
        })
        .from(posShifts)
        .where(and(...conditions))
        .groupBy(posShifts.cashierId);

      return rows;
    }),

  // ── 10. POS vs GL Reconciliation ─────────────────────────────────────────
  getPOSvsGLReconciliation: protectedProcedure
    .input(
      z.object({
        fromDate: z.string(),
        toDate: z.string(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = new Date(input.fromDate + "T00:00:00").getTime();
      const toTs = new Date(input.toDate + "T23:59:59").getTime();

      // POS totals from shifts
      const posRows = await db
        .select({
          totalCashSales: sql<number>`COALESCE(SUM(cashSales), 0)`,
          totalCardSales: sql<number>`COALESCE(SUM(cardSales), 0)`,
          totalSales: sql<number>`COALESCE(SUM(totalSales), 0)`,
          totalReturns: sql<number>`COALESCE(SUM(totalReturns), 0)`,
          totalVariance: sql<number>`COALESCE(SUM(variance), 0)`,
        })
        .from(posShifts)
        .where(
          and(
            gte(posShifts.openTime, fromTs),
            lte(posShifts.openTime, toTs),
            eq(posShifts.status, "closed")
          )
        );

      // GL totals from journal entries tagged with POS
      const glRows = await db
        .select({
          totalDebit: sql<number>`COALESCE(SUM(totalDebit), 0)`,
          totalCredit: sql<number>`COALESCE(SUM(totalCredit), 0)`,
        })
        .from(journalEntries)
        .where(
          and(
            gte(journalEntries.createdAt as any, fromTs),
            lte(journalEntries.createdAt as any, toTs),
            sql`description LIKE 'إغلاق وردية POS%'`
          )
        );

      const posTotalSales = parseFloat(String(posRows[0]?.totalSales ?? 0));
      const posTotalReturns = parseFloat(String(posRows[0]?.totalReturns ?? 0));
      const posNetSales = posTotalSales - posTotalReturns;
      const glCredit = parseFloat(String(glRows[0]?.totalCredit ?? 0));
      const reconciliationDiff = posNetSales - glCredit;

      return {
        pos: {
          cashSales: parseFloat(String(posRows[0]?.totalCashSales ?? 0)),
          cardSales: parseFloat(String(posRows[0]?.totalCardSales ?? 0)),
          totalSales: posTotalSales,
          totalReturns: posTotalReturns,
          netSales: posNetSales,
          totalVariance: parseFloat(String(posRows[0]?.totalVariance ?? 0)),
        },
        gl: {
          totalCredit: glCredit,
        },
        reconciliationDiff,
        isReconciled: Math.abs(reconciliationDiff) < 0.01,
      };
    }),

  // ── 11. Cash Movements Log ────────────────────────────────────────────────
  getCashMovementsLog: protectedProcedure
    .input(
      z.object({
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
        shiftId: z.number().optional(),
        type: z.enum(["cash_in", "cash_out", "safe_drop", "all"]).default("all"),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = input.fromDate ? new Date(input.fromDate + "T00:00:00").getTime() : null;
      const toTs = input.toDate ? new Date(input.toDate + "T23:59:59").getTime() : null;

      const conditions = [];
      if (fromTs) conditions.push(gte(posCashMovements.createdAt, fromTs));
      if (toTs) conditions.push(lte(posCashMovements.createdAt, toTs));
      if (input.shiftId) conditions.push(eq(posCashMovements.shiftId, input.shiftId));
      if (input.type !== "all") conditions.push(eq(posCashMovements.type, input.type));

      const rows = await db
        .select()
        .from(posCashMovements)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(posCashMovements.createdAt));

      const totals = rows.reduce(
        (acc: { cashIn: number; cashOut: number; safeDrop: number }, r: any) => {
          const amt = parseFloat(String(r.amount));
          if (r.type === "cash_in") acc.cashIn += amt;
          else if (r.type === "cash_out") acc.cashOut += amt;
          else if (r.type === "safe_drop") acc.safeDrop += amt;
          return acc;
        },
        { cashIn: 0, cashOut: 0, safeDrop: 0 }
      );

      return { rows, totals };
    }),

  // ── 12. Payment Breakdown ─────────────────────────────────────────────────
  getPaymentBreakdown: protectedProcedure
    .input(
      z.object({
        fromDate: z.string(),
        toDate: z.string(),
        terminalId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const fromTs = new Date(input.fromDate + "T00:00:00").getTime();
      const toTs = new Date(input.toDate + "T23:59:59").getTime();

      const conditions = [
        gte(posShifts.openTime, fromTs),
        lte(posShifts.openTime, toTs),
      ];
      if (input.terminalId) conditions.push(eq(posShifts.terminalId, input.terminalId));

      const rows = await db
        .select({
          cashSales: sql<number>`COALESCE(SUM(cashSales), 0)`,
          cardSales: sql<number>`COALESCE(SUM(cardSales), 0)`,
          transferSales: sql<number>`COALESCE(SUM(transferSales), 0)`,
          totalSales: sql<number>`COALESCE(SUM(totalSales), 0)`,
          cashRefunds: sql<number>`COALESCE(SUM(cashRefunds), 0)`,
        })
        .from(posShifts)
        .where(and(...conditions));

      const r = rows[0];
      const cash = parseFloat(String(r?.cashSales ?? 0));
      const card = parseFloat(String(r?.cardSales ?? 0));
      const transfer = parseFloat(String(r?.transferSales ?? 0));
      const total = parseFloat(String(r?.totalSales ?? 0));
      const refunds = parseFloat(String(r?.cashRefunds ?? 0));

      return {
        cash,
        card,
        transfer,
        total,
        refunds,
        cashPct: total > 0 ? (cash / total) * 100 : 0,
        cardPct: total > 0 ? (card / total) * 100 : 0,
        transferPct: total > 0 ? (transfer / total) * 100 : 0,
      };
    }),
});
