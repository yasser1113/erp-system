import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { salesInvoices, salesInvoiceLines, inventory, inventoryMovements, customers } from "../../drizzle/schema";
import { eq, desc, sql, and, like, or } from "drizzle-orm";
import { z } from "zod";
import { postSaleJournalEntry, postReturnJournalEntry, writeAuditLog } from "../accounting-engine";
import { guardSalesInvoiceImmutable } from "../lib/immutable-guard";
import { explodeBundle, executeBundleStockDeduction } from "../lib/bundle-engine";
import { recordProfitFacts } from "../lib/profitability-engine";
import { reverseSalesInvoice } from "../lib/reversal-engine";

const invoiceLineSchema = z.object({
  productId: z.number(),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  costPrice: z.number().nonnegative().default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  discountAmount: z.number().nonnegative().default(0),
  taxRate: z.number().default(15),
  taxAmount: z.number().nonnegative().default(0),
  lineTotal: z.number().nonnegative(),
  notes: z.string().optional(),
  // UOM fields
  unitId: z.number().optional(),
  unitName: z.string().optional(),
  unitConversionRatio: z.number().default(1),
  // Bundle/Service flags (optional, resolved server-side)
  isBundleLine: z.boolean().optional(),
  bundleCostSnapshot: z.number().optional(),
});

