import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { payments, paymentAllocations, customers } from "../../drizzle/schema";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { postPaymentJournalEntry, allocatePaymentFIFO, writeAuditLog } from "../accounting-engine";
import { TRPCError } from "@trpc/server";

export const paymentsRouter = router({
  // ── List ────────────────────────────────────────────────────────────────────
  list: protectedProcedure
    .input(z.object({
      type: z.enum(["customer_receipt", "supplier_payment", "expense"]).optional(),
      partyId: z.number().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;

      const result = await db.execute(sql`
        SELECT p.*,
          CASE WHEN p.partyType = 'customer' THEN c.nameAr
               WHEN p.partyType = 'supplier' THEN s.nameAr
               ELSE NULL END as partyName
        FROM payments p
        LEFT JOIN customers c ON p.partyType = 'customer' AND p.partyId = c.id
        LEFT JOIN suppliers s ON p.partyType = 'supplier' AND p.partyId = s.id
        WHERE 1=1
        ${input.type ? sql`AND p.type = ${input.type}` : sql``}
        ${input.partyId ? sql`AND p.partyId = ${input.partyId}` : sql``}
        ORDER BY p.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      return {
        data: (result as unknown as any[]).map(r => ({
          ...r,
          amount: Number(r.amount),
          creditBalance: Number(r.creditBalance || 0),
        })),
        total: 0,
      };
    }),

  // ── Get By ID ───────────────────────────────────────────────────────────────
  getById: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const [paymentRow] = await db.execute(sql`
      SELECT p.*,
        CASE WHEN p.partyType = 'customer' THEN c.nameAr ELSE NULL END as partyName
      FROM payments p
      LEFT JOIN customers c ON p.partyType = 'customer' AND p.partyId = c.id
      WHERE p.id = ${input}
    `);
    const payment = (paymentRow as unknown as any[])[0];
    if (!payment) return null;

    const [allocsRaw] = await db.execute(sql`
      SELECT pa.*, si.invoiceNumber, si.invoiceDate, si.totalAmount
      FROM payment_allocations pa
      LEFT JOIN sales_invoices si ON pa.invoiceType = 'sales' AND pa.invoiceId = si.id
      WHERE pa.paymentId = ${input}
      ORDER BY pa.allocatedAt ASC
    `);
    const allocations = (allocsRaw as unknown as any[]).map(r => ({
      ...r,
      allocatedAmount: Number(r.allocatedAmount),
      totalAmount: Number(r.totalAmount || 0),
    }));

    return {
      ...payment,
      amount: Number(payment.amount),
      creditBalance: Number(payment.creditBalance || 0),
      allocations,
    };
  }),

  // ── Create Receipt Voucher ───────────────────────────────────────────────────
  create: protectedProcedure
    .input(z.object({
      type: z.enum(["customer_receipt", "supplier_payment", "expense"]),
      partyType: z.enum(["customer", "supplier"]).optional(),
      partyId: z.number().optional(),
      amount: z.number().positive(),
      paymentMethod: z.enum(["cash", "bank", "card", "cheque", "transfer"]),
      paymentDate: z.date().optional(),
      referenceNumber: z.string().optional(),
      bankName: z.string().optional(),
      chequeNumber: z.string().optional(),
      notes: z.string().optional(),
      // Multi-payment support
      multiPayments: z.array(z.object({
        method: z.enum(["cash", "bank", "card", "cheque", "transfer"]),
        amount: z.number().positive(),
        reference: z.string().optional(),
      })).optional(),
      // Allocation mode
      autoAllocate: z.boolean().default(true),
      allocations: z.array(z.object({
        invoiceType: z.enum(["sales", "purchase"]),
        invoiceId: z.number(),
        allocatedAmount: z.number().positive(),
      })).optional(),
      supervisorPin: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // ── Security: blockCustomer check ────────────────────────────────────────
      if (input.partyType === "customer" && input.partyId) {
        const [custRow] = await db.select().from(customers).where(eq(customers.id, input.partyId)).limit(1);
        if (custRow?.blockCustomer) {
          // Allow with supervisor PIN
          if (!input.supervisorPin) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "العميل محظور. يلزم رمز المشرف للمتابعة.",
            });
          }
          const [pinRow] = await db.execute(sql`SELECT value FROM settings WHERE key = 'supervisor_pin' LIMIT 1`);
          const storedPin = (pinRow as unknown as any[])[0]?.value;
          if (storedPin && input.supervisorPin !== storedPin) {
            throw new TRPCError({ code: "FORBIDDEN", message: "رمز المشرف غير صحيح" });
          }
        }
      }

      // ── Validate manual allocations: no over-allocation ──────────────────────
      if (input.allocations && input.allocations.length > 0) {
        let totalAllocated = input.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
        if (totalAllocated > input.amount + 0.001) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `إجمالي التخصيص (${totalAllocated.toFixed(2)}) يتجاوز مبلغ السند (${input.amount.toFixed(2)})`,
          });
        }
        // Validate each invoice remaining amount
        for (const alloc of input.allocations) {
          const [invRow] = await db.execute(sql`
            SELECT remainingAmount FROM sales_invoices WHERE id = ${alloc.invoiceId}
          `);
          const remaining = Number((invRow as unknown as any[])[0]?.remainingAmount || 0);
          if (alloc.allocatedAmount > remaining + 0.001) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `مبلغ التخصيص (${alloc.allocatedAmount.toFixed(2)}) يتجاوز المبلغ المتبقي للفاتورة (${remaining.toFixed(2)})`,
            });
          }
        }
      }

      // ── Generate payment number ──────────────────────────────────────────────
      const [numResult] = await db.execute(sql`SELECT COUNT(*) + 1 as nextNum FROM payments`);
      const nextNum = Number((numResult as unknown as any[])[0]?.nextNum || 1);
      const paymentNumber = `PAY-${String(nextNum).padStart(6, "0")}`;

      // Phase 3 P3: Wrap all payment writes in a transaction.  Validation
      // (blockCustomer, manual allocation checks) runs before the transaction
      // to avoid holding locks during read-only checks.
      let paymentId!: number;
      let remainingCredit = 0;

      await (db as any).transaction(async (tx: any) => {
        const result = await tx.insert(payments).values({
          paymentNumber,
          type: input.type,
          partyType: input.partyType,
          partyId: input.partyId,
          amount: String(input.amount),
          paymentMethod: input.paymentMethod,
          paymentDate: input.paymentDate || new Date(),
          referenceNumber: input.referenceNumber,
          bankName: input.bankName,
          chequeNumber: input.chequeNumber,
          notes: input.notes,
          status: "posted",
          createdBy: ctx.user?.id,
          postedAt: new Date(),
          multiPayments: input.multiPayments ? JSON.stringify(input.multiPayments) : null,
          creditBalance: "0",
        });

        paymentId = (result as any).insertId;

        // ── FIFO / Manual Allocation ─────────────────────────────────────────
        if (input.partyId && input.partyType) {
          if (input.allocations && input.allocations.length > 0) {
            for (const alloc of input.allocations) {
              await tx.insert(paymentAllocations).values({
                paymentId,
                invoiceType: alloc.invoiceType,
                invoiceId: alloc.invoiceId,
                allocatedAmount: String(alloc.allocatedAmount),
                allocationMode: "manual",
                allocatedBy: ctx.user?.id,
              });
              const table = alloc.invoiceType === "sales" ? "sales_invoices" : "purchase_invoices";
              await tx.execute(sql`
                UPDATE ${sql.raw(table)}
                SET paidAmount = paidAmount + ${alloc.allocatedAmount},
                    remainingAmount = remainingAmount - ${alloc.allocatedAmount},
                    status = CASE
                      WHEN remainingAmount - ${alloc.allocatedAmount} <= 0.001 THEN 'paid'
                      WHEN paidAmount + ${alloc.allocatedAmount} > 0 THEN 'partial'
                      ELSE status
                    END
                WHERE id = ${alloc.invoiceId}
              `);
            }
            const totalAllocated = input.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
            remainingCredit = Math.max(0, input.amount - totalAllocated);
          } else if (input.autoAllocate) {
            try {
              const fifoResult = await allocatePaymentFIFO(
                input.partyType,
                input.partyId,
                input.amount,
                paymentId,
                tx
              );
              remainingCredit = fifoResult.remainingCredit || 0;
            } catch (fifoErr) {
              console.error("[FIFO] Auto-allocation failed:", fifoErr);
              remainingCredit = input.amount;
            }
          } else {
            remainingCredit = input.amount;
          }

          if (remainingCredit > 0.001 && input.partyType === "customer") {
            await tx.execute(sql`
              UPDATE customers SET creditBalance = creditBalance + ${remainingCredit} WHERE id = ${input.partyId}
            `);
            await tx.execute(sql`
              UPDATE payments SET creditBalance = ${remainingCredit} WHERE id = ${paymentId}
            `);
          }
        }

        // ── Update party balance ──────────────────────────────────────────────
        if (input.partyId && input.partyType) {
          if (input.partyType === "customer") {
            await tx.execute(sql`UPDATE customers SET balance = balance - ${input.amount} WHERE id = ${input.partyId}`);
          } else {
            await tx.execute(sql`UPDATE suppliers SET balance = balance - ${input.amount} WHERE id = ${input.partyId}`);
          }
        }

        // ── Journal Entry (inside transaction) ────────────────────────────────
        if (input.partyId && input.partyType) {
          await postPaymentJournalEntry({
            paymentId,
            paymentNumber,
            partyType: input.partyType,
            partyId: input.partyId,
            amount: input.amount,
            paymentMethod: input.paymentMethod,
            createdBy: ctx.user?.id,
          });
        }
        // Transaction commits here.
      });

      // ── Audit Log ────────────────────────────────────────────────────────────
      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: input.type === "customer_receipt" ? "CUSTOMER_RECEIPT" : "SUPPLIER_PAYMENT",
        tableName: "payments",
        recordId: paymentId,
        newValues: { paymentNumber, amount: input.amount, partyId: input.partyId, remainingCredit },
      }).catch(() => {});

      return { id: paymentId, paymentNumber, creditBalance: remainingCredit };
    }),

  // ── Get Unpaid Invoices ──────────────────────────────────────────────────────
  getUnpaidInvoices: protectedProcedure
    .input(z.object({
      partyType: z.enum(["customer", "supplier"]),
      partyId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      if (input.partyType === "customer") {
        const result = await db.execute(sql`
          SELECT id, invoiceNumber, invoiceDate, totalAmount, paidAmount, remainingAmount, status,
            DATEDIFF(NOW(), invoiceDate) as daysOld
          FROM sales_invoices
          WHERE customerId = ${input.partyId} AND status IN ('posted', 'partial') AND type = 'sale'
          ORDER BY invoiceDate ASC
        `);
        return (result as unknown as any[]).map(r => ({
          ...r,
          totalAmount: Number(r.totalAmount),
          paidAmount: Number(r.paidAmount),
          remainingAmount: Number(r.remainingAmount),
          daysOld: Number(r.daysOld),
        }));
      } else {
        const result = await db.execute(sql`
          SELECT id, invoiceNumber, invoiceDate, totalAmount, paidAmount, remainingAmount, status
          FROM purchase_invoices
          WHERE supplierId = ${input.partyId} AND status IN ('posted', 'partial')
          ORDER BY invoiceDate ASC
        `);
        return (result as unknown as any[]).map(r => ({
          ...r,
          totalAmount: Number(r.totalAmount),
          paidAmount: Number(r.paidAmount),
          remainingAmount: Number(r.remainingAmount),
        }));
      }
    }),

  // ── Get Allocations for a Payment ───────────────────────────────────────────
  getAllocations: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const result = await db.execute(sql`
      SELECT pa.*, si.invoiceNumber, si.invoiceDate, si.totalAmount
      FROM payment_allocations pa
      LEFT JOIN sales_invoices si ON pa.invoiceType = 'sales' AND pa.invoiceId = si.id
      WHERE pa.paymentId = ${input}
      ORDER BY pa.allocatedAt ASC
    `);
    return (result as unknown as any[]).map(r => ({
      ...r,
      allocatedAmount: Number(r.allocatedAmount),
      totalAmount: Number(r.totalAmount || 0),
    }));
  }),

  // ── Get Customer Outstanding Balance ────────────────────────────────────────
  getCustomerOutstanding: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const [result] = await db.execute(sql`
      SELECT
        COALESCE(SUM(remainingAmount), 0) as totalOutstanding,
        COUNT(*) as unpaidCount
      FROM sales_invoices
      WHERE customerId = ${input} AND status IN ('posted', 'partial') AND type = 'sale'
    `);
    const row = (result as unknown as any[])[0] || {};
    const [custRow] = await db.select().from(customers).where(eq(customers.id, input)).limit(1);
    return {
      totalOutstanding: Number(row.totalOutstanding || 0),
      unpaidCount: Number(row.unpaidCount || 0),
      creditBalance: Number(custRow?.creditBalance || 0),
      creditLimit: Number(custRow?.creditLimit || 0),
      balance: Number(custRow?.balance || 0),
    };
  }),

  // ── Get Supplier Outstanding Balance ─────────────────────────────────────────
  getSupplierOutstanding: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const outResult = await db.execute(sql`
      SELECT
        COALESCE(SUM(remainingAmount), 0) as totalOutstanding,
        COUNT(*) as unpaidCount
      FROM purchase_invoices
      WHERE supplierId = ${input} AND status IN ('posted', 'partial') AND type = 'purchase'
    `);
    const row = ((outResult as unknown as any[][])[0] || [])[0] || {};
    const suppResult = await db.execute(sql`SELECT creditBalance, creditLimit FROM suppliers WHERE id = ${input}`);
    const supp = ((suppResult as unknown as any[][])[0] || [])[0] || {};
    return {
      totalOutstanding: Number(row.totalOutstanding || 0),
      unpaidCount: Number(row.unpaidCount || 0),
      creditBalance: Number(supp.creditBalance || 0),
      creditLimit: Number(supp.creditLimit || 0),
    };
  }),

  // ── AP Aging Report (dynamic buckets) ────────────────────────────────────────
  getAPAging: protectedProcedure
    .input(z.object({
      basedOn: z.enum(["dueDate", "invoiceDate"]).default("dueDate"),
      supplierId: z.number().optional(),
      onlyOverdue: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Get dynamic buckets
      const bucketsResult = await db.execute(sql`SELECT * FROM aging_bucket_settings ORDER BY sortOrder ASC`);
      const buckets = ((bucketsResult as unknown as any[][])[0] || []) as Array<{label: string; fromDays: number; toDays: number | null}>;
      // Get unpaid purchase invoices
      const conditions = ["pi.status IN ('posted','partial')", "pi.type = 'purchase'"];
      if (input.supplierId) conditions.push(`pi.supplierId = ${input.supplierId}`);
      const dateExpr = input.basedOn === 'dueDate' ? 'COALESCE(pi.dueDate, pi.invoiceDate)' : 'pi.invoiceDate';
      const invoicesResult = await db.execute(sql.raw(`
        SELECT
          pi.id, pi.invoiceNumber, pi.invoiceDate, pi.dueDate,
          pi.remainingAmount, pi.totalAmount,
          s.id as supplierId, s.nameAr as supplierName,
          DATEDIFF(NOW(), ${dateExpr}) as daysOverdue
        FROM purchase_invoices pi
        JOIN suppliers s ON pi.supplierId = s.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY s.nameAr, pi.invoiceDate ASC
      `));
      const invoices = ((invoicesResult as unknown as any[][])[0] || []) as any[];
      // Filter onlyOverdue
      const filtered = input.onlyOverdue ? invoices.filter(i => Number(i.daysOverdue) > 0) : invoices;
      // Group by supplier
      const supplierMap = new Map<number, any>();
      for (const inv of filtered) {
        const suppId = Number(inv.supplierId);
        if (!supplierMap.has(suppId)) {
          supplierMap.set(suppId, {
            supplierId: suppId,
            supplierName: inv.supplierName,
            totalOutstanding: 0,
            buckets: Object.fromEntries(buckets.map(b => [b.label, 0])),
            invoices: [],
          });
        }
        const entry = supplierMap.get(suppId)!;
        const remaining = Number(inv.remainingAmount || 0);
        const days = Number(inv.daysOverdue || 0);
        entry.totalOutstanding += remaining;
        const bucket = buckets.find(b => days >= Number(b.fromDays) && (b.toDays === null || days <= Number(b.toDays)));
        if (bucket) entry.buckets[bucket.label] = (entry.buckets[bucket.label] || 0) + remaining;
        entry.invoices.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          dueDate: inv.dueDate,
          remainingAmount: remaining,
          daysOverdue: days,
          bucket: bucket?.label || 'غير محدد',
        });
      }
      const rows = Array.from(supplierMap.values());
      const totals = {
        totalOutstanding: rows.reduce((s, r) => s + r.totalOutstanding, 0),
        buckets: Object.fromEntries(buckets.map(b => [
          b.label,
          rows.reduce((s, r) => s + (r.buckets[b.label] || 0), 0),
        ])),
      };
      return { buckets: buckets.map(b => b.label), rows, totals };
    }),
});
