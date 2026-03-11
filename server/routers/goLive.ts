/**
 * Go-Live Initialization Router
 * Handles clean production start:
 * - Database cleanup (preserve master data)
 * - Opening balance entry (AR/AP/Inventory/Cash/Bank)
 * - Period locking before go-live date
 * - Balance validation and reconciliation
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  goLiveConfig,
  openingBalanceEntries,
  journalEntries,
  journalEntryLines,
  accountingPeriods,
  inventory,
  customers,
  suppliers,
  accounts,
} from "../../drizzle/schema";
import { eq, and, sql, inArray, isNull } from "drizzle-orm";

// ─── Helper: get or create go-live config ────────────────────────────────────
async function getOrCreateConfig(db: Awaited<ReturnType<typeof getDb>>) {
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
  const [existing] = await db.select().from(goLiveConfig).limit(1);
  return existing ?? null;
}

// ─── Helper: build opening balance journal entry ──────────────────────────────
async function postOpeningJournalEntry(
  db: Awaited<ReturnType<typeof getDb>>,
  goLiveId: number,
  entryType: string,
  lines: { accountId: number; debit: number; credit: number; description: string }[],
  userId: number,
  refNo: string
) {
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Opening balance journal not balanced: Dr=${totalDebit.toFixed(2)} Cr=${totalCredit.toFixed(2)}`,
    });
  }

  const entryNum = `OB-${Date.now()}-${Math.floor(Math.random()*1000)}`;
  const [je] = await db.insert(journalEntries).values({
    entryNumber: entryNum,
    entryDate: new Date(),
    referenceType: "opening_balance",
    referenceId: goLiveId,
    description: `Opening Balance - ${entryType}`,
    totalDebit: String(totalDebit),
    totalCredit: String(totalCredit),
    status: "posted",
    isAutomatic: true,
    createdBy: userId,
  });
  const jeId = (je as any).insertId;

  for (const line of lines) {
    await db.insert(journalEntryLines).values({
      entryId: jeId,
      accountId: line.accountId,
      debit: String(line.debit),
      credit: String(line.credit),
      description: line.description,
    });
  }

  return jeId;
}

// ─── Router ───────────────────────────────────────────────────────────────────
export const goLiveRouter = router({
  // 1. Get current go-live status
  getStatus: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const config = await getOrCreateConfig(db);

    // Count data to be cleaned
    const [[{ salesCount }]] = await db.execute(
      sql`SELECT COUNT(*) as salesCount FROM sales_invoices WHERE status != 'draft'`
    ) as any;
    const [[{ purchaseCount }]] = await db.execute(
      sql`SELECT COUNT(*) as purchaseCount FROM purchase_invoices WHERE status != 'draft'`
    ) as any;
    const [[{ jeCount }]] = await db.execute(
      sql`SELECT COUNT(*) as jeCount FROM journal_entries WHERE source != 'opening_balance'`
    ) as any;
    const [[{ paymentCount }]] = await db.execute(
      sql`SELECT COUNT(*) as paymentCount FROM payments`
    ) as any;

    // Count master data to preserve
    const [[{ customerCount }]] = await db.execute(
      sql`SELECT COUNT(*) as customerCount FROM customers WHERE isActive = 1`
    ) as any;
    const [[{ supplierCount }]] = await db.execute(
      sql`SELECT COUNT(*) as supplierCount FROM suppliers WHERE isActive = 1`
    ) as any;
    const [[{ productCount }]] = await db.execute(
      sql`SELECT COUNT(*) as productCount FROM products WHERE isActive = 1`
    ) as any;
    const [[{ accountCount }]] = await db.execute(
      sql`SELECT COUNT(*) as accountCount FROM accounts`
    ) as any;

    // Opening balance entries
    const openingEntries = config
      ? await db.select().from(openingBalanceEntries).where(eq(openingBalanceEntries.goLiveId, config.id))
      : [];

    return {
      config,
      dataToClean: {
        salesInvoices: Number(salesCount),
        purchaseInvoices: Number(purchaseCount),
        journalEntries: Number(jeCount),
        payments: Number(paymentCount),
      },
      masterDataToPreserve: {
        customers: Number(customerCount),
        suppliers: Number(supplierCount),
        products: Number(productCount),
        accounts: Number(accountCount),
      },
      openingEntries: openingEntries.length,
      postedEntries: openingEntries.filter((e) => e.isPosted).length,
    };
  }),

  // 2. Initialize go-live config
  initialize: protectedProcedure
    .input(
      z.object({
        goLiveDate: z.string(), // YYYY-MM-DD
        fiscalYearStart: z.string(),
        companyName: z.string().min(1),
        vatNumber: z.string().optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const existing = await getOrCreateConfig(db);
      if (existing && existing.status === "completed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Go-Live already completed. Cannot re-initialize.",
        });
      }

      if (existing) {
        await db.update(goLiveConfig).set({
          goLiveDate: new Date(input.goLiveDate),
          fiscalYearStart: new Date(input.fiscalYearStart),
          companyName: input.companyName,
          vatNumber: input.vatNumber,
          notes: input.notes,
          status: "in_progress",
          updatedAt: new Date(),
        }).where(eq(goLiveConfig.id, existing.id));
        return { id: existing.id, action: "updated" };
      } else {
        const [res] = await db.insert(goLiveConfig).values({
          goLiveDate: new Date(input.goLiveDate),
          fiscalYearStart: new Date(input.fiscalYearStart),
          companyName: input.companyName,
          vatNumber: input.vatNumber,
          notes: input.notes,
          status: "in_progress",
        });
        return { id: (res as any).insertId, action: "created" };
      }
    }),

  // 3. Clean database (remove test transactions, preserve master data)
  cleanDatabase: protectedProcedure
    .input(z.object({ goLiveId: z.number(), confirmPhrase: z.string() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
      }
      if (input.confirmPhrase !== "CONFIRM_CLEAN") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Must confirm with CONFIRM_CLEAN" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const config = await getOrCreateConfig(db);
      if (!config || config.id !== input.goLiveId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Go-Live config not found" });
      }

      const deleted: Record<string, number> = {};

      // Delete in dependency order
      // 1. Payment allocations
      const [pa] = await db.execute(sql`DELETE FROM payment_allocations WHERE 1=1`) as any;
      deleted.payment_allocations = pa.affectedRows;

      // 2. Payments
      const [pay] = await db.execute(sql`DELETE FROM payments WHERE 1=1`) as any;
      deleted.payments = pay.affectedRows;

      // 3. Sales invoice lines
      const [sil] = await db.execute(sql`DELETE FROM sales_invoice_lines WHERE 1=1`) as any;
      deleted.sales_invoice_lines = sil.affectedRows;

      // 4. Sales invoices
      const [si] = await db.execute(sql`DELETE FROM sales_invoices WHERE 1=1`) as any;
      deleted.sales_invoices = si.affectedRows;

      // 5. Purchase invoice lines
      const [pil] = await db.execute(sql`DELETE FROM purchase_invoice_lines WHERE 1=1`) as any;
      deleted.purchase_invoice_lines = pil.affectedRows;

      // 6. Purchase expense lines
      const [pel] = await db.execute(sql`DELETE FROM purchase_expense_lines WHERE 1=1`) as any;
      deleted.purchase_expense_lines = pel.affectedRows;

      // 7. Purchase invoices
      const [pi] = await db.execute(sql`DELETE FROM purchase_invoices WHERE 1=1`) as any;
      deleted.purchase_invoices = pi.affectedRows;

      // 8. Journal entry lines (non-opening)
      const [jel] = await db.execute(
        sql`DELETE jel FROM journal_entry_lines jel
            INNER JOIN journal_entries je ON je.id = jel.entryId
            WHERE je.source != 'opening_balance'`
      ) as any;
      deleted.journal_entry_lines = jel.affectedRows;

      // 9. Journal entries (non-opening)
      const [je] = await db.execute(
        sql`DELETE FROM journal_entries WHERE source != 'opening_balance'`
      ) as any;
      deleted.journal_entries = je.affectedRows;

      // 10. Inventory movements
      const [im] = await db.execute(sql`DELETE FROM inventory_movements WHERE 1=1`) as any;
      deleted.inventory_movements = im.affectedRows;

      // 11. Inventory balances (will be reset by opening balance)
      const [inv] = await db.execute(sql`DELETE FROM inventory WHERE 1=1`) as any;
      deleted.inventory = inv.affectedRows;

      // 12. POS shifts and cash movements
      const [pcm] = await db.execute(sql`DELETE FROM pos_cash_movements WHERE 1=1`) as any;
      deleted.pos_cash_movements = pcm.affectedRows;
      const [ps] = await db.execute(sql`DELETE FROM pos_shifts WHERE 1=1`) as any;
      deleted.pos_shifts = ps.affectedRows;

      // 13. Profit facts
      await db.execute(sql`DELETE FROM profit_line_facts WHERE 1=1`);
      await db.execute(sql`DELETE FROM profit_by_item_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM profit_by_customer_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM profit_by_salesrep_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM profit_by_period_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM monthly_sales_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM sales_summary_daily WHERE 1=1`);
      await db.execute(sql`DELETE FROM product_profit_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM inventory_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM customer_aging_summary WHERE 1=1`);
      await db.execute(sql`DELETE FROM department_summary WHERE 1=1`);

      // 14. Reset account balances to zero
      await db.execute(sql`UPDATE accounts SET balance = 0`);

      // 15. Reset customer/supplier balances
      await db.execute(sql`UPDATE customers SET balance = 0, creditBalance = 0`);
      await db.execute(sql`UPDATE suppliers SET balance = 0`);

      // 16. Audit logs cleanup (keep system logs)
      await db.execute(sql`DELETE FROM audit_logs WHERE entityType NOT IN ('system','user','settings')`);

      // Mark as cleaned
      await db.update(goLiveConfig).set({
        cleanedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(goLiveConfig.id, input.goLiveId));

      return { success: true, deleted };
    }),

  // 4. Add opening balance entry
  addOpeningEntry: protectedProcedure
    .input(
      z.object({
        goLiveId: z.number(),
        entryType: z.enum(["customer_ar", "supplier_ap", "inventory", "cash", "bank", "account"]),
        customerId: z.number().optional(),
        customerName: z.string().optional(),
        supplierId: z.number().optional(),
        supplierName: z.string().optional(),
        productId: z.number().optional(),
        productName: z.string().optional(),
        warehouseId: z.number().optional(),
        quantity: z.number().optional(),
        unitCost: z.number().optional(),
        accountId: z.number().optional(),
        accountName: z.string().optional(),
        amount: z.number().min(0.01),
        referenceNo: z.string().optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Validate based on type
      if (input.entryType === "customer_ar" && !input.customerId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "customerId required for customer_ar" });
      }
      if (input.entryType === "supplier_ap" && !input.supplierId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "supplierId required for supplier_ap" });
      }
      if (input.entryType === "inventory" && (!input.productId || !input.warehouseId || !input.quantity || !input.unitCost)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "productId, warehouseId, quantity, unitCost required for inventory" });
      }
      if (["cash", "bank", "account"].includes(input.entryType) && !input.accountId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "accountId required for cash/bank/account" });
      }

      const [res] = await db.insert(openingBalanceEntries).values({
        goLiveId: input.goLiveId,
        entryType: input.entryType,
        customerId: input.customerId,
        customerName: input.customerName,
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        productId: input.productId,
        productName: input.productName,
        warehouseId: input.warehouseId,
        quantity: input.quantity ? String(input.quantity) : null,
        unitCost: input.unitCost ? String(input.unitCost) : null,
        accountId: input.accountId,
        accountName: input.accountName,
        amount: String(input.amount),
        referenceNo: input.referenceNo,
        notes: input.notes,
      });

      return { id: (res as any).insertId };
    }),

  // 5. Get opening balance entries
  getOpeningEntries: protectedProcedure
    .input(z.object({ goLiveId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const entries = await db
        .select()
        .from(openingBalanceEntries)
        .where(eq(openingBalanceEntries.goLiveId, input.goLiveId))
        .orderBy(openingBalanceEntries.entryType, openingBalanceEntries.id);

      // Group by type
      const grouped = {
        customer_ar: entries.filter((e) => e.entryType === "customer_ar"),
        supplier_ap: entries.filter((e) => e.entryType === "supplier_ap"),
        inventory: entries.filter((e) => e.entryType === "inventory"),
        cash: entries.filter((e) => e.entryType === "cash"),
        bank: entries.filter((e) => e.entryType === "bank"),
        account: entries.filter((e) => e.entryType === "account"),
      };

      const totals = {
        totalAR: entries.filter((e) => e.entryType === "customer_ar").reduce((s, e) => s + Number(e.amount), 0),
        totalAP: entries.filter((e) => e.entryType === "supplier_ap").reduce((s, e) => s + Number(e.amount), 0),
        totalInventory: entries.filter((e) => e.entryType === "inventory").reduce((s, e) => s + Number(e.amount), 0),
        totalCash: entries.filter((e) => e.entryType === "cash").reduce((s, e) => s + Number(e.amount), 0),
        totalBank: entries.filter((e) => e.entryType === "bank").reduce((s, e) => s + Number(e.amount), 0),
        totalOther: entries.filter((e) => e.entryType === "account").reduce((s, e) => s + Number(e.amount), 0),
      };

      return { entries, grouped, totals };
    }),

  // 6. Delete opening entry
  deleteOpeningEntry: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [entry] = await db.select().from(openingBalanceEntries).where(eq(openingBalanceEntries.id, input.id));
      if (!entry) throw new TRPCError({ code: "NOT_FOUND" });
      if (entry.isPosted) throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot delete posted entry" });

      await db.delete(openingBalanceEntries).where(eq(openingBalanceEntries.id, input.id));
      return { success: true };
    }),

  // 7. Validate balance before posting
  validateBalance: protectedProcedure
    .input(z.object({ goLiveId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const entries = await db
        .select()
        .from(openingBalanceEntries)
        .where(eq(openingBalanceEntries.goLiveId, input.goLiveId));

      const totalAssets =
        entries.filter((e) => ["customer_ar", "inventory", "cash", "bank"].includes(e.entryType))
          .reduce((s, e) => s + Number(e.amount), 0) +
        entries.filter((e) => e.entryType === "account")
          .reduce((s, e) => s + Number(e.amount), 0);

      const totalLiabilities = entries
        .filter((e) => e.entryType === "supplier_ap")
        .reduce((s, e) => s + Number(e.amount), 0);

      const equity = totalAssets - totalLiabilities;

      const issues: string[] = [];
      if (entries.length === 0) issues.push("No opening balance entries found");

      // Check for duplicate customers
      const customerIds = entries.filter((e) => e.entryType === "customer_ar").map((e) => e.customerId);
      const uniqueCustomers = new Set(customerIds);
      if (customerIds.length !== uniqueCustomers.size) {
        issues.push("Duplicate customer entries found");
      }

      // Check for duplicate suppliers
      const supplierIds = entries.filter((e) => e.entryType === "supplier_ap").map((e) => e.supplierId);
      const uniqueSuppliers = new Set(supplierIds);
      if (supplierIds.length !== uniqueSuppliers.size) {
        issues.push("Duplicate supplier entries found");
      }

      return {
        isValid: issues.length === 0,
        issues,
        summary: {
          totalEntries: entries.length,
          postedEntries: entries.filter((e) => e.isPosted).length,
          totalAssets: Math.round(totalAssets * 100) / 100,
          totalLiabilities: Math.round(totalLiabilities * 100) / 100,
          openingEquity: Math.round(equity * 100) / 100,
          byType: {
            customer_ar: entries.filter((e) => e.entryType === "customer_ar").reduce((s, e) => s + Number(e.amount), 0),
            supplier_ap: entries.filter((e) => e.entryType === "supplier_ap").reduce((s, e) => s + Number(e.amount), 0),
            inventory: entries.filter((e) => e.entryType === "inventory").reduce((s, e) => s + Number(e.amount), 0),
            cash: entries.filter((e) => e.entryType === "cash").reduce((s, e) => s + Number(e.amount), 0),
            bank: entries.filter((e) => e.entryType === "bank").reduce((s, e) => s + Number(e.amount), 0),
            account: entries.filter((e) => e.entryType === "account").reduce((s, e) => s + Number(e.amount), 0),
          },
        },
      };
    }),

  // 8. Post all opening balances (create journal entries + update inventory/customers/suppliers)
  postOpeningBalances: protectedProcedure
    .input(z.object({ goLiveId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const entries = await db
        .select()
        .from(openingBalanceEntries)
        .where(and(
          eq(openingBalanceEntries.goLiveId, input.goLiveId),
          eq(openingBalanceEntries.isPosted, false)
        ));

      if (entries.length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No unposted entries found" });
      }

      // Get system accounts
      const [[arAccount]] = await db.execute(
        sql`SELECT id FROM accounts WHERE accountCategory = 'ar_control' OR (code = '1103' AND type = 'asset') LIMIT 1`
      ) as any;
      const [[apAccount]] = await db.execute(
        sql`SELECT id FROM accounts WHERE accountCategory = 'ap_control' OR (code = '2101' AND type = 'liability') LIMIT 1`
      ) as any;
      const [[inventoryAccount]] = await db.execute(
        sql`SELECT id FROM accounts WHERE accountCategory = 'inventory' OR (code = '1104' AND type = 'asset') LIMIT 1`
      ) as any;
      const [[equityAccount]] = await db.execute(
        sql`SELECT id FROM accounts WHERE type = 'equity' LIMIT 1`
      ) as any;

      const results: { entryId: number; jeId: number; type: string }[] = [];

      for (const entry of entries) {
        let jeId: number | null = null;

        if (entry.entryType === "customer_ar" && arAccount && equityAccount) {
          // Dr AR / Cr Opening Equity
          jeId = await postOpeningJournalEntry(
            db, input.goLiveId, "AR",
            [
              { accountId: arAccount.id, debit: Number(entry.amount), credit: 0, description: `Opening AR - ${entry.customerName}` },
              { accountId: equityAccount.id, debit: 0, credit: Number(entry.amount), description: `Opening Equity - AR` },
            ],
            ctx.user.id, `OB-AR-${entry.id}`
          );
          // Update customer balance
          if (entry.customerId) {
            await db.execute(
              sql`UPDATE customers SET balance = balance + ${Number(entry.amount)} WHERE id = ${entry.customerId}`
            );
          }
        } else if (entry.entryType === "supplier_ap" && apAccount && equityAccount) {
          // Dr Opening Equity / Cr AP
          jeId = await postOpeningJournalEntry(
            db, input.goLiveId, "AP",
            [
              { accountId: equityAccount.id, debit: Number(entry.amount), credit: 0, description: `Opening Equity - AP` },
              { accountId: apAccount.id, debit: 0, credit: Number(entry.amount), description: `Opening AP - ${entry.supplierName}` },
            ],
            ctx.user.id, `OB-AP-${entry.id}`
          );
          // Update supplier balance
          if (entry.supplierId) {
            await db.execute(
              sql`UPDATE suppliers SET balance = balance + ${Number(entry.amount)} WHERE id = ${entry.supplierId}`
            );
          }
        } else if (entry.entryType === "inventory" && inventoryAccount && equityAccount) {
          const invValue = Number(entry.quantity || 0) * Number(entry.unitCost || 0);
          jeId = await postOpeningJournalEntry(
            db, input.goLiveId, "Inventory",
            [
              { accountId: inventoryAccount.id, debit: invValue, credit: 0, description: `Opening Inventory - ${entry.productName}` },
              { accountId: equityAccount.id, debit: 0, credit: invValue, description: `Opening Equity - Inventory` },
            ],
            ctx.user.id, `OB-INV-${entry.id}`
          );
          // Update inventory balance
          if (entry.productId && entry.warehouseId) {
            await db.execute(
              sql`INSERT INTO inventory (productId, warehouseId, quantity, avgCost, lastUpdated)
                  VALUES (${entry.productId}, ${entry.warehouseId}, ${Number(entry.quantity)}, ${Number(entry.unitCost)}, NOW())
                  ON DUPLICATE KEY UPDATE
                    quantity = quantity + ${Number(entry.quantity)},
                    avgCost = ${Number(entry.unitCost)},
                    lastUpdated = NOW()`
            );
          }
        } else if (["cash", "bank"].includes(entry.entryType) && equityAccount) {
          const acctId = entry.accountId;
          if (acctId) {
            jeId = await postOpeningJournalEntry(
              db, input.goLiveId, entry.entryType.toUpperCase(),
              [
                { accountId: acctId, debit: Number(entry.amount), credit: 0, description: `Opening ${entry.entryType} - ${entry.accountName}` },
                { accountId: equityAccount.id, debit: 0, credit: Number(entry.amount), description: `Opening Equity - ${entry.entryType}` },
              ],
              ctx.user.id, `OB-${entry.entryType.toUpperCase()}-${entry.id}`
            );
            // Update account balance
            await db.execute(
              sql`UPDATE accounts SET balance = balance + ${Number(entry.amount)} WHERE id = ${acctId}`
            );
          }
        } else if (entry.entryType === "account" && entry.accountId && equityAccount) {
          jeId = await postOpeningJournalEntry(
            db, input.goLiveId, "Account",
            [
              { accountId: entry.accountId, debit: Number(entry.amount), credit: 0, description: `Opening Balance - ${entry.accountName}` },
              { accountId: equityAccount.id, debit: 0, credit: Number(entry.amount), description: `Opening Equity` },
            ],
            ctx.user.id, `OB-ACCT-${entry.id}`
          );
          await db.execute(
            sql`UPDATE accounts SET balance = balance + ${Number(entry.amount)} WHERE id = ${entry.accountId}`
          );
        }

        if (jeId) {
          await db.update(openingBalanceEntries).set({
            isPosted: true,
            postedAt: new Date(),
            postedBy: ctx.user.id,
            journalEntryId: jeId,
          }).where(eq(openingBalanceEntries.id, entry.id));

          results.push({ entryId: entry.id, jeId, type: entry.entryType });
        }
      }

      return { success: true, posted: results.length, results };
    }),

  // 9. Lock periods before go-live date
  lockPeriods: protectedProcedure
    .input(z.object({ goLiveId: z.number(), beforeDate: z.string() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Lock all accounting periods before go-live date
      const [result] = await db.execute(
        sql`UPDATE accounting_periods
            SET status = 'locked', closedBy = ${ctx.user.id}, closedAt = NOW()
            WHERE endDate < ${input.beforeDate} AND status != 'locked'`
      ) as any;

      return {
        success: true,
        lockedPeriods: result.affectedRows,
      };
    }),

  // 10. Activate go-live (final step)
  activate: protectedProcedure
    .input(z.object({ goLiveId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Verify all entries are posted
      const [[{ unposted }]] = await db.execute(
        sql`SELECT COUNT(*) as unposted FROM opening_balance_entries WHERE goLiveId = ${input.goLiveId} AND isPosted = 0`
      ) as any;

      if (Number(unposted) > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${unposted} opening balance entries not yet posted`,
        });
      }

      await db.update(goLiveConfig).set({
        status: "completed",
        activatedAt: new Date(),
        activatedBy: ctx.user.id,
        updatedAt: new Date(),
      }).where(eq(goLiveConfig.id, input.goLiveId));

      return { success: true, activatedAt: new Date() };
    }),

  // 11. Get trial balance after opening
  getTrialBalance: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const [rows] = await db.execute(
      sql`SELECT
            a.id,
            a.code,
            a.nameAr as name,
            a.type,
            a.normalBalance,
            COALESCE(SUM(jel.debit), 0) as totalDebit,
            COALESCE(SUM(jel.credit), 0) as totalCredit,
            a.balance as currentBalance
          FROM accounts a
          LEFT JOIN journal_entry_lines jel ON jel.accountId = a.id
          LEFT JOIN journal_entries je ON je.id = jel.entryId AND je.status = 'posted'
          WHERE a.isHeader = 0
          GROUP BY a.id, a.code, a.nameAr, a.type, a.normalBalance, a.balance
          HAVING totalDebit > 0 OR totalCredit > 0 OR a.balance != 0
          ORDER BY a.code`
    ) as any;

    const totalDebit = rows.reduce((s: number, r: any) => s + Number(r.totalDebit), 0);
    const totalCredit = rows.reduce((s: number, r: any) => s + Number(r.totalCredit), 0);

    return {
      rows: rows.map((r: any) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        type: r.type,
        normalBalance: r.normalBalance,
        totalDebit: Number(r.totalDebit),
        totalCredit: Number(r.totalCredit),
        currentBalance: Number(r.currentBalance),
      })),
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    };
  }),

  // 12. Get reconciliation report
  getReconciliation: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    // AR reconciliation
    const [[arGL]] = await db.execute(
      sql`SELECT COALESCE(SUM(jel.debit - jel.credit), 0) as balance
          FROM journal_entry_lines jel
          INNER JOIN journal_entries je ON je.id = jel.entryId AND je.status = 'posted'
          INNER JOIN accounts a ON a.id = jel.accountId
          WHERE a.accountCategory = 'ar_control' OR (a.code = '1103' AND a.type = 'asset')`
    ) as any;

    const [[arSubledger]] = await db.execute(
      sql`SELECT COALESCE(SUM(balance), 0) as balance FROM customers WHERE isActive = 1`
    ) as any;

    // AP reconciliation
    const [[apGL]] = await db.execute(
      sql`SELECT COALESCE(SUM(jel.credit - jel.debit), 0) as balance
          FROM journal_entry_lines jel
          INNER JOIN journal_entries je ON je.id = jel.entryId AND je.status = 'posted'
          INNER JOIN accounts a ON a.id = jel.accountId
          WHERE a.accountCategory = 'ap_control' OR (a.code = '2101' AND a.type = 'liability')`
    ) as any;

    const [[apSubledger]] = await db.execute(
      sql`SELECT COALESCE(SUM(balance), 0) as balance FROM suppliers WHERE isActive = 1`
    ) as any;

    // Inventory reconciliation
    const [[invGL]] = await db.execute(
      sql`SELECT COALESCE(SUM(jel.debit - jel.credit), 0) as balance
          FROM journal_entry_lines jel
          INNER JOIN journal_entries je ON je.id = jel.entryId AND je.status = 'posted'
          INNER JOIN accounts a ON a.id = jel.accountId
          WHERE a.accountCategory = 'inventory' OR (a.code = '1104' AND a.type = 'asset')`
    ) as any;

    const [[invLedger]] = await db.execute(
      sql`SELECT COALESCE(SUM(quantity * avgCost), 0) as balance FROM inventory`
    ) as any;

    const arGLVal = Number(arGL.balance);
    const arSubVal = Number(arSubledger.balance);
    const apGLVal = Number(apGL.balance);
    const apSubVal = Number(apSubledger.balance);
    const invGLVal = Number(invGL.balance);
    const invLedgerVal = Number(invLedger.balance);

    return {
      ar: {
        glBalance: Math.round(arGLVal * 100) / 100,
        subledgerBalance: Math.round(arSubVal * 100) / 100,
        difference: Math.round((arGLVal - arSubVal) * 100) / 100,
        isReconciled: Math.abs(arGLVal - arSubVal) < 0.01,
      },
      ap: {
        glBalance: Math.round(apGLVal * 100) / 100,
        subledgerBalance: Math.round(apSubVal * 100) / 100,
        difference: Math.round((apGLVal - apSubVal) * 100) / 100,
        isReconciled: Math.abs(apGLVal - apSubVal) < 0.01,
      },
      inventory: {
        glBalance: Math.round(invGLVal * 100) / 100,
        ledgerBalance: Math.round(invLedgerVal * 100) / 100,
        difference: Math.round((invGLVal - invLedgerVal) * 100) / 100,
        isReconciled: Math.abs(invGLVal - invLedgerVal) < 0.01,
      },
    };
  }),
});