export const salesRouter = router({
  list: protectedProcedure
    .input(z.object({
      search: z.string().optional(),
      status: z.string().optional(),
      type: z.enum(["sale", "return"]).optional(),
      customerId: z.number().optional(),
      page: z.number().default(1),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const offset = (input.page - 1) * input.limit;

      const result = await db.execute(sql`
        SELECT si.*, c.nameAr as customerName, w.nameAr as warehouseName
        FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        LEFT JOIN warehouses w ON si.warehouseId = w.id
        WHERE 1=1
        ${input.search ? sql`AND (si.invoiceNumber LIKE ${`%${input.search}%`} OR c.nameAr LIKE ${`%${input.search}%`})` : sql``}
        ${input.status ? sql`AND si.status = ${input.status}` : sql``}
        ${input.type ? sql`AND si.type = ${input.type}` : sql``}
        ${input.customerId ? sql`AND si.customerId = ${input.customerId}` : sql``}
        ORDER BY si.createdAt DESC
        LIMIT ${input.limit} OFFSET ${offset}
      `);

      const [countResult] = await db.execute(sql`
        SELECT COUNT(*) as total FROM sales_invoices si
        LEFT JOIN customers c ON si.customerId = c.id
        WHERE 1=1
        ${input.search ? sql`AND (si.invoiceNumber LIKE ${`%${input.search}%`} OR c.nameAr LIKE ${`%${input.search}%`})` : sql``}
        ${input.status ? sql`AND si.status = ${input.status}` : sql``}
        ${input.type ? sql`AND si.type = ${input.type}` : sql``}
        ${input.customerId ? sql`AND si.customerId = ${input.customerId}` : sql``}
      `);

      return {
        data: (result as unknown as any[]).map(r => ({
          ...r,
          subtotal: Number(r.subtotal),
          discountAmount: Number(r.discountAmount),
          taxAmount: Number(r.taxAmount),
          totalAmount: Number(r.totalAmount),
          paidAmount: Number(r.paidAmount),
          remainingAmount: Number(r.remainingAmount),
        })),
        total: Number((countResult as unknown as any[])[0]?.total || 0),
      };
    }),

  getById: protectedProcedure.input(z.number()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const [invoice] = await db.execute(sql`
      SELECT si.*, c.nameAr as customerName, c.phone as customerPhone, c.taxNumber as customerTaxNumber,
        w.nameAr as warehouseName
      FROM sales_invoices si
      LEFT JOIN customers c ON si.customerId = c.id
      LEFT JOIN warehouses w ON si.warehouseId = w.id
      WHERE si.id = ${input}
    `);

    const lines = await db.execute(sql`
      SELECT sil.*, p.nameAr as productName, p.code as productCode, p.barcode, p.item_type as itemType
      FROM sales_invoice_lines sil
      JOIN products p ON sil.productId = p.id
      WHERE sil.invoiceId = ${input}
    `);

    const inv = (invoice as unknown as any[])[0];
    if (!inv) return null;

    return {
      ...inv,
      subtotal: Number(inv.subtotal),
      discountAmount: Number(inv.discountAmount),
      taxAmount: Number(inv.taxAmount),
      totalAmount: Number(inv.totalAmount),
      paidAmount: Number(inv.paidAmount),
      remainingAmount: Number(inv.remainingAmount),
      lines: (lines as unknown as any[]).map(l => ({
        ...l,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
        costPrice: Number(l.costPrice),
        discountPercent: Number(l.discountPercent),
        discountAmount: Number(l.discountAmount),
        taxRate: Number(l.taxRate),
        taxAmount: Number(l.taxAmount),
        lineTotal: Number(l.lineTotal),
        bundleCostSnapshot: Number(l.bundle_cost_snapshot || 0),
        isBundleLine: Boolean(l.is_bundle_line),
      })),
    };
  }),

  // Get bundle breakdown for auditors (internal report)
  getBundleBreakdown: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Get bundle lines in the invoice
      const bundleLines = await db.execute(sql`
        SELECT sil.id as lineId, sil.productId as bundleItemId, p.nameAr as bundleNameAr,
               sil.quantity as bundleQty, sil.bundle_cost_snapshot as bundleCostSnapshot
        FROM sales_invoice_lines sil
        JOIN products p ON sil.productId = p.id
        WHERE sil.invoiceId = ${input.invoiceId} AND sil.is_bundle_line = 1
      `);

      const result = [];
      for (const bl of bundleLines as unknown as any[]) {
        // Get component movements for this invoice
        const movements = await db.execute(sql`
          SELECT im.*, p.nameAr as componentName, p.code as componentCode
          FROM inventory_movements im
          JOIN products p ON im.productId = p.id
          WHERE im.referenceType = 'sales_invoice'
            AND im.referenceId = ${input.invoiceId}
            AND im.type = 'bundle_out'
            AND im.notes LIKE ${`%${bl.bundleNameAr}%`}
        `);

        result.push({
          bundleItemId: bl.bundleItemId,
          bundleNameAr: bl.bundleNameAr,
          bundleQty: Number(bl.bundleQty),
          bundleCostSnapshot: Number(bl.bundleCostSnapshot || 0),
          components: (movements as unknown as any[]).map(m => ({
            componentName: m.componentName,
            componentCode: m.componentCode,
            quantity: Number(m.quantity),
            unitCost: Number(m.unitCost),
            totalCost: Number(m.totalCost),
          })),
        });
      }

      return result;
    }),

  create: protectedProcedure
    .input(z.object({
      type: z.enum(["sale", "return"]).default("sale"),
      invoiceCategory: z.enum(["B2B", "B2C"]).default("B2C"),
      customerId: z.number().optional(),
      warehouseId: z.number(),
      salesRepId: z.number().optional(),
      invoiceDate: z.date().optional(),
      dueDate: z.date().optional(),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      discountPercent: z.number().default(0),
      taxAmount: z.number().default(0),
      totalAmount: z.number(),
      paymentMethod: z.enum(["cash", "credit", "card", "bank", "cheque", "mixed"]).default("cash"),
      paidAmount: z.number().default(0),
      notes: z.string().optional(),
      originalInvoiceId: z.number().optional(),
      returnReason: z.string().optional(),
      supervisorPin: z.string().optional(),
      allowInsufficientBundleStock: z.boolean().default(false), // Supervisor override
      shiftId: z.number().optional(), // POS shift reference
      lines: z.array(invoiceLineSchema),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // ── PIN Validation ──────────────────────────────────────────────────────
      const maxDiscountWithoutPin = 10;
      const [pinSetting] = await db.execute(sql`
        SELECT value FROM settings WHERE \`key\` = 'supervisor_pin' LIMIT 1
      `);
      const storedPin = (pinSetting as unknown as any[])[0]?.value;

      const hasBelowCostLine = input.lines.some(l => l.unitPrice < l.costPrice && l.costPrice > 0);
      const invoiceDiscountPct = input.discountPercent || 0;
      const lineMaxDiscount = Math.max(...input.lines.map(l => l.discountPercent || 0));
      const requiresPin = invoiceDiscountPct > maxDiscountWithoutPin
        || lineMaxDiscount > maxDiscountWithoutPin
        || hasBelowCostLine;

      if (requiresPin && storedPin) {
        if (!input.supervisorPin || input.supervisorPin !== storedPin) {
          throw new Error("PIN_REQUIRED: يتطلب هذا الإجراء PIN المشرف");
        }
        await writeAuditLog({
          userId: ctx.user?.id,
          userName: ctx.user?.name ?? undefined,
          action: hasBelowCostLine ? "BELOW_COST_SALE_APPROVED" : "HIGH_DISCOUNT_APPROVED",
          tableName: "sales_invoices",
          notes: `Discount: ${invoiceDiscountPct}%, BelowCost: ${hasBelowCostLine}`,
        });
      }

      // ── Credit Limit Check ──────────────────────────────────────────────────
      // ── Fetch Customer Details (type + credit limit) ─────────────────────────────────────────
      let customerType: string | null = null;
      if (input.customerId) {
        const [custResult] = await db.execute(sql`
          SELECT creditLimit, balance, customer_type FROM customers WHERE id = ${input.customerId}
        `);
        const cust = (custResult as unknown as any[])[0];
        customerType = cust?.customer_type ?? null;
        if (cust && input.paymentMethod === "credit" && cust.creditLimit > 0) {
          const newBalance = Number(cust.balance) + input.totalAmount;
          if (newBalance > Number(cust.creditLimit)) {
            throw new Error(`CREDIT_LIMIT_EXCEEDED: رصيد العميل ${newBalance.toFixed(2)} يتجاوز حد الائتمان ${Number(cust.creditLimit).toFixed(2)}`);
          }
        }
      }

      // ── Pre-validate Bundle Stock ───────────────────────────────────────────
      // For each bundle line, explode and check stock BEFORE inserting invoice
      const bundleExplosions: Map<number, Awaited<ReturnType<typeof explodeBundle>>> = new Map();

      for (const line of input.lines) {
        // Get item type + enterprise fields
        const [productRows] = await db.execute(sql`
          SELECT item_type, nameAr, allow_below_cost, max_discount_percent FROM products WHERE id = ${line.productId}
        `);
        const product = (productRows as unknown as any[])[0];
        if (!product) throw new Error(`الصنف ${line.productId} غير موجود`);

        // ── Item-level Below Cost Check ────────────────────────────────────────────────────
        if (input.type === 'sale' && line.unitPrice < line.costPrice && line.costPrice > 0) {
          const itemAllowBelowCost = Boolean(product.allow_below_cost);
          if (!itemAllowBelowCost) {
            throw new Error(`BELOW_COST_NOT_ALLOWED: الصنف "${product.nameAr}" لا يسمح بالبيع بأقل من التكلفة. سعر البيع: ${line.unitPrice}, التكلفة: ${line.costPrice}`);
          }
        }
        // ── Item-level Max Discount Check ────────────────────────────────────────────────────
        const itemMaxDiscount = Number(product.max_discount_percent ?? 100);
        const lineDiscount = Number(line.discountPercent || 0);
        if (itemMaxDiscount > 0 && itemMaxDiscount < 100 && lineDiscount > itemMaxDiscount) {
          throw new Error(`MAX_DISCOUNT_EXCEEDED: خصم الصنف "${product.nameAr}" (${lineDiscount}%) يتجاوز الحد الأقصى المسموح (${itemMaxDiscount}%)`);
        }

        // ── Stock Check for regular STOCK items ──────────────────────────────
        if (product.item_type !== 'bundle' && product.item_type !== 'service' && input.type === 'sale') {
          const [invRows] = await db.execute(sql`
            SELECT COALESCE(quantity, 0) as qty FROM inventory
            WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}
          `);
          const invQty = Number((invRows as unknown as any[])[0]?.qty || 0);
          if (invQty < line.quantity) {
            // Check if allowNegativeStock setting is enabled
            const [settingRows] = await db.execute(sql`SELECT value FROM settings WHERE \`key\` = 'allow_negative_stock'`);
            const allowNeg = (settingRows as unknown as any[])[0]?.value === '1';
            if (!allowNeg) {
              throw new Error(`INSUFFICIENT_STOCK: مخزون غير كافٍ للصنف "${product.nameAr}". متاح: ${invQty.toFixed(2)}, مطلوب: ${line.quantity}`);
            }
          }
        }

        if (product.item_type === 'bundle' && input.type === 'sale') {
          const explosion = await explodeBundle(line.productId, line.quantity, input.warehouseId);

          if (!explosion.stockSufficient && !input.allowInsufficientBundleStock) {
            const details = explosion.insufficientComponents
              .map(c => `${c.nameAr}: مطلوب ${c.required.toFixed(2)}, متاح ${c.available.toFixed(2)}`)
              .join(' | ');
            throw new Error(`INSUFFICIENT_BUNDLE_STOCK: مخزون غير كافٍ لـ Bundle "${explosion.bundleNameAr}". ${details}`);
          }

          if (!explosion.stockSufficient && input.allowInsufficientBundleStock && storedPin) {
            if (!input.supervisorPin || input.supervisorPin !== storedPin) {
              throw new Error("PIN_REQUIRED: تجاوز نقص مخزون Bundle يتطلب PIN المشرف");
            }
          }

          bundleExplosions.set(line.productId, explosion);
        }
      }

      // ── Generate Invoice Number ─────────────────────────────────────────────
      const [numResult] = await db.execute(sql`SELECT COUNT(*) + 1 as nextNum FROM sales_invoices WHERE type = ${input.type}`);
      const nextNum = Number((numResult as unknown as any[])[0]?.nextNum || 1);
      const prefix = input.type === "sale" ? "INV" : "RET";
      const invoiceNumber = `${prefix}-${String(nextNum).padStart(6, "0")}`;

      const remainingAmount = input.totalAmount - input.paidAmount;
      const status = input.paidAmount >= input.totalAmount ? "paid" :
                     input.paidAmount > 0 ? "partial" : "posted";

      // Phase 3 P1: Wrap all write operations in a single DB transaction so
      // that a failure at any step (line insert, stock deduction, GL entry)
      // rolls back the entire sale atomically.  The validation phase above
      // (PIN, credit limit, stock check, bundle explosions) runs BEFORE the
      // transaction to avoid holding row locks during those reads.
      let invoiceId!: number;
      let totalCost = 0;

      await (db as any).transaction(async (tx: any) => {
        // ── Insert Invoice ────────────────────────────────────────────────────
        const invoiceResult = await tx.insert(salesInvoices).values({
          invoiceNumber,
          type: input.type,
          invoiceCategory: input.invoiceCategory,
          customerId: input.customerId,
          warehouseId: input.warehouseId,
          salesRepId: input.salesRepId,
          invoiceDate: input.invoiceDate || new Date(),
          dueDate: input.dueDate,
          subtotal: String(input.subtotal),
          discountAmount: String(input.discountAmount),
          discountPercent: String(input.discountPercent),
          taxAmount: String(input.taxAmount),
          totalAmount: String(input.totalAmount),
          paidAmount: String(input.paidAmount),
          remainingAmount: String(remainingAmount),
          status,
          paymentMethod: input.paymentMethod,
          notes: input.notes,
          originalInvoiceId: input.originalInvoiceId,
          returnReason: input.returnReason,
          createdBy: ctx.user?.id,
          postedBy: ctx.user?.id,
          postedAt: new Date(),
        });

        invoiceId = (invoiceResult as any).insertId;

        // ── Process Lines ─────────────────────────────────────────────────────
        for (const line of input.lines) {
          const [productRows] = await tx.execute(sql`
            SELECT item_type, nameAr, pricing_mode FROM products WHERE id = ${line.productId}
          `);
          const product = (productRows as unknown as any[])[0];
          const itemType: string = product?.item_type || 'stock';

          let bundleCostSnapshot = 0;
          let isBundleLine = false;

          if (itemType === 'bundle' && input.type === 'sale') {
            isBundleLine = true;
            const explosion = bundleExplosions.get(line.productId)!;
            bundleCostSnapshot = explosion.totalBundleCost;
            totalCost += bundleCostSnapshot;

            await executeBundleStockDeduction(explosion, invoiceId, input.warehouseId, ctx.user?.id);

            await tx.execute(sql`
              INSERT INTO sales_invoice_lines
                (invoiceId, productId, quantity, unitPrice, costPrice, discountPercent, discountAmount,
                 taxRate, taxAmount, lineTotal, notes, is_bundle_line, bundle_cost_snapshot,
                 unit_id, unit_name, unit_conversion_ratio)
              VALUES (
                ${invoiceId}, ${line.productId}, ${String(line.quantity)},
                ${String(line.unitPrice)}, ${String(bundleCostSnapshot / line.quantity)},
                ${String(line.discountPercent)}, ${String(line.discountAmount)},
                ${String(line.taxRate)}, ${String(line.taxAmount)}, ${String(line.lineTotal)},
                ${line.notes ?? null}, 1, ${String(bundleCostSnapshot)},
                ${line.unitId ?? null}, ${line.unitName ?? null}, ${line.unitConversionRatio ?? 1}
              )
            `);

          } else if (itemType === 'service') {
            await tx.execute(sql`
              INSERT INTO sales_invoice_lines
                (invoiceId, productId, quantity, unitPrice, costPrice, discountPercent, discountAmount,
                 taxRate, taxAmount, lineTotal, notes, is_bundle_line, bundle_cost_snapshot,
                 unit_id, unit_name, unit_conversion_ratio)
              VALUES (
                ${invoiceId}, ${line.productId}, ${String(line.quantity)},
                ${String(line.unitPrice)}, 0,
                ${String(line.discountPercent)}, ${String(line.discountAmount)},
                ${String(line.taxRate)}, ${String(line.taxAmount)}, ${String(line.lineTotal)},
                ${line.notes ?? null}, 0, 0,
                ${line.unitId ?? null}, ${line.unitName ?? null}, ${line.unitConversionRatio ?? 1}
              )
            `);

          } else {
            // STOCK item
            const lineCost = line.costPrice * line.quantity;
            totalCost += lineCost;

            await tx.execute(sql`
              INSERT INTO sales_invoice_lines
                (invoiceId, productId, quantity, unitPrice, costPrice, discountPercent, discountAmount,
                 taxRate, taxAmount, lineTotal, notes, is_bundle_line, bundle_cost_snapshot,
                 unit_id, unit_name, unit_conversion_ratio)
              VALUES (
                ${invoiceId}, ${line.productId}, ${String(line.quantity)},
                ${String(line.unitPrice)}, ${String(line.costPrice)},
                ${String(line.discountPercent)}, ${String(line.discountAmount)},
                ${String(line.taxRate)}, ${String(line.taxAmount)}, ${String(line.lineTotal)},
                ${line.notes ?? null}, 0, 0,
                ${line.unitId ?? null}, ${line.unitName ?? null}, ${line.unitConversionRatio ?? 1}
              )
            `);

            // Phase 4: Pessimistic lock on inventory row before deduction
            await tx.execute(sql`
              SELECT quantity FROM inventory
              WHERE productId = ${line.productId} AND warehouseId = ${input.warehouseId}
              FOR UPDATE
            `);

            const qtyChange = input.type === "sale" ? -line.quantity : line.quantity;
            await tx.execute(sql`
              INSERT INTO inventory (productId, warehouseId, quantity, avgCost)
              VALUES (${line.productId}, ${input.warehouseId}, ${qtyChange}, ${line.costPrice})
              ON DUPLICATE KEY UPDATE quantity = quantity + ${qtyChange}
            `);

            await tx.insert(inventoryMovements).values({
              productId: line.productId,
              warehouseId: input.warehouseId,
              type: input.type === "sale" ? "out" : "return",
              quantity: String(Math.abs(qtyChange)),
              unitCost: String(line.costPrice),
              totalCost: String(lineCost),
              referenceType: "sales_invoice",
              referenceId: invoiceId,
              createdBy: ctx.user?.id,
            });
          }
        }

        // ── Update Customer Balance ───────────────────────────────────────────
        if (input.customerId && remainingAmount !== 0) {
          const balanceChange = input.type === "sale" ? remainingAmount : -remainingAmount;
          await tx.execute(sql`
            UPDATE customers SET balance = balance + ${balanceChange} WHERE id = ${input.customerId}
          `);
        }

        // ── GL Journal Entry (inside transaction) ─────────────────────────────
        if (input.type === "sale") {
          await postSaleJournalEntry({
            invoiceId,
            invoiceNumber,
            customerId: input.customerId,
            customerType,
            paymentMethod: input.paymentMethod,
            subtotal: input.subtotal,
            vatTotal: input.taxAmount,
            totalAmount: input.totalAmount,
            discountAmount: input.discountAmount,
            totalCost,
            createdBy: ctx.user?.id,
          }, tx);
        } else {
          await postReturnJournalEntry({
            invoiceId,
            invoiceNumber,
            customerId: input.customerId,
            customerType,
            paymentMethod: input.paymentMethod,
            totalAmount: input.totalAmount,
            vatTotal: input.taxAmount,
            subtotal: input.subtotal,
            discountAmount: input.discountAmount,
            totalCost,
            createdBy: ctx.user?.id,
          }, tx);
        }
        // Transaction commits here. If any step threw, everything rolls back.
      });

      // ── Audit Log ───────────────────────────────────────────────────────────
      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: input.type === "sale" ? "CREATE_SALE" : "CREATE_RETURN",
        tableName: "sales_invoices",
        recordId: invoiceId,
         newValues: { invoiceNumber, totalAmount: input.totalAmount, customerId: input.customerId },
      }).catch(() => {});
      // ── Record Profit Facts ─────────────────────────────────────────────────
      recordProfitFacts(invoiceId).catch(e =>
        console.error("[Profitability] recordProfitFacts failed:", e)
      );
      return { id: invoiceId, invoiceNumber };
    }),

  cancelInvoice: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await guardSalesInvoiceImmutable(input.id, "delete");
      await db.execute(sql`UPDATE sales_invoices SET status = 'cancelled' WHERE id = ${input.id}`);
      await writeAuditLog({
        userId: ctx.user?.id,
        userName: ctx.user?.name ?? undefined,
        action: "CANCEL_INVOICE",
        tableName: "sales_invoices",
        recordId: input.id,
      }).catch(() => {});
      return { success: true };
    }),

  getNextNumber: protectedProcedure
    .input(z.enum(["sale", "return"]))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [result] = await db.execute(sql`SELECT COUNT(*) + 1 as nextNum FROM sales_invoices WHERE type = ${input}`);
      const nextNum = Number((result as unknown as any[])[0]?.nextNum || 1);
      const prefix = input === "sale" ? "INV" : "RET";
      return `${prefix}-${String(nextNum).padStart(6, "0")}`;
    }),

  // Get last selling price for a product (optionally filtered by customer)
  getLastSellingPrice: protectedProcedure
    .input(z.object({
      productId: z.number(),
      customerId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT sil.unitPrice, sil.discountPercent, sil.unit_name, si.invoiceDate, si.invoiceNumber
        FROM sales_invoice_lines sil
        JOIN sales_invoices si ON sil.invoiceId = si.id
        WHERE sil.productId = ${input.productId}
          AND si.type = 'sale'
          AND si.status IN ('posted', 'paid', 'partial')
          ${input.customerId ? sql`AND si.customerId = ${input.customerId}` : sql``}
        ORDER BY si.invoiceDate DESC
        LIMIT 1
      `);
      const row = (rows as unknown as any[])[0];
      if (!row) return null;
      return {
        unitPrice: Number(row.unitPrice),
        discountPercent: Number(row.discountPercent),
        unitName: row.unit_name,
        invoiceDate: row.invoiceDate,
        invoiceNumber: row.invoiceNumber,
      };
    }),

  // Get product units for unit selector in invoice lines
  getProductUnitsForSale: protectedProcedure
    .input(z.object({ productId: z.number(), customerType: z.enum(['retail','wholesale']).optional(), warehouseId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Fetch units + inventory avgCost (moving average) in one query
      const [rows] = await db.execute(sql`
        SELECT pu.id, pu.unit_name as unitName, pu.conversion_ratio as conversionRatio,
               pu.barcode, pu.is_base_unit as isBaseUnit, pu.is_default_sales as isDefaultSales,
               pu.retail_price as retailPrice, pu.wholesale_price as wholesalePrice,
               pu.distributor_price as distributorPrice, pu.min_price as minPrice,
               p.costPrice,
               COALESCE(
                 (SELECT avgCost FROM inventory
                  WHERE productId = p.id
                    AND (${input.warehouseId ?? 0} = 0 OR warehouseId = ${input.warehouseId ?? 0})
                  ORDER BY updatedAt DESC LIMIT 1),
                 p.costPrice, 0
               ) as avgCostFromInventory
        FROM product_units pu
        JOIN products p ON pu.product_id = p.id
        WHERE pu.product_id = ${input.productId} AND pu.is_active = 1
        ORDER BY pu.conversion_ratio ASC
      `);
      const customerType = input.customerType ?? 'retail';
      return (rows as unknown as any[]).map(r => {
        const retailP = Number(r.retailPrice);
        const wholesaleP = Number(r.wholesalePrice);
        const convRatio = Number(r.conversionRatio);
        // Suggested price based on customer type (stored per unit, not calculated)
        const suggestedPrice = customerType === 'wholesale' ? wholesaleP : retailP;
        // Cost: use inventory.avgCost (moving average) × conversion ratio
        // Falls back to products.costPrice only if no inventory record exists
        const baseAvgCost = Number(r.avgCostFromInventory);
        const costPrice = baseAvgCost * convRatio;
        return {
          id: r.id,
          unitName: r.unitName,
          barcode: r.barcode ?? null,
          conversionRatio: convRatio,
          isBaseUnit: Boolean(r.isBaseUnit),
          isDefaultSales: Boolean(r.isDefaultSales),
          retailPrice: retailP,
          wholesalePrice: wholesaleP,
          distributorPrice: Number(r.distributorPrice),
          minPrice: Number(r.minPrice),
          suggestedPrice,
          costPrice,
        };
      });
    }),
    // Get current stock for a product in a warehouse
  getProductStock: protectedProcedure
    .input(z.object({ productId: z.number(), warehouseId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT COALESCE(quantity, 0) as qty, COALESCE(avgCost, 0) as avgCost
        FROM inventory
        WHERE productId = ${input.productId} AND warehouseId = ${input.warehouseId}
      `);
      const row = (rows as unknown as any[])[0];
      return { qty: Number(row?.qty || 0), avgCost: Number(row?.avgCost || 0) };
    }),

  // ─── Customer Detail Panel ─────────────────────────────────────────────────
  getCustomerDetails: protectedProcedure
    .input(z.number())
    .query(async ({ input: customerId }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [custRows] = await db.execute(sql`
        SELECT id, nameAr, nameEn, phone, creditLimit, creditDays, balance,
               creditBalance, blockCustomer, allowCreditSales, taxNumber, paymentTermsDays
        FROM customers WHERE id = ${customerId}
      `);
      const cust = (custRows as unknown as any[])[0];
      if (!cust) throw new Error("Customer not found");
      // Unpaid invoices for mini aging
      const [invRows] = await db.execute(sql`
        SELECT id, invoiceNumber, invoiceDate, dueDate, totalAmount, paidAmount,
               DATEDIFF(CURDATE(), COALESCE(dueDate, invoiceDate)) as daysOverdue
        FROM sales_invoices
        WHERE customerId = ${customerId}
          AND status IN ('posted','partial')
          AND (totalAmount - paidAmount) > 0
        ORDER BY invoiceDate ASC LIMIT 10
      `);
      const unpaidInvoices = (invRows as unknown as any[]).map(r => ({
        id: Number(r.id),
        invoiceNumber: String(r.invoiceNumber),
        invoiceDate: String(r.invoiceDate),
        dueDate: r.dueDate ? String(r.dueDate) : null,
        totalAmount: Number(r.totalAmount),
        paidAmount: Number(r.paidAmount),
        outstanding: Number(r.totalAmount) - Number(r.paidAmount),
        daysOverdue: Number(r.daysOverdue || 0),
      }));
      const aging = { current: 0, days30: 0, days60: 0, days90: 0, over90: 0 };
      for (const inv of unpaidInvoices) {
        const amt = inv.outstanding;
        if (inv.daysOverdue <= 0) aging.current += amt;
        else if (inv.daysOverdue <= 30) aging.days30 += amt;
        else if (inv.daysOverdue <= 60) aging.days60 += amt;
        else if (inv.daysOverdue <= 90) aging.days90 += amt;
        else aging.over90 += amt;
      }
      // Last selling prices (recent, deduplicated by product)
      const [priceRows] = await db.execute(sql`
        SELECT sil.productId, p.nameAr, sil.unitPrice, si.invoiceDate
        FROM sales_invoice_lines sil
        JOIN sales_invoices si ON si.id = sil.invoiceId
        JOIN products p ON p.id = sil.productId
        WHERE si.customerId = ${customerId} AND si.status IN ('posted','paid')
        ORDER BY si.invoiceDate DESC LIMIT 20
      `);
      const lastPrices: Record<number, { nameAr: string; unitPrice: number; invoiceDate: string }> = {};
      for (const r of (priceRows as unknown as any[])) {
        if (!lastPrices[r.productId]) {
          lastPrices[r.productId] = { nameAr: r.nameAr, unitPrice: Number(r.unitPrice), invoiceDate: String(r.invoiceDate) };
        }
      }
      return {
        id: Number(cust.id),
        nameAr: String(cust.nameAr),
        nameEn: cust.nameEn ? String(cust.nameEn) : null,
        phone: cust.phone ? String(cust.phone) : null,
        creditLimit: Number(cust.creditLimit || 0),
        creditDays: Number(cust.creditDays || 0),
        balance: Number(cust.balance || 0),
        creditBalance: Number(cust.creditBalance || 0),
        remainingCredit: Number(cust.creditLimit || 0) - Number(cust.balance || 0),
        blockCustomer: Boolean(cust.blockCustomer),
        allowCreditSales: Boolean(cust.allowCreditSales),
        taxNumber: cust.taxNumber ? String(cust.taxNumber) : null,
        aging,
        unpaidInvoices,
        lastPrices: Object.entries(lastPrices).map(([productId, data]) => ({ productId: Number(productId), ...data })),
      };
    }),

  // ─── Period / VAT Check ────────────────────────────────────────────────────
  checkPeriodOpen: protectedProcedure
    .input(z.object({ invoiceDate: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { open: true, reason: null };
      const [apRows] = await db.execute(sql`
        SELECT periodName, status FROM accounting_periods
        WHERE startDate <= ${input.invoiceDate} AND endDate >= ${input.invoiceDate} LIMIT 1
      `);
      const ap = (apRows as unknown as any[])[0];
      if (ap && ap.status !== 'open') {
        return { open: false, reason: `الفترة المحاسبية "${ap.periodName}" مغلقة` };
      }
      const [vpRows] = await db.execute(sql`
        SELECT periodName, status FROM vat_periods
        WHERE fromDate <= ${input.invoiceDate} AND toDate >= ${input.invoiceDate} LIMIT 1
      `);
      const vp = (vpRows as unknown as any[])[0];
      if (vp && ['filed', 'paid'].includes(vp.status)) {
        return { open: false, reason: `فترة الضريبة "${vp.periodName}" تم تقديمها — لا يمكن التعديل` };
      }
      return { open: true, reason: null };
    }),

  // ─── Invoice Margin (Quick Drawer) ──────────────────────────────────────────
  getInvoiceMargin: protectedProcedure
    .input(z.object({
      lines: z.array(z.object({
        productId: z.number(),
        quantity: z.number(),
        unitPrice: z.number(),
        costPrice: z.number(),
        discountPercent: z.number().default(0),
        discountAmount: z.number().default(0),
        lineTotal: z.number(),
        itemType: z.string().default('stock'),
        isBundleLine: z.boolean().default(false),
        bundleCostSnapshot: z.number().default(0),
      })),
      subtotal: z.number(),
      discountAmount: z.number().default(0),
      taxAmount: z.number().default(0),
      totalAmount: z.number(),
    }))
    .query(async ({ input }) => {
      let totalRevenue = 0;
      let totalCost = 0;
      for (const line of input.lines) {
        if (line.productId === 0) continue;
        const gross = line.quantity * line.unitPrice;
        const discAmt = line.discountAmount > 0 ? line.discountAmount : (gross * line.discountPercent) / 100;
        const net = gross - discAmt;
        totalRevenue += net;
        if (line.isBundleLine) {
          totalCost += line.bundleCostSnapshot;
        } else if (line.itemType !== 'service') {
          totalCost += line.costPrice * line.quantity;
        }
      }
      const grossProfit = totalRevenue - totalCost;
      const marginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
      return {
        totalRevenue,
        totalCost,
        grossProfit,
        marginPct: Number(marginPct.toFixed(2)),
        lineCount: input.lines.filter(l => l.productId > 0).length,
      };
    }),

  // ─── Open Invoices for Customer (Quick Drawer) ────────────────────────────
  getCustomerOpenInvoices: protectedProcedure
    .input(z.object({
      customerId: z.number(),
      limit: z.number().default(8),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT id, invoiceNumber, invoiceDate, dueDate, totalAmount, paidAmount,
               (totalAmount - paidAmount) as outstanding,
               DATEDIFF(CURDATE(), COALESCE(dueDate, invoiceDate)) as daysOverdue,
               status
        FROM sales_invoices
        WHERE customerId = ${input.customerId}
          AND status IN ('posted','partial')
          AND (totalAmount - paidAmount) > 0.01
        ORDER BY invoiceDate ASC
        LIMIT ${input.limit}
      `);
      return (rows as unknown as any[]).map(r => ({
        id: Number(r.id),
        invoiceNumber: String(r.invoiceNumber),
        invoiceDate: String(r.invoiceDate),
        dueDate: r.dueDate ? String(r.dueDate) : null,
        totalAmount: Number(r.totalAmount),
        paidAmount: Number(r.paidAmount),
        outstanding: Number(r.outstanding),
        daysOverdue: Number(r.daysOverdue || 0),
        status: String(r.status),
        isOverdue: Number(r.daysOverdue || 0) > 0,
      }));
    }),

  // ─── Item Movement Summary (Quick Drawer) ─────────────────────────────────
  getItemMovementSummary: protectedProcedure
    .input(z.object({
      productId: z.number(),
      warehouseId: z.number().optional(),
      limit: z.number().default(5),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql`
        SELECT im.type, im.quantity, im.unitCost, im.totalCost, im.createdAt,
               im.referenceType, im.referenceId
        FROM inventory_movements im
        WHERE im.productId = ${input.productId}
          ${input.warehouseId ? sql`AND im.warehouseId = ${input.warehouseId}` : sql``}
        ORDER BY im.createdAt DESC
        LIMIT ${input.limit}
      `);
      const [stockRows] = await db.execute(sql`
        SELECT COALESCE(SUM(quantity), 0) as totalStock,
               COALESCE(MAX(avgCost), 0) as avgCost
        FROM inventory
        WHERE productId = ${input.productId}
          ${input.warehouseId ? sql`AND warehouseId = ${input.warehouseId}` : sql``}
      `);
      const stockInfo = (stockRows as unknown as any[])[0];
      return {
        movements: (rows as unknown as any[]).map(r => ({
          type: String(r.type),
          quantity: Number(r.quantity),
          unitCost: Number(r.unitCost),
          totalCost: Number(r.totalCost),
          createdAt: String(r.createdAt),
          referenceType: String(r.referenceType),
          referenceId: Number(r.referenceId),
        })),
        currentStock: Number(stockInfo?.totalStock || 0),
        avgCost: Number(stockInfo?.avgCost || 0),
      };
    }),

  getSalesReps: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.execute(sql`SELECT id, nameAr, nameEn FROM sales_reps WHERE isActive = 1 ORDER BY nameAr`);
    return (rows as unknown as any[])[0] as { id: number; nameAr: string; nameEn: string }[];
  }),

  // ─── Edit Posted Invoice (Reversal + Audit Trail) ─────────────────────────
  editPostedInvoice: protectedProcedure.input(z.object({
      invoiceId: z.number(),
      reason: z.string().min(3),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      // Phase 2B: Guard — verify the invoice is in a locked state before
      // triggering a reversal.  editPostedInvoice intentionally operates on
      // posted invoices, so the guard here confirms the invoice exists AND is
      // posted (not already reversed, cancelled, or draft).
      // The guard throws FORBIDDEN for non-locked statuses; we catch that and
      // re-throw with a more user-friendly message for the draft case.
      await guardSalesInvoiceImmutable(input.invoiceId, "update");

      // Check period open for the invoice date
      const [invDateRows] = await db.execute(sql`
        SELECT invoiceDate FROM sales_invoices WHERE id = ${input.invoiceId}
      `);
      const invDate = (invDateRows as unknown as any[])[0]?.invoiceDate;
      if (invDate) {
        const dateStr = new Date(invDate).toISOString().split('T')[0];
        const [apRows] = await db.execute(sql`
          SELECT periodName, status FROM accounting_periods
          WHERE startDate <= ${dateStr} AND endDate >= ${dateStr} LIMIT 1
        `);
        const ap = (apRows as unknown as any[])[0];
        if (ap && ap.status !== 'open') {
          throw new Error(`الفترة المحاسبية "${ap.periodName}" مغلقة — لا يمكن التعديل`);
        }
        const [vpRows] = await db.execute(sql`
          SELECT periodName, status FROM vat_periods
          WHERE fromDate <= ${dateStr} AND toDate >= ${dateStr} LIMIT 1
        `);
        const vp = (vpRows as unknown as any[])[0];
        if (vp && ['filed', 'paid'].includes(vp.status)) {
          throw new Error(`فترة الضريبة "${vp.periodName}" تم تقديمها — لا يمكن التعديل`);
        }
      }
      // Reverse the invoice
      const reversalResult = await reverseSalesInvoice(
        input.invoiceId,
        input.reason,
        ctx.user?.id ?? undefined,
        ctx.user?.name ?? undefined
      );
      // Write audit log
      await writeAuditLog({
        userId: ctx.user?.id ?? undefined,
        userName: ctx.user?.name ?? undefined,
        action: 'EDIT_POSTED_INVOICE',
        tableName: 'sales_invoices',
        notes: `Invoice #${input.invoiceId} reversed for edit. Reason: ${input.reason}. Reversal ID: ${reversalResult.reversalId}`,
      });
      return {
        success: true,
        reversalInvoiceId: reversalResult.reversalId,
        message: 'تم إلغاء الفاتورة الأصلية. يمكنك الآن إنشاء الفاتورة المصحَّحة.',
      };
    }),
});
