/**
 * REVERSALS ROUTER
 * Enterprise Tier-1 — Immutable Accounting Reversal Procedures
 *
 * All reversal operations:
 *  - Keep original document intact
 *  - Create counter-document with audit link
 *  - Generate balanced reversal journal entry
 *  - Log to audit trail
 */

import { protectedProcedure, router } from "../_core/trpc";
import { z } from "zod";
import {
  reverseSalesInvoice,
  reversePurchaseInvoice,
  reversePayment,
  reverseJournalEntry,
} from "../lib/reversal-engine";
// Phase 2C: Import guards — they were defined in immutable-guard.ts but
// never called from this router, allowing double-reversals and reversal of
// already-cancelled documents.
import {
  guardSalesInvoiceImmutable,
  guardPurchaseInvoiceImmutable,
  guardPaymentImmutable,
  guardJournalEntryImmutable,
} from "../lib/immutable-guard";

export const reversalsRouter = router({
  /**
   * Reverse a posted sales invoice.
   * Creates a credit note that exactly cancels the original.
   */
  reverseSalesInvoice: protectedProcedure
    .input(
      z.object({
        invoiceId: z.number().int().positive(),
        reason: z.string().min(5, "يجب ذكر سبب العكس (5 أحرف على الأقل)"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Phase 2C: Guard before reversal engine — prevents double-reversal.
      // The reversal engine has its own status check but the guard provides
      // consistent FORBIDDEN error codes and central auditability.
      await guardSalesInvoiceImmutable(input.invoiceId, "update");
      const userId = ctx.user?.id;
      const userName = ctx.user?.name ?? undefined;
      return reverseSalesInvoice(input.invoiceId, input.reason, userId, userName);
    }),

  /**
   * Reverse a posted purchase invoice.
   */
  reversePurchaseInvoice: protectedProcedure
    .input(
      z.object({
        invoiceId: z.number().int().positive(),
        reason: z.string().min(5, "يجب ذكر سبب العكس"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Phase 2C: Guard before reversal engine call.
      await guardPurchaseInvoiceImmutable(input.invoiceId, "update");
      const userId = ctx.user?.id;
      const userName = ctx.user?.name ?? undefined;
      return reversePurchaseInvoice(input.invoiceId, input.reason, userId, userName);
    }),

  /**
   * Reverse a posted payment.
   */
  reversePayment: protectedProcedure
    .input(
      z.object({
        paymentId: z.number().int().positive(),
        reason: z.string().min(5, "يجب ذكر سبب العكس"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Phase 2C: Guard before reversal engine call — prevents reversing
      // an already-cancelled payment, which would create phantom GL entries.
      await guardPaymentImmutable(input.paymentId, "update");
      const userId = ctx.user?.id;
      const userName = ctx.user?.name ?? undefined;
      return reversePayment(input.paymentId, input.reason, userId, userName);
    }),

  /**
   * Reverse a posted journal entry (manual entries only).
   */
  reverseJournalEntry: protectedProcedure
    .input(
      z.object({
        entryId: z.number().int().positive(),
        reason: z.string().min(5, "يجب ذكر سبب العكس"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Phase 2C: Guard — prevents reversing an already-reversed entry,
      // which would create an un-cancelled debit/credit pair in the GL.
      await guardJournalEntryImmutable(input.entryId, "update");
      const userId = ctx.user?.id;
      const userName = ctx.user?.name ?? undefined;
      return reverseJournalEntry(input.entryId, input.reason, userId, userName);
    }),
});
