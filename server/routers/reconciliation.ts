/**
 * Reconciliation & Data Integrity Router
 */
import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import {
  runFullReconciliation,
  reconcileAR,
  reconcileAP,
  reconcileInventory,
  reconcileVAT,
  reconcileProfit,
  getTrialBalance,
  checkDataIntegrity,
} from "../lib/reconciliation-engine";

export const reconciliationRouter = router({

  // Full reconciliation suite
  runFull: protectedProcedure
    .input(z.object({
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      return runFullReconciliation(input.fromDate, input.toDate);
    }),

  // Individual checks
  ar: protectedProcedure.query(async () => reconcileAR()),
  ap: protectedProcedure.query(async () => reconcileAP()),
  inventory: protectedProcedure.query(async () => reconcileInventory()),

  vat: protectedProcedure
    .input(z.object({
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => reconcileVAT(input.fromDate, input.toDate)),

  profit: protectedProcedure
    .input(z.object({
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => reconcileProfit(input.fromDate, input.toDate)),

  trialBalance: protectedProcedure
    .input(z.object({ asOfDate: z.string().optional() }))
    .query(async ({ input }) => getTrialBalance(input.asOfDate)),

  // Data integrity checks
  integrity: protectedProcedure.query(async () => checkDataIntegrity()),
});
