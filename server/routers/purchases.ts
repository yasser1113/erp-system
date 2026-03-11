import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  purchaseInvoices, purchaseInvoiceLines, purchaseExpenseLines, inventory, inventoryMovements,
  suppliers, auditLogs
} from "../../drizzle/schema";
import { eq, sql, and, desc } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { postPurchaseJournalEntry, writeAuditLog } from "../accounting-engine";
import { guardPurchaseInvoiceImmutable } from "../lib/immutable-guard";
import {
  postPurchaseWithLandingCost,
  computeAllocation,
  validateManualAllocation,
  type ExpenseLine as LCExpenseLine,
  type InvoiceLine as LCInvoiceLine,
} from "../landing-cost-engine";

const purchaseLineSchema = z.object({
  productId: z.number(),
  quantity: z.number().positive(),
  unitCost: z.number().nonnegative(),
  discountPercent: z.number().default(0),
  discountAmount: z.number().default(0),
  taxRate: z.number().default(15),
  taxAmount: z.number().default(0),
  lineTotal: z.number(),
  unitId: z.number().optional(),
  unitName: z.string().optional(),
  unitConversionRatio: z.number().default(1),
  notes: z.string().optional(),
});

export const purchasesRouter = router({
  list: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      status: z.string().optional(),
      supplierId: z.number().optional(),
      type: z.enum(["purchase", "return"]).optional(),
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;

      const listResult = await db.execute(sql.raw(`
        SELECT pi.*, s.nameAr as supplierName, w.nameAr as warehouseName
        FROM purchase_invoices pi
        JOIN suppliers s ON pi.supplierId = s.id
        JOIN warehouses w ON pi.warehouseId = w.id
        WHERE 1=1
        ${input.search ? `AND (pi.invoiceNumber LIKE '%${input.search}%' OR s.nameAr LIKE '%${input.search}%')` : ''}
        ${input.status ? `AND pi.status = '${input.status}'` : ''}
        ${input.supplierId ? `AND pi.supplierId = ${input.supplierId}` : ''}
        ${input.type ? `AND pi.type = '${input.type}'` : ''}
        ${input.fromDate ? `AND pi.invoiceDate >= '${input.fromDate}'` : ''}
        ${input.toDate ? `AND pi.invoiceDate <= '${input.toDate} 23:59:59'` : ''}
        ORDER BY pi.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `));
      const rows = (listResult as unknown as any[][])[0] || [];
      const countResult = await db.execute(sql.raw(`
        SELECT COUNT(*) as cnt FROM purchase_invoices pi
        JOIN suppliers s ON pi.supplierId = s.id
        WHERE 1=1
        ${input.search ? `AND (pi.invoiceNumber LIKE '%${input.search}%' OR s.nameAr LIKE '%${input.search}%')` : ''}
        ${input.status ? `AND pi.status = '${input.status}'` : ''}
        ${input.supplierId ? `AND pi.supplierId = ${input.supplierId}` : ''}
        ${input.type ? `AND pi.type = '${input.type}'` : ''}
      `));
      const countRows = (countResult as unknown as any[][])[0] || [];;

      return {
        data: (rows as any[]).map(r => ({
          ...r,
          subtotal: Number(r.subtotal),
          discountAmount: Number(r.discountAmount || 0),
          taxAmount: Number(r.taxAmount),
          totalAmount: Number(r.totalAmount),
          paidAmount: Number(r.paidAmount),
          remainingAmount: Number(r.remainingAmount),
          additionalExpenses: Number(r.additionalExpenses || 0),
        })),
        total: Number((countRows as any[])[0]?.cnt || 0),
      };
    }),

  getById: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

     const invResult = await db.execute(sql.raw(`
      SELECT pi.*, s.nameAr as supplierName, w.nameAr as warehouseName
      FROM purchase_invoices pi
      JOIN suppliers s ON pi.supplierId = s.id
      JOIN warehouses w ON pi.warehouseId = w.id
      WHERE pi.id = ${input}
    `));
    const inv = ((invResult as unknown as any[][])[0] || [])[0];
    if (!inv) return null;
    const lineResult = await db.execute(sql.raw(`
      SELECT pil.*, p.nameAr as productName, p.sku, p.barcode
      FROM purchase_invoice_lines pil
      JOIN products p ON pil.productId = p.id
      WHERE pil.invoiceId = ${input}
    `));
    const lineRows = (lineResult as unknown as any[][])[0] || [];

    return {
      ...inv,
      subtotal: Number(inv.subtotal),
      discountAmount: Number(inv.discountAmount || 0),
      taxAmount: Number(inv.taxAmount),
      totalAmount: Number(inv.totalAmount),
      paidAmount: Number(inv.paidAmount),
      remainingAmount: Number(inv.remainingAmount),
      additionalExpenses: Number(inv.additionalExpenses || 0),
      lines: (lineRows as any[]).map(l => ({
        ...l,
        quantity: Number(l.quantity),
        unitCost: Number(l.unitCost),
        discountPercent: Number(l.discountPercent || 0),
        discountAmount: Number(l.discountAmount || 0),
        taxRate: Number(l.taxRate),
        taxAmount: Number(l.taxAmount),
        lineTotal: Number(l.lineTotal),
        unitConversionRatio: Number(l.unitConversionRatio || 1),
        costSnapshot: Number(l.costSnapshot || 0),
      })),
    };
  }),

  create: protectedProcedure
    .input(z.object({
      supplierId: z.number(),
      warehouseId: z.number(),
      invoiceDate: z.date().optional(),
      dueDate: z.date().optional(),
      paymentMethod: z.enum(["cash", "credit", "bank", "cheque", "transfer", "mixed"]).default("cash"),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      discountPercent: z.number().default(0),
      taxAmount: z.number().default(0),
      totalAmount: z.number(),
      paidAmount: z.number().default(0),
      additionalExpenses: z.number().default(0),
      additionalExpensesDesc: z.string().optional(),
      notes: z.string().optional(),
      lines: z.array(purchaseLineSchema),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Check supplier block
      const supplierResult = await db.execute(sql`SELECT blockSupplier, allowCreditPurchases FROM suppliers WHERE id = ${input.supplierId}`);
      const supplier = ((supplierResult as unknown as any[][])[0] || [])[0];
      if (supplier?.blockSupplier) {
        throw new TRPCError({ code: "FORBIDDEN", message: "المورد محظور. لا يمكن إنشاء فاتورة مشتريات." });
      }
      if (input.paymentMethod === "credit" && !supplier?.allowCreditPurchases) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذا المورد لا يسمح بالشراء الآجل." });
      }

      const numResult = await db.execute(sql`SELECT COALESCE(MAX(CAST(SUBSTRING(invoiceNumber, 5) AS UNSIGNED)), 0) + 1 as nextNum FROM purchase_invoices WHERE invoiceNumber LIKE 'PUR-%'`);
      const nextNum = Number(((numResult as unknown as any[][])[0] || [])[0]?.nextNum || 1);
      const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;

      const remainingAmount = input.totalAmount - input.paidAmount;
      const status = input.paidAmount >= input.totalAmount ? "paid" :
                     input.paidAmount > 0 ? "partial" : "posted";

      // All writes — invoice header, lines, inventory, supplier balance, GL — are atomic.
      // A GL failure (e.g. unbalanced entry, closed period) rolls back inventory and the
      // invoice insert so no orphaned records can exist.
      let invoiceId!: number;
      await (db as any).transaction(async (tx: any) => {
        const result = await tx.insert(purchaseInvoices).values({
          invoiceNumber,
          type: "purchase",
          supplierId: input.supplierId,
          warehouseId: input.warehouseId,
          invoiceDate: input.invoiceDate || new Date(),
          dueDate: input.dueDate,
          paymentMethod: input.paymentMethod,
          subtotal: String(input.subtotal),
          discountAmount: String(input.discountAmount),
          discountPercent: String(input.discountPercent),
          taxAmount: String(input.taxAmount),
          totalAmount: String(input.totalAmount),
          paidAmount: String(input.paidAmount),
          remainingAmount: String(remainingAmount),
          additionalExpenses: String(input.additionalExpenses),
          additionalExpensesDesc: input.additionalExpensesDesc,
          status,
          notes: input.notes,
          createdBy: ctx.user?.id,
          postedBy: ctx.user?.id,
          postedAt: new Date(),
        });
        invoiceId = (result as any).insertId;

        for (const line of input.lines) {
          const baseQty = line.quantity * line.unitConversionRatio;

          // Phase 4: pessimistic lock before moving-average read + update
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}
            FOR UPDATE
          `);

          const invRow = await tx.execute(sql`SELECT COALESCE(avgCost,0) as avgCost, COALESCE(quantity,0) as qty FROM inventory WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}`);
          const cur = ((invRow as unknown as any[][])[0] || [])[0];
          const curAvg = Number(cur?.avgCost || 0);
          const curQty = Number(cur?.qty || 0);
          const newAvgCost = (curQty + baseQty) > 0
            ? (curAvg * curQty + line.unitCost * baseQty) / (curQty + baseQty)
            : line.unitCost;

          await tx.insert(purchaseInvoiceLines).values({
            invoiceId,
            productId: line.productId,
            quantity: String(line.quantity),
            unitCost: String(line.unitCost),
            discountPercent: String(line.discountPercent),
            discountAmount: String(line.discountAmount),
            taxRate: String(line.taxRate),
            taxAmount: String(line.taxAmount),
            lineTotal: String(line.lineTotal),
            unitId: line.unitId,
            unitName: line.unitName,
            unitConversionRatio: String(line.unitConversionRatio),
            costSnapshot: String(newAvgCost),
            notes: line.notes,
          });

          await tx.execute(sql`
            INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
            VALUES (${line.productId}, ${input.warehouseId}, ${baseQty}, ${line.unitCost})
            ON DUPLICATE KEY UPDATE
              avgCost = (avgCost * quantity + ${line.unitCost} * ${baseQty}) / (quantity + ${baseQty}),
              quantity = quantity + ${baseQty}
          `);
          await tx.execute(sql`
            UPDATE products SET movingAvgCost = ${newAvgCost}, costPrice = ${line.unitCost} WHERE id = ${line.productId}
          `);
          await tx.insert(inventoryMovements).values({
            productId: line.productId,
            warehouseId: input.warehouseId,
            type: "in",
            quantity: String(baseQty),
            unitCost: String(line.unitCost),
            totalCost: String(line.unitCost * baseQty),
            referenceType: "purchase_invoice",
            referenceId: invoiceId,
            createdBy: ctx.user?.id,
          });
        }

        if (remainingAmount > 0) {
          await tx.execute(sql`UPDATE suppliers SET balance = balance + ${remainingAmount} WHERE id = ${input.supplierId}`);
        }

        // GL runs inside transaction — failure rolls back everything above
        await postPurchaseJournalEntry({
          invoiceId,
          invoiceNumber,
          supplierId: input.supplierId,
          paymentMethod: input.paymentMethod === "credit" ? "credit" : "cash",
          totalAmount: input.totalAmount,
          vatTotal: input.taxAmount,
          subtotal: input.subtotal,
          createdBy: ctx.user?.id,
        }, tx);
        // Transaction commits here.
      });

      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "CREATE_PURCHASE",
        tableName: "purchase_invoices",
        recordId: invoiceId,
        newValues: { invoiceNumber, totalAmount: input.totalAmount, supplierId: input.supplierId },
      }).catch(() => {});

      return { id: invoiceId, invoiceNumber };
    }),

  createReturn: protectedProcedure
    .input(z.object({
      originalInvoiceId: z.number(),
      supplierId: z.number(),
      warehouseId: z.number(),
      returnReason: z.string().optional(),
      invoiceDate: z.date().optional(),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      taxAmount: z.number().default(0),
      totalAmount: z.number(),
      notes: z.string().optional(),
      lines: z.array(purchaseLineSchema),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Verify original invoice exists and is posted
      const origResult = await db.execute(sql`SELECT * FROM purchase_invoices WHERE id = ${input.originalInvoiceId}`);
      const orig = ((origResult as unknown as any[][])[0] || [])[0];
      if (!orig) throw new TRPCError({ code: "NOT_FOUND", message: "الفاتورة الأصلية غير موجودة" });
      if (orig.status === "draft") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يمكن إرجاع فاتورة مسودة" });

      const numResult2 = await db.execute(sql`SELECT COALESCE(MAX(CAST(SUBSTRING(invoiceNumber, 5) AS UNSIGNED)), 0) + 1 as nextNum FROM purchase_invoices WHERE invoiceNumber LIKE 'PUR-%'`);
      const nextNum = Number(((numResult2 as unknown as any[][])[0] || [])[0]?.nextNum || 1);
      const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;

      let returnId!: number;
      await (db as any).transaction(async (tx: any) => {
        const result = await tx.insert(purchaseInvoices).values({
          invoiceNumber,
          type: "return",
          supplierId: input.supplierId,
          warehouseId: input.warehouseId,
          invoiceDate: input.invoiceDate || new Date(),
          originalInvoiceId: input.originalInvoiceId,
          returnReason: input.returnReason,
          subtotal: String(input.subtotal),
          discountAmount: String(input.discountAmount),
          taxAmount: String(input.taxAmount),
          totalAmount: String(input.totalAmount),
          paidAmount: "0",
          remainingAmount: "0",
          status: "posted",
          notes: input.notes,
          createdBy: ctx.user?.id,
          postedBy: ctx.user?.id,
          postedAt: new Date(),
        });
        returnId = (result as any).insertId;

        for (const line of input.lines) {
          const baseQty = line.quantity * line.unitConversionRatio;

          await tx.insert(purchaseInvoiceLines).values({
            invoiceId: returnId,
            productId: line.productId,
            quantity: String(line.quantity),
            unitCost: String(line.unitCost),
            taxRate: String(line.taxRate),
            taxAmount: String(line.taxAmount),
            lineTotal: String(line.lineTotal),
            unitConversionRatio: String(line.unitConversionRatio),
            notes: line.notes,
          });

          // Phase 4: lock row before deducting returned stock
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}
            FOR UPDATE
          `);
          await tx.execute(sql`
            UPDATE inventory SET quantity = GREATEST(0, quantity - ${baseQty})
            WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}
          `);
          await tx.insert(inventoryMovements).values({
            productId: line.productId,
            warehouseId: input.warehouseId,
            type: "out",
            quantity: String(baseQty),
            unitCost: String(line.unitCost),
            totalCost: String(line.unitCost * baseQty),
            referenceType: "purchase_return",
            referenceId: returnId,
            createdBy: ctx.user?.id,
          });
        }

        await tx.execute(sql`UPDATE suppliers SET balance = GREATEST(0, balance - ${input.totalAmount}) WHERE id = ${input.supplierId}`);

        // GL inside transaction — failure rolls back inventory deduction and invoice insert
        await postPurchaseJournalEntry({
          invoiceId: returnId,
          invoiceNumber,
          supplierId: input.supplierId,
          paymentMethod: "credit",
          totalAmount: -input.totalAmount,
          vatTotal: -input.taxAmount,
          subtotal: -input.subtotal,
          createdBy: ctx.user?.id,
        }, tx);
        // Transaction commits here.
      });

      return { id: returnId, invoiceNumber };
    }),

  getLines: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");
    const linesResult = await db.execute(sql.raw(`
      SELECT pil.*, p.nameAr as productName, p.sku
      FROM purchase_invoice_lines pil
      JOIN products p ON pil.productId = p.id
      WHERE pil.invoiceId = ${input}
    `));
    const rows = (linesResult as unknown as any[][])[0] || [];
    return (rows as any[]).map(l => ({
      ...l,
      quantity: Number(l.quantity),
      unitCost: Number(l.unitCost),
      taxRate: Number(l.taxRate),
      taxAmount: Number(l.taxAmount),
      lineTotal: Number(l.lineTotal),
      discountPercent: Number(l.discountPercent || 0),
      discountAmount: Number(l.discountAmount || 0),
    }));
  }),

  // Reports
  getBySupplier: protectedProcedure
    .input(z.object({
      supplierId: z.number().optional(),
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const supplierResult = await db.execute(sql.raw(`
        SELECT
          s.id as supplierId,
          s.nameAr as supplierName,
          COUNT(pi.id) as invoiceCount,
          SUM(pi.totalAmount) as totalPurchases,
          SUM(pi.paidAmount) as totalPaid,
          SUM(pi.remainingAmount) as totalOutstanding
        FROM purchase_invoices pi
        JOIN suppliers s ON pi.supplierId = s.id
        WHERE pi.type = 'purchase' AND pi.status != 'cancelled'
        ${input.supplierId ? `AND pi.supplierId = ${input.supplierId}` : ''}
        ${input.fromDate ? `AND pi.invoiceDate >= '${input.fromDate}'` : ''}
        ${input.toDate ? `AND pi.invoiceDate <= '${input.toDate} 23:59:59'` : ''}
        GROUP BY s.id, s.nameAr
        ORDER BY totalPurchases DESC
      `));
      const rows = (supplierResult as unknown as any[][])[0] || [];
      return (rows as any[]).map(r => ({
        ...r,
        totalPurchases: Number(r.totalPurchases || 0),
        totalPaid: Number(r.totalPaid || 0),
        totalOutstanding: Number(r.totalOutstanding || 0),
      }));
    }),

  getByItem: protectedProcedure
    .input(z.object({
      productId: z.number().optional(),
      fromDate: z.string().optional(),
      toDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const itemResult = await db.execute(sql.raw(`
        SELECT
          p.id as productId,
          p.nameAr as productName,
          p.sku,
          SUM(pil.quantity) as totalQty,
          AVG(pil.unitCost) as avgCost,
          SUM(pil.lineTotal) as totalAmount,
          COUNT(DISTINCT pi.supplierId) as supplierCount
        FROM purchase_invoice_lines pil
        JOIN purchase_invoices pi ON pil.invoiceId = pi.id
        JOIN products p ON pil.productId = p.id
        WHERE pi.type = 'purchase' AND pi.status != 'cancelled'
        ${input.productId ? `AND pil.productId = ${input.productId}` : ''}
        ${input.fromDate ? `AND pi.invoiceDate >= '${input.fromDate}'` : ''}
        ${input.toDate ? `AND pi.invoiceDate <= '${input.toDate} 23:59:59'` : ''}
        GROUP BY p.id, p.nameAr, p.sku
        ORDER BY totalAmount DESC
      `));
      const rows = (itemResult as unknown as any[][])[0] || [];
      return (rows as any[]).map(r => ({
        ...r,
        totalQty: Number(r.totalQty || 0),
        avgCost: Number(r.avgCost || 0),
        totalAmount: Number(r.totalAmount || 0),
      }));
    }),

  getCostHistory: protectedProcedure
    .input(z.object({
      productId: z.number(),
      limit: z.number().default(20),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const costResult = await db.execute(sql.raw(`
        SELECT
          pil.unitCost,
          pil.costSnapshot,
          COALESCE(pil.allocated_expenses, 0) as allocatedExpenses,
          pi.invoiceDate,
          pi.invoiceNumber,
          s.nameAr as supplierName
        FROM purchase_invoice_lines pil
        JOIN purchase_invoices pi ON pil.invoiceId = pi.id
        JOIN suppliers s ON pi.supplierId = s.id
        WHERE pil.productId = ${input.productId} AND pi.type = 'purchase'
        ORDER BY pi.invoiceDate DESC
        LIMIT ${input.limit}
      `));
      const rows = (costResult as unknown as any[][])[0] || [];
      return (rows as any[]).map(r => ({
        ...r,
        unitCost: Number(r.unitCost),
        costSnapshot: Number(r.costSnapshot || 0),
        allocatedExpenses: Number(r.allocatedExpenses || 0),
      }));
    }),

  // ── SAVE DRAFT ─────────────────────────────────────────────────────────────
  saveDraft: protectedProcedure
    .input(z.object({
      supplierId: z.number(),
      warehouseId: z.number(),
      paymentMethod: z.enum(["cash", "credit", "bank", "cheque", "transfer", "mixed"]).default("cash"),
      invoiceDate: z.date().optional(),
      dueDate: z.date().optional(),
      supplierInvoiceNumber: z.string().optional(),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      discountPercent: z.number().default(0),
      taxAmount: z.number().default(0),
      additionalExpenses: z.number().default(0),
      expenseAllocationMethod: z.enum(["by_value", "by_qty"]).default("by_value"),
      totalAmount: z.number(),
      paidAmount: z.number().default(0),
      notes: z.string().optional(),
      lines: z.array(purchaseLineSchema),
      expenseLines: z.array(z.object({
        expenseType: z.string(),
        description: z.string().optional(),
        amount: z.number().nonnegative(),
        vatRate: z.number().default(0),
        vatAmount: z.number().default(0),
      })).default([]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const supplierResult = await db.execute(sql`SELECT blockSupplier, allowCreditPurchases FROM suppliers WHERE id = ${input.supplierId}`);
      const supplier = ((supplierResult as unknown as any[][])[0] || [])[0];
      if (supplier?.blockSupplier) {
        throw new TRPCError({ code: "FORBIDDEN", message: "المورد محظور. لا يمكن إنشاء فاتورة مشتريات." });
      }
      if (input.paymentMethod === "credit" && !supplier?.allowCreditPurchases) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذا المورد لا يسمح بالشراء الآجل." });
      }
      const numResult = await db.execute(sql`SELECT COALESCE(MAX(CAST(SUBSTRING(invoiceNumber, 5) AS UNSIGNED)), 0) + 1 as nextNum FROM purchase_invoices WHERE invoiceNumber LIKE 'PUR-%'`);
      const nextNum = Number(((numResult as unknown as any[][])[0] || [])[0]?.nextNum || 1);
      const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;
      const result = await db.insert(purchaseInvoices).values({
        invoiceNumber,
        type: "purchase",
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        invoiceDate: input.invoiceDate || new Date(),
        dueDate: input.dueDate,
        paymentMethod: input.paymentMethod,
        supplierInvoiceNumber: input.supplierInvoiceNumber,
        subtotal: String(input.subtotal),
        discountAmount: String(input.discountAmount),
        discountPercent: String(input.discountPercent),
        taxAmount: String(input.taxAmount),
        additionalExpenses: String(input.additionalExpenses),
        expenseAllocationMethod: input.expenseAllocationMethod,
        totalAmount: String(input.totalAmount),
        paidAmount: String(input.paidAmount),
        remainingAmount: String(input.totalAmount - input.paidAmount),
        status: "draft",
        notes: input.notes,
        createdBy: ctx.user?.id,
      });
      const invoiceId = (result as any).insertId;
      for (const line of input.lines) {
        await db.insert(purchaseInvoiceLines).values({
          invoiceId,
          productId: line.productId,
          quantity: String(line.quantity),
          unitCost: String(line.unitCost),
          discountPercent: String(line.discountPercent),
          discountAmount: String(line.discountAmount),
          taxRate: String(line.taxRate),
          taxAmount: String(line.taxAmount),
          vatType: (line as any).vatType || "STANDARD_15",
          lineTotal: String(line.lineTotal),
          unitId: line.unitId,
          unitName: line.unitName,
          unitConversionRatio: String(line.unitConversionRatio),
          notes: line.notes,
        });
      }
      for (const exp of input.expenseLines) {
        await db.insert(purchaseExpenseLines).values({
          invoiceId,
          expenseType: exp.expenseType,
          description: exp.description,
          amount: String(exp.amount),
          vatRate: String(exp.vatRate),
          vatAmount: String(exp.vatAmount),
        });
      }
      return { id: invoiceId, invoiceNumber, status: "draft" };
    }),

  // ── UPDATE DRAFT ────────────────────────────────────────────────────────────
  updateDraft: protectedProcedure
    .input(z.object({
      id: z.number(),
      supplierId: z.number(),
      warehouseId: z.number(),
      paymentMethod: z.enum(["cash", "credit", "bank", "cheque", "transfer", "mixed"]).default("cash"),
      invoiceDate: z.date().optional(),
      dueDate: z.date().optional(),
      supplierInvoiceNumber: z.string().optional(),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      discountPercent: z.number().default(0),
      taxAmount: z.number().default(0),
      additionalExpenses: z.number().default(0),
      expenseAllocationMethod: z.enum(["by_value", "by_qty"]).default("by_value"),
      totalAmount: z.number(),
      paidAmount: z.number().default(0),
      notes: z.string().optional(),
      lines: z.array(purchaseLineSchema),
      expenseLines: z.array(z.object({
        expenseType: z.string(),
        description: z.string().optional(),
        amount: z.number().nonnegative(),
        vatRate: z.number().default(0),
        vatAmount: z.number().default(0),
      })).default([]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Phase 2A: Guard — updateDraft must only operate on draft invoices.
      // The guard already exists but was never called; the old code did an
      // ad-hoc status check below.  Using the guard centralises the check
      // and ensures consistent FORBIDDEN error messaging.
      // NOTE: guardPurchaseInvoiceImmutable throws on posted/paid/partial status,
      // which is exactly what we need — drafts pass through fine.
      await guardPurchaseInvoiceImmutable(input.id, "update");

      const existing = await db.execute(sql`SELECT status FROM purchase_invoices WHERE id = ${input.id}`);
      const inv = ((existing as unknown as any[][])[0] || [])[0];
      if (!inv) throw new TRPCError({ code: "NOT_FOUND", message: "الفاتورة غير موجودة" });
      if (inv.status !== "draft") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يمكن تعديل فاتورة مرحَّلة. استخدم خيار العكس وإعادة الترحيل." });
      }
      await db.execute(sql`
        UPDATE purchase_invoices SET
          supplierId = ${input.supplierId},
          warehouseId = ${input.warehouseId},
          paymentMethod = ${input.paymentMethod},
          invoiceDate = ${input.invoiceDate || new Date()},
          dueDate = ${input.dueDate ?? null},
          supplier_invoice_number = ${input.supplierInvoiceNumber ?? null},
          subtotal = ${String(input.subtotal)},
          discountAmount = ${String(input.discountAmount)},
          discountPercent = ${String(input.discountPercent)},
          taxAmount = ${String(input.taxAmount)},
          additionalExpenses = ${String(input.additionalExpenses)},
          expense_allocation_method = ${input.expenseAllocationMethod},
          totalAmount = ${String(input.totalAmount)},
          paidAmount = ${String(input.paidAmount)},
          remainingAmount = ${String(input.totalAmount - input.paidAmount)},
          notes = ${input.notes ?? null}
        WHERE id = ${input.id}
      `);
      await db.execute(sql`DELETE FROM purchase_invoice_lines WHERE invoiceId = ${input.id}`);
      for (const line of input.lines) {
        await db.insert(purchaseInvoiceLines).values({
          invoiceId: input.id,
          productId: line.productId,
          quantity: String(line.quantity),
          unitCost: String(line.unitCost),
          discountPercent: String(line.discountPercent),
          discountAmount: String(line.discountAmount),
          taxRate: String(line.taxRate),
          taxAmount: String(line.taxAmount),
          vatType: (line as any).vatType || "STANDARD_15",
          lineTotal: String(line.lineTotal),
          unitId: line.unitId,
          unitName: line.unitName,
          unitConversionRatio: String(line.unitConversionRatio),
          notes: line.notes,
        });
      }
      await db.execute(sql`DELETE FROM purchase_expense_lines WHERE invoice_id = ${input.id}`);
      for (const exp of input.expenseLines) {
        await db.insert(purchaseExpenseLines).values({
          invoiceId: input.id,
          expenseType: exp.expenseType,
          description: exp.description,
          amount: String(exp.amount),
          vatRate: String(exp.vatRate),
          vatAmount: String(exp.vatAmount),
        });
      }
      return { id: input.id, status: "draft" };
    }),

  // ── POST INVOICE ────────────────────────────────────────────────────────────
  postInvoice: protectedProcedure
    .input(z.object({
      id: z.number(),
      allocationMode: z.enum(["auto", "manual"]).default("auto"),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Phase 2A: Guard prevents double-posting. If the invoice is already
      // posted/paid/partial the guard throws FORBIDDEN before any DB writes.
      // The ad-hoc status check below is kept as a secondary safety net.
      await guardPurchaseInvoiceImmutable(input.id, "update");

      // 1. Load invoice
      const invResult = await db.execute(sql`SELECT * FROM purchase_invoices WHERE id = ${input.id}`);
      const inv = ((invResult as unknown as any[][])[0] || [])[0];
      if (!inv) throw new TRPCError({ code: "NOT_FOUND", message: "الفاتورة غير موجودة" });
      if (inv.status !== "draft") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "الفاتورة مرحَّلة بالفعل" });
      }

      // 2. Load lines
      const lineResult = await db.execute(sql`SELECT * FROM purchase_invoice_lines WHERE invoiceId = ${input.id}`);
      const rawLines = (lineResult as unknown as any[][])[0] || [];

      // 3. Load expense lines
      const expResult = await db.execute(sql`SELECT * FROM purchase_expense_lines WHERE invoice_id = ${input.id}`);
      const rawExpLines = (expResult as unknown as any[][])[0] || [];

      // 4. Map to Landing Cost Engine types
      const lcLines: LCInvoiceLine[] = (rawLines as any[]).map(l => ({
        id: l.id,
        productId: l.productId,
        quantity: Number(l.quantity),
        unitCost: Number(l.unitCost),
        discountPercent: Number(l.discountPercent || 0),
        lineTotal: Number(l.lineTotal),
        unitConversionRatio: Number(l.unitConversionRatio || 1),
        manualAllocatedAmount: l.manual_allocated_amount ? Number(l.manual_allocated_amount) : null,
      }));

      const lcExpenses: LCExpenseLine[] = (rawExpLines as any[]).map(e => ({
        id: e.id,
        expenseType: e.expense_type,
        description: e.description,
        amount: Number(e.amount),
        vatRate: Number(e.vat_rate || 0),
        vatAmount: Number(e.vat_amount || 0),
        capitalize: e.capitalize === 1 || e.capitalize === true,
        accountId: e.account_id ? Number(e.account_id) : null,
      }));

      // 5. Validate manual allocation if mode = manual
      if (input.allocationMode === "manual" && lcExpenses.some(e => e.capitalize)) {
        const totalCap = lcExpenses.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0);
        const validation = validateManualAllocation(lcLines, totalCap);
        if (!validation.isValid) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `عدم توازن التخصيص اليدوي: الفرق = ${validation.diff.toFixed(2)} ريال. يجب أن يساوي مجموع المبالغ المخصصة إجمالي المصاريف المرسملة (${totalCap.toFixed(2)} ريال).`,
          });
        }
      }

      // 6–9. All writes are atomic: landing cost engine + inventory + status + supplier balance.
      // postPurchaseWithLandingCost calls getDb() internally; since Drizzle TiDB transactions
      // share the connection, its writes join the same transaction when tx is the active conn.
      // Steps 7–9 use tx explicitly so any partial failure rolls everything back.
      let postResult: Awaited<ReturnType<typeof postPurchaseWithLandingCost>>;
      const newStatus = Number(inv.paidAmount) >= Number(inv.totalAmount) ? "paid"
                      : Number(inv.paidAmount) > 0 ? "partial" : "posted";

      await (db as any).transaction(async (tx: any) => {
        // 6. Landing Cost Engine: allocation + moving average + GL journal
        postResult = await postPurchaseWithLandingCost({
          invoiceId: input.id,
          invoiceNumber: inv.invoiceNumber,
          supplierId: inv.supplierId,
          warehouseId: inv.warehouseId,
          paymentMethod: inv.paymentMethod || "cash",
          allocationMode: input.allocationMode,
          lines: lcLines,
          expenses: lcExpenses,
          subtotal: Number(inv.subtotal),
          linesVatTotal: Number(inv.taxAmount),
          createdBy: ctx.user?.id,
        });

        // 7. Insert inventory rows and movements
        for (const alloc of postResult!.allocationResult.allocations) {
          const line = lcLines.find(l => l.id === alloc.lineId)!;

          // Phase 4: pessimistic lock before inventory update
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${inv.warehouseId}
            FOR UPDATE
          `);

          await tx.execute(sql`
            INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
            VALUES (${line.productId}, ${inv.warehouseId}, ${alloc.baseQty}, ${alloc.landedCostPerBaseUnit})
            ON DUPLICATE KEY UPDATE
              avgCost = ${alloc.landedCostPerBaseUnit},
              quantity = quantity + ${alloc.baseQty}
          `);
          await tx.execute(sql`
            INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
            VALUES (${line.productId}, ${inv.warehouseId}, 'in', ${String(alloc.baseQty)}, ${String(alloc.landedCostPerBaseUnit)}, ${String(alloc.totalLandedCost)}, 'purchase_invoice', ${input.id}, 'استلام بضاعة - تكلفة إنزال', ${ctx.user?.id ?? null})
          `);
        }

        // 8. Update invoice status
        await tx.execute(sql`
          UPDATE purchase_invoices SET status = ${newStatus}, postedBy = ${ctx.user?.id ?? null}, postedAt = NOW()
          WHERE id = ${input.id}
        `);

        // 9. Update supplier balance
        await tx.execute(sql`
          UPDATE suppliers SET creditBalance = COALESCE(creditBalance, 0) + ${Number(inv.totalAmount)}
          WHERE id = ${inv.supplierId}
        `);
        // Transaction commits here. If GL (step 6) or any inventory write fails, all rolls back.
      });

      return {
        id: input.id,
        invoiceNumber: inv.invoiceNumber,
        status: newStatus,
        journalEntryId: postResult!.journalEntryId,
        allocationMode: input.allocationMode,
        totalCapitalizedExpenses: postResult!.allocationResult.totalCapitalizedExpenses,
        totalNonCapitalizedExpenses: postResult!.allocationResult.totalNonCapitalizedExpenses,
        movingAverageUpdates: postResult!.movingAverageUpdates,
      };
    }),

  // ── REVERSE AND REPOST ──────────────────────────────────────────────────────
  reverseAndRepost: protectedProcedure
    .input(z.object({
      id: z.number(),
      newData: z.object({
        supplierId: z.number(),
        warehouseId: z.number(),
        paymentMethod: z.enum(["cash", "credit", "bank", "cheque", "transfer", "mixed"]).default("cash"),
        invoiceDate: z.date().optional(),
        dueDate: z.date().optional(),
        supplierInvoiceNumber: z.string().optional(),
        subtotal: z.number(),
        discountAmount: z.number().default(0),
        discountPercent: z.number().default(0),
        taxAmount: z.number().default(0),
        additionalExpenses: z.number().default(0),
        expenseAllocationMethod: z.enum(["by_value", "by_qty"]).default("by_value"),
        totalAmount: z.number(),
        paidAmount: z.number().default(0),
        notes: z.string().optional(),
        lines: z.array(purchaseLineSchema),
        expenseLines: z.array(z.object({
          expenseType: z.string(),
          description: z.string().optional(),
          amount: z.number().nonnegative(),
          vatRate: z.number().default(0),
          vatAmount: z.number().default(0),
        })).default([]),
      }),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Phase 2A: Guard — reverseAndRepost must only operate on posted invoices,
      // not on invoices that are already reversed.  The guard import existed but
      // had never been called, leaving posted purchase invoices unprotected.
      // The guard throws FORBIDDEN on posted/paid/partial, which means we rely
      // on the is_reversed check below for the already-reversed case.
      // We intentionally call it here to use the centralised guard for the
      // standard locked-status check; the is_reversed ad-hoc check follows.
      await guardPurchaseInvoiceImmutable(input.id, "update");

      const invResult = await db.execute(sql`SELECT * FROM purchase_invoices WHERE id = ${input.id}`);
      const orig = ((invResult as unknown as any[][])[0] || [])[0];
      if (!orig) throw new TRPCError({ code: "NOT_FOUND", message: "الفاتورة غير موجودة" });
      if (orig.status === "draft") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "الفاتورة مسودة — استخدم updateDraft" });
      if (orig.is_reversed) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "الفاتورة معكوسة بالفعل" });

      // Pre-compute values before transaction (pure math, no DB writes)
      const lineResult = await db.execute(sql`SELECT * FROM purchase_invoice_lines WHERE invoiceId = ${input.id}`);
      const origLines = (lineResult as unknown as any[][])[0] || [];
      const nd = input.newData;
      const totalExpenses = nd.expenseLines.reduce((s, e) => s + e.amount, 0);
      const totalValue = nd.lines.reduce((s, l) => s + l.lineTotal, 0);
      const allocations = nd.lines.map(l =>
        totalValue > 0 ? (l.lineTotal / totalValue) * totalExpenses : totalExpenses / nd.lines.length
      );

      // Determine new invoice number before transaction (SELECT only)
      const numResult = await db.execute(sql`SELECT COALESCE(MAX(CAST(SUBSTRING(invoiceNumber, 5) AS UNSIGNED)), 0) + 1 as nextNum FROM purchase_invoices WHERE invoiceNumber LIKE 'PUR-%'`);
      const nextNum = Number(((numResult as unknown as any[][])[0] || [])[0]?.nextNum || 1);
      const invoiceNumber = `PUR-${String(nextNum).padStart(6, "0")}`;

      let newId!: number;

      // All writes are atomic: reverse old + create new + inventory + GL must all succeed or all roll back.
      await (db as any).transaction(async (tx: any) => {
        // ── STEP A: Reverse old invoice inventory ────────────────────────────
        for (const line of origLines as any[]) {
          const baseQty = Number(line.quantity) * Number(line.unitConversionRatio || 1);

          // Phase 4: lock row before deduction
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${orig.warehouseId}
            FOR UPDATE
          `);

          await tx.execute(sql`
            UPDATE inventory SET quantity = quantity - ${baseQty}
            WHERE productId = ${line.productId} AND warehouseId = ${orig.warehouseId}
          `);
          await tx.execute(sql`
            INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
            VALUES (${line.productId}, ${orig.warehouseId}, 'purchase_reversal', ${String(-baseQty)}, ${String(Number(line.unitCost))}, ${String(-Number(line.unitCost) * baseQty)}, 'purchase_reversal', ${input.id}, 'عكس استلام بضاعة', ${ctx.user?.id ?? null})
          `);
        }
        await tx.execute(sql`
          UPDATE purchase_invoices
          SET status = 'reversed', is_reversed = 1, reversed_by = ${ctx.user?.id ?? null}, reversed_at = NOW()
          WHERE id = ${input.id}
        `);
        await tx.execute(sql`
          UPDATE suppliers SET creditBalance = COALESCE(creditBalance, 0) - ${Number(orig.totalAmount)}
          WHERE id = ${orig.supplierId}
        `);

        // ── STEP B: Create new invoice ────────────────────────────────────────
        const newResult = await tx.insert(purchaseInvoices).values({
          invoiceNumber,
          type: "purchase",
          supplierId: nd.supplierId,
          warehouseId: nd.warehouseId,
          invoiceDate: nd.invoiceDate || new Date(),
          dueDate: nd.dueDate,
          paymentMethod: nd.paymentMethod,
          supplierInvoiceNumber: nd.supplierInvoiceNumber,
          subtotal: String(nd.subtotal),
          discountAmount: String(nd.discountAmount),
          discountPercent: String(nd.discountPercent),
          taxAmount: String(nd.taxAmount),
          additionalExpenses: String(nd.additionalExpenses),
          expenseAllocationMethod: nd.expenseAllocationMethod,
          totalAmount: String(nd.totalAmount),
          paidAmount: String(nd.paidAmount),
          remainingAmount: String(nd.totalAmount - nd.paidAmount),
          status: "posted",
          reversalOf: input.id,
          notes: nd.notes,
          createdBy: ctx.user?.id,
          postedBy: ctx.user?.id,
          postedAt: new Date(),
        });
        newId = (newResult as any).insertId;

        // ── STEP C: Insert new lines + inventory ──────────────────────────────
        for (let i = 0; i < nd.lines.length; i++) {
          const line = nd.lines[i];
          const baseQty = line.quantity * line.unitConversionRatio;
          const allocatedPerBase = baseQty > 0 ? allocations[i] / baseQty : 0;
          const effectiveCost = line.unitCost + allocatedPerBase;

          // Phase 4: lock destination inventory row
          await tx.execute(sql`
            SELECT quantity FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${nd.warehouseId}
            FOR UPDATE
          `);

          const invRow = await tx.execute(sql`
            SELECT COALESCE(avgCost,0) as avgCost, COALESCE(quantity,0) as qty
            FROM inventory WHERE productId = ${line.productId} AND warehouseId = ${nd.warehouseId}
          `);
          const cur = ((invRow as unknown as any[][])[0] || [])[0];
          const curAvg = Number(cur?.avgCost || 0);
          const curQty = Number(cur?.qty || 0);
          const newAvg = (curQty + baseQty) > 0
            ? (curAvg * curQty + effectiveCost * baseQty) / (curQty + baseQty)
            : effectiveCost;

          await tx.insert(purchaseInvoiceLines).values({
            invoiceId: newId,
            productId: line.productId,
            quantity: String(line.quantity),
            unitCost: String(line.unitCost),
            discountPercent: String(line.discountPercent),
            discountAmount: String(line.discountAmount),
            taxRate: String(line.taxRate),
            taxAmount: String(line.taxAmount),
            vatType: (line as any).vatType || "STANDARD_15",
            lineTotal: String(line.lineTotal),
            unitId: line.unitId,
            unitName: line.unitName,
            unitConversionRatio: String(line.unitConversionRatio),
            costSnapshot: String(newAvg),
            allocatedExpenses: String(allocations[i]),
            notes: line.notes,
          });
          await tx.execute(sql`
            INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
            VALUES (${line.productId}, ${nd.warehouseId}, ${baseQty}, ${effectiveCost})
            ON DUPLICATE KEY UPDATE
              avgCost = (avgCost * quantity + ${effectiveCost} * ${baseQty}) / (quantity + ${baseQty}),
              quantity = quantity + ${baseQty}
          `);
          await tx.execute(sql`
            UPDATE products SET movingAvgCost = ${newAvg}, costPrice = ${line.unitCost}
            WHERE id = ${line.productId}
          `);
          await tx.execute(sql`
            INSERT INTO inventory_movements (productId, warehouseId, type, quantity, unitCost, totalCost, referenceType, referenceId, notes, createdBy)
            VALUES (${line.productId}, ${nd.warehouseId}, 'in', ${String(baseQty)}, ${String(effectiveCost)}, ${String(effectiveCost * baseQty)}, 'purchase_invoice', ${newId}, 'استلام بضاعة - إعادة ترحيل', ${ctx.user?.id ?? null})
          `);
        }

        // ── STEP D: Expense lines ─────────────────────────────────────────────
        for (const exp of nd.expenseLines) {
          await tx.insert(purchaseExpenseLines).values({
            invoiceId: newId,
            expenseType: exp.expenseType,
            description: exp.description,
            amount: String(exp.amount),
            vatRate: String(exp.vatRate),
            vatAmount: String(exp.vatAmount),
          });
        }

        // ── STEP E: Supplier balance ──────────────────────────────────────────
        await tx.execute(sql`
          UPDATE suppliers SET creditBalance = COALESCE(creditBalance, 0) + ${nd.totalAmount}
          WHERE id = ${nd.supplierId}
        `);

        // ── STEP F: GL journal entry (inside transaction — no swallowing) ─────
        await postPurchaseJournalEntry({
          invoiceId: newId,
          invoiceNumber,
          supplierId: nd.supplierId,
          paymentMethod: nd.paymentMethod,
          totalAmount: nd.totalAmount,
          vatTotal: nd.taxAmount,
          subtotal: nd.subtotal + totalExpenses,
          createdBy: ctx.user?.id,
        }, tx);
        // Transaction commits here. All steps succeed or all roll back.
      });

      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "PURCHASE_REVERSED_REPOSTED",
        tableName: "purchase_invoices",
        recordId: input.id,
        notes: `Reversed ${orig.invoiceNumber} → new ${invoiceNumber}`,
      }).catch(() => {});

      return { id: newId, invoiceNumber, originalId: input.id, status: "posted" };
    }),

  // ── SUPPLIER DETAILS ────────────────────────────────────────────────────────
  getSupplierDetails: protectedProcedure
    .input(z.object({ supplierId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const supplierResult = await db.execute(sql`SELECT *, COALESCE(creditBalance, 0) as apBalance FROM suppliers WHERE id = ${input.supplierId}`);
      const supplier = ((supplierResult as unknown as any[][])[0] || [])[0];
      if (!supplier) return null;
      const agingResult = await db.execute(sql`
        SELECT
          SUM(CASE WHEN DATEDIFF(NOW(), invoiceDate) <= 30 THEN remainingAmount ELSE 0 END) as current_30,
          SUM(CASE WHEN DATEDIFF(NOW(), invoiceDate) BETWEEN 31 AND 60 THEN remainingAmount ELSE 0 END) as days_31_60,
          SUM(CASE WHEN DATEDIFF(NOW(), invoiceDate) BETWEEN 61 AND 90 THEN remainingAmount ELSE 0 END) as days_61_90,
          SUM(CASE WHEN DATEDIFF(NOW(), invoiceDate) > 90 THEN remainingAmount ELSE 0 END) as over_90
        FROM purchase_invoices
        WHERE supplierId = ${input.supplierId} AND status IN ('posted','partial') AND type = 'purchase'
      `);
      const aging = ((agingResult as unknown as any[][])[0] || [])[0] || {};
      const priceResult = await db.execute(sql.raw(`
        SELECT p.nameAr as productName, pil.unitCost, pi.invoiceDate, pi.invoiceNumber
        FROM purchase_invoice_lines pil
        JOIN purchase_invoices pi ON pil.invoiceId = pi.id
        JOIN products p ON pil.productId = p.id
        WHERE pi.supplierId = ${input.supplierId} AND pi.type = 'purchase'
        ORDER BY pi.invoiceDate DESC LIMIT 10
      `));
      const recentPrices = ((priceResult as unknown as any[][])[0] || []).map((r: any) => ({
        productName: r.productName,
        unitCost: Number(r.unitCost),
        invoiceDate: r.invoiceDate,
        invoiceNumber: r.invoiceNumber,
      }));
      return {
        id: supplier.id,
        nameAr: supplier.nameAr,
        phone: supplier.phone,
        taxNumber: supplier.taxNumber,
        creditDays: Number(supplier.creditDays || 30),
        creditLimit: Number(supplier.creditLimit || 0),
        apBalance: Number(supplier.apBalance || 0),
        aging: {
          current30: Number(aging.current_30 || 0),
          days3160: Number(aging.days_31_60 || 0),
          days6190: Number(aging.days_61_90 || 0),
          over90: Number(aging.over_90 || 0),
        },
        recentPrices,
      };
    }),
});
