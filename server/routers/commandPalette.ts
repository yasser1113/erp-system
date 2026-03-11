/**
 * Global Command Palette Router — Role-Aware Search API
 * ─────────────────────────────────────────────────────────────────────────────
 * Provides unified search across:
 *   1. Static commands (screens + reports) — filtered by user role
 *   2. Dynamic data (customers, suppliers, items, invoices)
 *
 * Performance target: < 200ms total response time
 * Security: Role-based command visibility, no permission bypass
 */

import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ─────────────────────────────────────────────────────────────────────────────
// Static Command Registry (screens + reports + actions)
// ─────────────────────────────────────────────────────────────────────────────

type CommandRole = "cashier" | "sales" | "accountant" | "manager" | "admin" | "warehouse" | "user";

interface StaticCommand {
  id: string;
  label: string;
  labelEn: string;
  category: "screen" | "report" | "action";
  path?: string;
  icon: string;
  keywords: string[];
  allowedRoles: CommandRole[];
  requiresPermission?: string;
  shortcut?: string;
}

const STATIC_COMMANDS: StaticCommand[] = [
  // ── Screens ────────────────────────────────────────────────────────────────
  {
    id: "screen:dashboard",
    label: "لوحة التحكم",
    labelEn: "Dashboard",
    category: "screen",
    path: "/dashboard",
    icon: "LayoutDashboard",
    keywords: ["لوحة", "dashboard", "رئيسية", "home"],
    allowedRoles: ["cashier", "sales", "accountant", "manager", "admin", "warehouse", "user"],
  },
  {
    id: "screen:pos",
    label: "نقطة البيع",
    labelEn: "Point of Sale",
    category: "screen",
    path: "/pos",
    icon: "ShoppingCart",
    keywords: ["pos", "نقطة البيع", "كاشير", "بيع سريع"],
    allowedRoles: ["cashier", "sales", "manager", "admin"],
  },
  {
    id: "screen:sales",
    label: "فواتير المبيعات",
    labelEn: "Sales Invoices",
    category: "screen",
    path: "/sales",
    icon: "FileText",
    keywords: ["مبيعات", "فواتير", "sales", "invoices"],
    allowedRoles: ["sales", "accountant", "manager", "admin"],
  },
  {
    id: "screen:sales-create",
    label: "فاتورة مبيعات جديدة",
    labelEn: "New Sales Invoice",
    category: "action",
    path: "/sales/create",
    icon: "Plus",
    keywords: ["فاتورة جديدة", "new invoice", "إنشاء فاتورة", "بيع"],
    allowedRoles: ["sales", "manager", "admin"],
    requiresPermission: "canCreate",
    shortcut: "Ctrl+N",
  },
  {
    id: "screen:purchases",
    label: "فواتير المشتريات",
    labelEn: "Purchase Invoices",
    category: "screen",
    path: "/purchases",
    icon: "Package",
    keywords: ["مشتريات", "purchases", "موردين", "فواتير شراء"],
    allowedRoles: ["accountant", "manager", "admin", "warehouse"],
  },
  {
    id: "screen:products",
    label: "الأصناف والمخزون",
    labelEn: "Products & Inventory",
    category: "screen",
    path: "/products",
    icon: "Box",
    keywords: ["أصناف", "مخزون", "products", "inventory", "items"],
    allowedRoles: ["sales", "accountant", "manager", "admin", "warehouse", "user"],
  },
  {
    id: "screen:customers",
    label: "العملاء",
    labelEn: "Customers",
    category: "screen",
    path: "/customers",
    icon: "Users",
    keywords: ["عملاء", "customers", "clients"],
    allowedRoles: ["sales", "accountant", "manager", "admin"],
  },
  {
    id: "screen:suppliers",
    label: "الموردون",
    labelEn: "Suppliers",
    category: "screen",
    path: "/suppliers",
    icon: "Truck",
    keywords: ["موردون", "suppliers", "vendors"],
    allowedRoles: ["accountant", "manager", "admin", "warehouse"],
  },
  {
    id: "screen:payments",
    label: "سندات القبض والصرف",
    labelEn: "Payment Vouchers",
    category: "screen",
    path: "/payments",
    icon: "CreditCard",
    keywords: ["مدفوعات", "payments", "سندات", "قبض", "صرف"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "screen:accounting",
    label: "المحاسبة",
    labelEn: "Accounting",
    category: "screen",
    path: "/accounting",
    icon: "BookOpen",
    keywords: ["محاسبة", "accounting", "قيود", "حسابات"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "screen:inventory",
    label: "حركة المخزون",
    labelEn: "Inventory Movements",
    category: "screen",
    path: "/inventory",
    icon: "ArrowLeftRight",
    keywords: ["حركة مخزون", "inventory", "movements", "مستودع"],
    allowedRoles: ["manager", "admin", "warehouse"],
  },
  {
    id: "screen:users",
    label: "إدارة المستخدمين",
    labelEn: "User Management",
    category: "screen",
    path: "/users",
    icon: "UserCog",
    keywords: ["مستخدمين", "users", "صلاحيات", "permissions"],
    allowedRoles: ["admin"],
  },
  // ── Reports ────────────────────────────────────────────────────────────────
  {
    id: "report:profitability",
    label: "تقارير الربحية",
    labelEn: "Profitability Reports",
    category: "report",
    path: "/profitability",
    icon: "TrendingUp",
    keywords: ["ربحية", "profit", "هامش", "margin", "تقارير"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "report:aging",
    label: "تقرير الأعمار",
    labelEn: "Aging Report",
    category: "report",
    path: "/aging-report",
    icon: "Clock",
    keywords: ["أعمار", "aging", "ديون", "مستحقات", "AR"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "report:vat",
    label: "تقارير ضريبة القيمة المضافة",
    labelEn: "VAT Reports",
    category: "report",
    path: "/vat-zatca",
    icon: "ShieldCheck",
    keywords: ["ضريبة", "VAT", "ZATCA", "قيمة مضافة"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "report:reconciliation",
    label: "المطابقة وسلامة البيانات",
    labelEn: "Reconciliation",
    category: "report",
    path: "/reconciliation",
    icon: "CheckSquare",
    keywords: ["مطابقة", "reconciliation", "سلامة", "integrity"],
    allowedRoles: ["accountant", "manager", "admin"],
  },
  {
    id: "report:pos-reports",
    label: "تقارير نقطة البيع",
    labelEn: "POS Reports",
    category: "report",
    path: "/pos-reports",
    icon: "BarChart2",
    keywords: ["تقارير POS", "pos reports", "مبيعات يومية"],
    allowedRoles: ["cashier", "sales", "manager", "admin"],
  },
  {
    id: "report:audit",
    label: "سجل التدقيق",
    labelEn: "Audit Log",
    category: "report",
    path: "/audit-log",
    icon: "Shield",
    keywords: ["تدقيق", "audit", "سجل", "log", "تاريخ"],
    allowedRoles: ["manager", "admin"],
  },
  {
    id: "report:stock-card",
    label: "كارت الصنف",
    labelEn: "Stock Card",
    category: "report",
    path: "/stock-card",
    icon: "FileSearch",
    keywords: ["كارت صنف", "stock card", "حركة صنف"],
    allowedRoles: ["sales", "accountant", "manager", "admin", "warehouse"],
  },
  // ── Actions ────────────────────────────────────────────────────────────────
  {
    id: "action:new-customer",
    label: "عميل جديد",
    labelEn: "New Customer",
    category: "action",
    path: "/customers?action=new",
    icon: "UserPlus",
    keywords: ["عميل جديد", "new customer", "إضافة عميل"],
    allowedRoles: ["sales", "manager", "admin"],
    requiresPermission: "canCreate",
  },
  {
    id: "action:new-supplier",
    label: "مورد جديد",
    labelEn: "New Supplier",
    category: "action",
    path: "/suppliers?action=new",
    icon: "TruckPlus",
    keywords: ["مورد جديد", "new supplier", "إضافة مورد"],
    allowedRoles: ["accountant", "manager", "admin"],
    requiresPermission: "canCreate",
  },
  {
    id: "action:new-product",
    label: "صنف جديد",
    labelEn: "New Product",
    category: "action",
    path: "/products?action=new",
    icon: "PackagePlus",
    keywords: ["صنف جديد", "new product", "إضافة صنف"],
    allowedRoles: ["manager", "admin", "warehouse"],
    requiresPermission: "canCreate",
  },
  {
    id: "action:journal-entry",
    label: "قيد يومية جديد",
    labelEn: "New Journal Entry",
    category: "action",
    path: "/accounting?action=new-journal",
    icon: "BookPlus",
    keywords: ["قيد", "journal", "يومية", "محاسبة"],
    allowedRoles: ["accountant", "manager", "admin"],
    requiresPermission: "canCreate",
  },
  {
    id: "action:settings",
    label: "إعدادات النظام",
    labelEn: "System Settings",
    category: "action",
    path: "/settings",
    icon: "Settings",
    keywords: ["إعدادات", "settings", "تكوين", "configuration"],
    allowedRoles: ["admin"],
  },
  {
    id: "action:alerts",
    label: "مركز التنبيهات",
    labelEn: "Alerts Center",
    category: "action",
    path: "/alerts",
    icon: "Bell",
    keywords: ["تنبيهات", "alerts", "إشعارات", "notifications"],
    allowedRoles: ["cashier", "sales", "accountant", "manager", "admin", "warehouse"],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Role hierarchy (higher index = more permissions)
// ─────────────────────────────────────────────────────────────────────────────
const ROLE_HIERARCHY: Record<string, number> = {
  cashier: 1,
  user: 1,
  warehouse: 2,
  sales: 3,
  accountant: 4,
  manager: 5,
  admin: 6,
};

function isRoleAllowed(userRole: string, allowedRoles: CommandRole[]): boolean {
  // Admin always has access
  if (userRole === "admin") return true;
  return allowedRoles.includes(userRole as CommandRole);
}

// Multi-token search: all tokens must match at least one field
function multiTokenMatch(tokens: string[], command: StaticCommand): boolean {
  return tokens.every(token => {
    const t = token.toLowerCase();
    return (
      command.label.toLowerCase().includes(t) ||
      command.labelEn.toLowerCase().includes(t) ||
      command.keywords.some(k => k.toLowerCase().includes(t)) ||
      command.category.toLowerCase().includes(t)
    );
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────────────
export const commandPaletteRouter = router({

  /**
   * Main search endpoint — combines static commands + dynamic data
   * Performance target: < 200ms
   */
  search: protectedProcedure
    .input(z.object({
      query: z.string().max(100).default(""),
      limit: z.number().min(1).max(50).default(20),
    }))
    .query(async ({ input, ctx }) => {
      const startTime = Date.now();
      const userRole = ctx.user.role ?? "user";
      const query = input.query.trim();
      const tokens = query.length > 0
        ? query.split(/\s+/).filter(t => t.length > 0)
        : [];

      // ── 1. Static Commands (in-memory, O(n) — always < 1ms) ──────────────
      const filteredCommands = STATIC_COMMANDS
        .filter(cmd => isRoleAllowed(userRole, cmd.allowedRoles))
        .filter(cmd => tokens.length === 0 || multiTokenMatch(tokens, cmd))
        .slice(0, 12)
        .map(cmd => ({
          type: "command" as const,
          id: cmd.id,
          label: cmd.label,
          labelEn: cmd.labelEn,
          category: cmd.category,
          path: cmd.path,
          icon: cmd.icon,
          shortcut: cmd.shortcut,
          meta: null,
        }));

      // ── 2. Dynamic Data (DB queries — only when query >= 2 chars) ─────────
      let customers: any[] = [];
      let suppliers: any[] = [];
      let items: any[] = [];
      let invoices: any[] = [];

      if (query.length >= 2) {
        const db = await getDb();
        if (db) {
          const searchPattern = `%${query}%`;
          const dynamicLimit = Math.ceil(input.limit / 4);

          // Run all DB queries in parallel for performance
          const [custRows, suppRows, itemRows, invRows] = await Promise.all([
            // Customers (visible to sales+)
            isRoleAllowed(userRole, ["sales", "accountant", "manager", "admin"])
              ? db.execute(sql`
                  SELECT id, nameAr, phone, balance
                  FROM customers
                  WHERE isActive = 1 AND (nameAr LIKE ${searchPattern} OR phone LIKE ${searchPattern} OR code LIKE ${searchPattern})
                  LIMIT ${dynamicLimit}
                `)
              : Promise.resolve([]),

            // Suppliers (visible to accountant+)
            isRoleAllowed(userRole, ["accountant", "manager", "admin", "warehouse"])
              ? db.execute(sql`
                  SELECT id, nameAr, phone
                  FROM suppliers
                  WHERE isActive = 1 AND (nameAr LIKE ${searchPattern} OR phone LIKE ${searchPattern} OR code LIKE ${searchPattern})
                  LIMIT ${dynamicLimit}
                `)
              : Promise.resolve([]),

            // Items (visible to all)
            db.execute(sql`
              SELECT id, nameAr, sku, barcode, salePrice, stockQuantity
              FROM products
              WHERE isActive = 1 AND (nameAr LIKE ${searchPattern} OR sku LIKE ${searchPattern} OR barcode LIKE ${searchPattern})
              LIMIT ${dynamicLimit}
            `),

            // Invoices — only if query looks like invoice number or >= 3 chars
            (query.length >= 3 && isRoleAllowed(userRole, ["sales", "accountant", "manager", "admin"]))
              ? db.execute(sql`
                  SELECT si.id, si.invoiceNumber, si.total, si.status, si.invoiceDate,
                         c.nameAr as customerName
                  FROM sales_invoices si
                  LEFT JOIN customers c ON si.customerId = c.id
                  WHERE si.invoiceNumber LIKE ${searchPattern}
                     OR c.nameAr LIKE ${searchPattern}
                  ORDER BY si.invoiceDate DESC
                  LIMIT ${dynamicLimit}
                `)
              : Promise.resolve([]),
          ]);

          const toArr = (r: any) => Array.isArray(r) ? r : ((r as any)?.rows ?? []);

          customers = toArr(custRows).map((r: any) => ({
            type: "customer" as const,
            id: `customer:${r.id}`,
            label: r.nameAr,
            labelEn: r.nameAr,
            category: "customer" as const,
            path: `/customers?id=${r.id}`,
            icon: "User",
            shortcut: null,
            meta: r.phone ? `📞 ${r.phone}` : null,
          }));

          suppliers = toArr(suppRows).map((r: any) => ({
            type: "supplier" as const,
            id: `supplier:${r.id}`,
            label: r.nameAr,
            labelEn: r.nameAr,
            category: "supplier" as const,
            path: `/suppliers?id=${r.id}`,
            icon: "Truck",
            shortcut: null,
            meta: r.phone ? `📞 ${r.phone}` : null,
          }));

          items = toArr(itemRows).map((r: any) => ({
            type: "item" as const,
            id: `item:${r.id}`,
            label: r.nameAr,
            labelEn: r.nameAr,
            category: "item" as const,
            path: `/products?id=${r.id}`,
            icon: "Box",
            shortcut: null,
            meta: r.sku ? `SKU: ${r.sku}` : (r.barcode ? `Barcode: ${r.barcode}` : null),
          }));

          invoices = toArr(invRows).map((r: any) => ({
            type: "invoice" as const,
            id: `invoice:${r.id}`,
            label: `فاتورة ${r.invoiceNumber}`,
            labelEn: `Invoice ${r.invoiceNumber}`,
            category: "invoice" as const,
            path: `/sales?invoice=${r.id}`,
            icon: "FileText",
            shortcut: null,
            meta: r.customerName ? `👤 ${r.customerName} — ${Number(r.total || 0).toFixed(2)} ر.س` : null,
          }));
        }
      }

      // ── 3. Merge & prioritize results ────────────────────────────────────
      // Order: commands → items → customers → invoices → suppliers
      const results = [
        ...filteredCommands,
        ...items.slice(0, 5),
        ...customers.slice(0, 4),
        ...invoices.slice(0, 4),
        ...suppliers.slice(0, 3),
      ].slice(0, input.limit);

      const elapsed = Date.now() - startTime;

      return {
        results,
        query,
        userRole,
        totalCommands: filteredCommands.length,
        totalDynamic: customers.length + suppliers.length + items.length + invoices.length,
        performanceMs: elapsed,
        withinTarget: elapsed < 200,
      };
    }),

  /**
   * Get role-specific command list (for initial palette open with no query)
   * Returns pinned/recent commands for the user's role
   */
  getQuickAccess: protectedProcedure
    .query(async ({ ctx }) => {
      const userRole = ctx.user.role ?? "user";

      // Role-specific quick access commands
      const quickAccessByRole: Record<string, string[]> = {
        cashier: ["screen:pos", "report:pos-reports", "action:alerts"],
        sales: ["screen:sales-create", "screen:pos", "screen:customers", "screen:sales", "report:aging"],
        warehouse: ["screen:products", "screen:inventory", "screen:purchases"],
        accountant: ["screen:accounting", "screen:payments", "report:profitability", "report:vat", "report:aging"],
        manager: ["screen:dashboard", "screen:sales", "report:profitability", "report:aging", "screen:accounting", "report:audit"],
        admin: ["screen:dashboard", "screen:users", "action:settings", "report:reconciliation", "report:audit"],
        user: ["screen:dashboard", "screen:products"],
      };

      const quickIds = quickAccessByRole[userRole] ?? quickAccessByRole["user"];

      const quickCommands = quickIds
        .map(id => STATIC_COMMANDS.find(c => c.id === id))
        .filter(Boolean)
        .filter(cmd => isRoleAllowed(userRole, cmd!.allowedRoles))
        .map(cmd => ({
          type: "command" as const,
          id: cmd!.id,
          label: cmd!.label,
          labelEn: cmd!.labelEn,
          category: cmd!.category,
          path: cmd!.path,
          icon: cmd!.icon,
          shortcut: cmd!.shortcut,
          meta: null,
        }));

      // Also return all allowed commands for the role (for full browse)
      const allAllowed = STATIC_COMMANDS
        .filter(cmd => isRoleAllowed(userRole, cmd.allowedRoles))
        .map(cmd => ({
          id: cmd.id,
          label: cmd.label,
          category: cmd.category,
          path: cmd.path,
          icon: cmd.icon,
        }));

      return {
        quickAccess: quickCommands,
        allCommands: allAllowed,
        userRole,
        totalAllowed: allAllowed.length,
      };
    }),
});
