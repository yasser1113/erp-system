/**
 * ═══════════════════════════════════════════════════════════════════
 *  ERP GLOBAL KEYBOARD SHORTCUT REGISTRY  v2.0
 *  Single source of truth for ALL keyboard shortcuts in the system.
 *
 *  Rules:
 *  1. No screen may override these definitions.
 *  2. No duplicate key assignments allowed (enforced at build time).
 *  3. Role-based restrictions apply at the handler level.
 *  4. Critical actions require proper permissions before execution.
 *
 *  F-Key Operational Mode (Sales Invoice Final Spec):
 *  ─────────────────────────────────────────────────
 *  Main Operations:
 *    F1  → NEW               — New document
 *    F2  → SAVE              — Save (Draft)
 *    F3  → EDIT              — Edit posted document
 *    F4  → PRINT             — Print
 *    F5  → INVOICE_DISCOUNT  — Invoice-level discount
 *    F10 → POST              — Post immediately (no confirmation)
 *
 *  Grid Operations:
 *    F6  → SEARCH            — Search item
 *    F7  → CHANGE_UNIT       — Change unit of measure
 *    F8  → ITEM_CARD         — Open item card
 *    F9  → LINE_DISCOUNT     — Line discount
 *
 *  General:
 *    Esc          → CANCEL
 *    Shift+Delete → DELETE_LINE
 *    Ctrl+K       → COMMAND_PALETTE
 *    ?            → SHOW_HELP
 *    Ctrl+S       → SAVE (alias — kept for muscle memory)
 *    Ctrl+P       → PRINT (alias)
 *    Ctrl+Shift+D → INVOICE_DISCOUNT (alias)
 *
 *  Version: 2.1.0
 *  Last updated: 2026-03-11
 * ═══════════════════════════════════════════════════════════════════
 */

export type ShortcutAction =
  | "NEW"               // F1          — New document
  | "SAVE"              // F2 / Ctrl+S — Save (Draft)
  | "EDIT"              // F3 / Ctrl+E — Edit posted document
  | "PRINT"             // F4 / Ctrl+P — Print
  | "INVOICE_DISCOUNT"  // F5 / Ctrl+Shift+D — Invoice discount
  | "SEARCH"            // F6 / F2     — Item search in grid
  | "CHANGE_UNIT"       // F7          — Change unit of measure
  | "ITEM_CARD"         // F8          — Open item card
  | "LINE_DISCOUNT"     // F9          — Line discount
  | "POST"              // F10         — Post (direct, no confirmation)
  | "CANCEL"            // Esc         — Cancel / Close
  | "DELETE_LINE"       // Shift+Delete — Delete current line
  | "COMMAND_PALETTE"   // Ctrl+K      — Global command palette
  | "SHOW_HELP";        // ?            — Show keyboard shortcuts help

export type ShortcutScope =
  | "GLOBAL"               // Active on all screens
  | "DOCUMENT"             // Active only on document screens (Sales, Purchases, etc.)
  | "POS"                  // Active only on POS screen
  | "INVENTORY"            // Active on inventory screens
  | "ACCOUNTING"           // Active on accounting screens
  | "ITEM_FORM"            // Active only on Item Create/Edit screen (F2=New, F3=Edit, F8=Save)
  | "SALES_INVOICE_FORM"   // Active only on Sales Invoice screen (Blueprint v1)
  | "PURCHASE_INVOICE_FORM" // Active only on Purchase Invoice screen (Blueprint v1)
  | "POS_SCOPE";           // Active only on POS screen (Blueprint v1)

export interface ShortcutDefinition {
  /** Unique action identifier */
  action: ShortcutAction;
  /** Human-readable key combination */
  keys: string;
  /** Normalized key combo for matching */
  normalized: string;
  /** F-key number if applicable (1-12) */
  fKey?: number;
  /** Arabic label for display */
  labelAr: string;
  /** English label for display */
  labelEn: string;
  /** Scope where this shortcut is active */
  scope: ShortcutScope;
  /** Whether this action requires supervisor PIN */
  requiresPin?: boolean;
  /** Whether this action requires a specific role */
  requiredRole?: string[];
  /** Description of what this shortcut does */
  descriptionAr: string;
  /** Is this an alias for another action? */
  isAlias?: boolean;
}

/**
 * THE CANONICAL SHORTCUT REGISTRY v2.0
 * This is the single source of truth. All screens MUST use this.
 */
export const SHORTCUT_REGISTRY: ShortcutDefinition[] = [
  //   Main F-Key Operations
  {
    action: "NEW",
    keys: "F1",
    normalized: "f1",
    fKey: 1,
    labelAr: "جديد",
    labelEn: "New",
    scope: "DOCUMENT",
    descriptionAr: "إنشاء مستند جديد",
  },
  {
    action: "SAVE",
    keys: "F2",
    normalized: "f2",
    fKey: 2,
    labelAr: "حفظ مسودة",
    labelEn: "Save Draft",
    scope: "DOCUMENT",
    descriptionAr: "حفظ المستند كمسودة",
  },
  {
    action: "EDIT",
    keys: "F3",
    normalized: "f3",
    fKey: 3,
    labelAr: "تعديل",
    labelEn: "Edit",
    scope: "DOCUMENT",
    requiredRole: ["admin", "accountant", "manager"],
    descriptionAr: "فتح المستند المرحَّل للتعديل (يتطلب صلاحية + سبب)",
  },
  {
    action: "PRINT",
    keys: "F4",
    normalized: "f4",
    fKey: 4,
    labelAr: "طباعة",
    labelEn: "Print",
    scope: "GLOBAL",
    descriptionAr: "طباعة المستند أو التقرير الحالي",
  },
  {
    action: "INVOICE_DISCOUNT",
    keys: "F5",
    normalized: "f5",
    fKey: 5,
    labelAr: "خصم الفاتورة",
    labelEn: "Invoice Discount",
    scope: "DOCUMENT",
    requiresPin: true,
    descriptionAr: "فتح نافذة الخصم الإجمالي على الفاتورة (يتطلب PIN للخصم > 10%)",
  },
  //   Grid Operations
  {
    action: "SEARCH",
    keys: "F6",
    normalized: "f6",
    fKey: 6,
    labelAr: "بحث صنف",
    labelEn: "Search Item",
    scope: "DOCUMENT",
    descriptionAr: "تركيز حقل بحث الصنف في شبكة السطور",
  },
  {
    action: "CHANGE_UNIT",
    keys: "F7",
    normalized: "f7",
    fKey: 7,
    labelAr: "تغيير الوحدة",
    labelEn: "Change Unit",
    scope: "DOCUMENT",
    descriptionAr: "تغيير وحدة قياس الصنف في السطر الحالي",
  },
  {
    action: "ITEM_CARD",
    keys: "F8",
    normalized: "f8",
    fKey: 8,
    labelAr: "كارت الصنف",
    labelEn: "Item Card",
    scope: "DOCUMENT",
    descriptionAr: "فتح بطاقة الصنف (مخزون + أسعار + حركات)",
  },
  {
    action: "LINE_DISCOUNT",
    keys: "F9",
    normalized: "f9",
    fKey: 9,
    labelAr: "خصم السطر",
    labelEn: "Line Discount",
    scope: "DOCUMENT",
    requiresPin: true,
    descriptionAr: "فتح نافذة خصم السطر الحالي (يتطلب PIN للخصم > 10%)",
  },
  {
    action: "POST",
    keys: "F10",
    normalized: "f10",
    fKey: 10,
    labelAr: "ترحيل",
    labelEn: "Post",
    scope: "DOCUMENT",
    requiredRole: ["sales", "manager", "admin"],
    descriptionAr: "ترحيل المستند فوراً وتأكيد القيود المحاسبية (بدون تأكيد)",
  },
  //   General
  {
    action: "CANCEL",
    keys: "Esc",
    normalized: "escape",
    labelAr: "إلغاء / إغلاق",
    labelEn: "Cancel / Close",
    scope: "GLOBAL",
    descriptionAr: "إلغاء العملية الحالية أو إغلاق النافذة المنبثقة",
  },
  {
    action: "DELETE_LINE",
    keys: "Shift+Delete",
    normalized: "shift+delete",
    labelAr: "حذف السطر",
    labelEn: "Delete Line",
    scope: "DOCUMENT",
    descriptionAr: "حذف السطر الحالي من شبكة المستند",
  },
  {
    action: "COMMAND_PALETTE",
    keys: "Ctrl+K",
    normalized: "ctrl+k",
    labelAr: "لوحة الأوامر",
    labelEn: "Command Palette",
    scope: "GLOBAL",
    descriptionAr: "فتح لوحة الأوامر العالمية للبحث السريع",
  },
  {
    action: "SHOW_HELP",
    keys: "?",
    normalized: "?",
    labelAr: "مساعدة الاختصارات",
    labelEn: "Keyboard Shortcuts Help",
    scope: "GLOBAL",
    descriptionAr: "عرض قائمة اختصارات لوحة المفاتيح الكاملة",
  },
  //   ITEM_FORM Scope   Blueprint v1 (F2=New, F3=Edit, F8=Save, Esc=Back)
  // NOTE: These override DOCUMENT scope when scope="ITEM_FORM" is active.
  // F2 = NEW (overrides SAVE in DOCUMENT scope)
  {
    action: "NEW",
    keys: "F2",
    normalized: "f2",
    fKey: 2,
    labelAr: "جديد",
    labelEn: "New",
    scope: "ITEM_FORM",
    descriptionAr: "إنشاء صنف جديد (مع حماية التغييرات غير المحفوظة)",
  },
  // F3 = EDIT (same as DOCUMENT — confirmed consistent)
  {
    action: "EDIT",
    keys: "F3",
    normalized: "f3",
    fKey: 3,
    labelAr: "تعديل",
    labelEn: "Edit",
    scope: "ITEM_FORM",
    descriptionAr: "التبديل إلى وضع التعديل",
  },
  // F8 = SAVE (overrides ITEM_CARD in DOCUMENT scope)
  {
    action: "SAVE",
    keys: "F8",
    normalized: "f8",
    fKey: 8,
    labelAr: "حفظ",
    labelEn: "Save",
    scope: "ITEM_FORM",
    descriptionAr: "حفظ بيانات الصنف",
  },
  // Esc = CANCEL (same as GLOBAL — with dirty protection in hook)
  {
    action: "CANCEL",
    keys: "Esc",
    normalized: "escape",
    labelAr: "رجوع / إغلاق",
    labelEn: "Back / Close",
    scope: "ITEM_FORM",
    descriptionAr: "الرجوع إلى قائمة الأصناف (مع حماية التغييرات غير المحفوظة)",
  },
  //   SALES_INVOICE_FORM Scope   Blueprint v1
  // NOTE: SalesCreate uses DOCUMENT scope F-keys (F1-F11) PLUS these Blueprint overrides.
  // The hook handles DOCUMENT scope natively; these entries document the Blueprint mapping.
  // F2 = NEW (Blueprint: create new invoice with dirty protection)
  {
    action: "NEW",
    keys: "F2",
    normalized: "f2",
    fKey: 2,
    labelAr: "فاتورة جديدة",
    labelEn: "New Invoice",
    scope: "SALES_INVOICE_FORM",
    descriptionAr: "إنشاء فاتورة مبيعات جديدة (مع حماية التغييرات غير المحفوظة)",
  },
  // F3 = EDIT (Blueprint: edit posted invoice — reversal)
  {
    action: "EDIT",
    keys: "F3",
    normalized: "f3",
    fKey: 3,
    labelAr: "تعديل مرحَّل",
    labelEn: "Edit Posted",
    scope: "SALES_INVOICE_FORM",
    requiredRole: ["admin", "accountant", "manager"],
    descriptionAr: "فتح الفاتورة المرحَّلة للتعديل (يتطلب صلاحية + سبب)",
  },
  // F8 = POST (Blueprint: post invoice — replaces ITEM_CARD in DOCUMENT scope)
  {
    action: "POST",
    keys: "F8",
    normalized: "f8",
    fKey: 8,
    labelAr: "ترحيل",
    labelEn: "Post Invoice",
    scope: "SALES_INVOICE_FORM",
    requiredRole: ["sales", "manager", "admin"],
    descriptionAr: "ترحيل فاتورة المبيعات وتأكيد القيود المحاسبية",
  },
  // Esc = CANCEL (Blueprint: back to sales list with dirty protection)
  {
    action: "CANCEL",
    keys: "Esc",
    normalized: "escape",
    labelAr: "رجوع / إغلاق",
    labelEn: "Back / Close",
    scope: "SALES_INVOICE_FORM",
    descriptionAr: "الرجوع إلى قائمة المبيعات (مع حماية التغييرات غير المحفوظة)",
  },
  //   PURCHASE_INVOICE_FORM Scope   Blueprint v1
  // F2 = NEW (create new purchase invoice with dirty protection)
  {
    action: "NEW",
    keys: "F2",
    normalized: "f2",
    fKey: 2,
    labelAr: "فاتورة جديدة",
    labelEn: "New Invoice",
    scope: "PURCHASE_INVOICE_FORM",
    descriptionAr: "إنشاء فاتورة مشتريات جديدة (مع حماية التغييرات غير المحفوظة)",
  },
  // F3 = EDIT (switch to edit mode)
  {
    action: "EDIT",
    keys: "F3",
    normalized: "f3",
    fKey: 3,
    labelAr: "تعديل",
    labelEn: "Edit",
    scope: "PURCHASE_INVOICE_FORM",
    descriptionAr: "التحويل إلى وضع التعديل",
  },
  // F8 = SAVE (save/post invoice)
  {
    action: "SAVE",
    keys: "F8",
    normalized: "f8",
    fKey: 8,
    labelAr: "حفظ / ترحيل",
    labelEn: "Save / Post",
    scope: "PURCHASE_INVOICE_FORM",
    descriptionAr: "حفظ فاتورة المشتريات أو ترحيلها",
  },
  // Esc = BACK (with dirty protection)
  {
    action: "CANCEL",
    keys: "Esc",
    normalized: "escape",
    labelAr: "رجوع / إلغاء",
    labelEn: "Back / Cancel",
    scope: "PURCHASE_INVOICE_FORM",
    descriptionAr: "الرجوع إلى قائمة المشتريات (مع حماية التغييرات غير المحفوظة)",
  },

  //   Aliases (Ctrl-based   kept for muscle memory)
  {
    action: "SAVE",
    keys: "Ctrl+S",
    normalized: "ctrl+s",
    labelAr: "حفظ (Ctrl+S)",
    labelEn: "Save (Ctrl+S)",
    scope: "DOCUMENT",
    isAlias: true,
    descriptionAr: "حفظ المستند كمسودة (اختصار بديل)",
  },
  {
    action: "PRINT",
    keys: "Ctrl+P",
    normalized: "ctrl+p",
    labelAr: "طباعة (Ctrl+P)",
    labelEn: "Print (Ctrl+P)",
    scope: "GLOBAL",
    isAlias: true,
    descriptionAr: "طباعة المستند (اختصار بديل)",
  },
  {
    action: "EDIT",
    keys: "Ctrl+E",
    normalized: "ctrl+e",
    labelAr: "تعديل (Ctrl+E)",
    labelEn: "Edit (Ctrl+E)",
    scope: "DOCUMENT",
    isAlias: true,
    requiredRole: ["admin", "accountant", "manager"],
    descriptionAr: "فتح المستند للتعديل (اختصار بديل)",
  },
  {
    action: "INVOICE_DISCOUNT",
    keys: "Ctrl+Shift+D",
    normalized: "ctrl+shift+d",
    labelAr: "خصم الفاتورة (Ctrl+Shift+D)",
    labelEn: "Invoice Discount (Ctrl+Shift+D)",
    scope: "DOCUMENT",
    isAlias: true,
    requiresPin: true,
    descriptionAr: "فتح نافذة الخصم الإجمالي (اختصار بديل)",
  },
  {
    action: "POST",
    keys: "Ctrl+Enter",
    normalized: "ctrl+enter",
    labelAr: "ترحيل (Ctrl+Enter)",
    labelEn: "Post (Ctrl+Enter)",
    scope: "DOCUMENT",
    isAlias: true,
    requiredRole: ["sales", "manager", "admin"],
    descriptionAr: "ترحيل المستند (اختصار بديل)",
  },
  //   POS_SCOPE   Blueprint v1
  // F2 = FOCUS ITEM SEARCH
  {
    action: "SEARCH",
    keys: "F2",
    normalized: "f2",
    fKey: 2,
    labelAr: "بحث صنف",
    labelEn: "Item Search",
    scope: "POS_SCOPE",
    descriptionAr: "تركيز حقل البحث عن صنف",
    isAlias: true,
  },
  // F3 = FOCUS CUSTOMER SEARCH
  {
    action: "SEARCH",
    keys: "F3",
    normalized: "f3",
    fKey: 3,
    labelAr: "بحث عميل",
    labelEn: "Customer Search",
    scope: "POS_SCOPE",
    descriptionAr: "تركيز حقل البحث عن عميل",
    isAlias: true,
  },
  // F6 = CHECKOUT
  {
    action: "POST",
    keys: "F6",
    normalized: "f6",
    fKey: 6,
    labelAr: "اتمام البيع",
    labelEn: "Checkout",
    scope: "POS_SCOPE",
    descriptionAr: "فتح نافذة اتمام عملية البيع",
    isAlias: true,
  },
  // F1 = NEW SALE
  {
    action: "NEW",
    keys: "F1",
    normalized: "f1",
    fKey: 1,
    labelAr: "بيع جديد",
    labelEn: "New Sale",
    scope: "POS_SCOPE",
    descriptionAr: "مسح السلة وبدء عملية بيع جديدة (مع حماية التغييرات)",
    isAlias: true,
  },
  // Esc = CANCEL / CLOSE DIALOG
  {
    action: "CANCEL",
    keys: "Escape",
    normalized: "escape",
    labelAr: "الغاء / اغلاق",
    labelEn: "Cancel / Close",
    scope: "POS_SCOPE",
    descriptionAr: "اغلاق النافذة المفتوحة او التحذير من الخروج مع سلة غير فارغة",
    isAlias: true,
  },
];

  //   Validation: No duplicate normalized keys (aliases allowed)
// Validate: no duplicate normalized keys within the same scope
const primaryEntries = SHORTCUT_REGISTRY.filter(s => !s.isAlias);
const seenScopeKeys = new Set<string>();
const primaryDuplicates: string[] = [];
for (const entry of primaryEntries) {
  const scopeKey = `${entry.scope ?? "GLOBAL"}::${entry.normalized}`;
  if (seenScopeKeys.has(scopeKey)) {
    primaryDuplicates.push(scopeKey);
  } else {
    seenScopeKeys.add(scopeKey);
  }
}
if (primaryDuplicates.length > 0) {
  throw new Error(`[ShortcutRegistry] Duplicate primary shortcut keys within same scope: ${primaryDuplicates.join(", ")}`);
}

  //   Lookup helpers

/** Get primary shortcut definition by action (non-alias) */
export function getShortcut(action: ShortcutAction): ShortcutDefinition {
  const def = SHORTCUT_REGISTRY.find(s => s.action === action && !s.isAlias);
  if (!def) throw new Error(`[ShortcutRegistry] Unknown action: ${action}`);
  return def;
}

/** Get all shortcuts for a given scope (includes GLOBAL) */
export function getShortcutsForScope(scope: ShortcutScope): ShortcutDefinition[] {
  return SHORTCUT_REGISTRY.filter(s => (s.scope === scope || s.scope === "GLOBAL") && !s.isAlias);
}

/** Normalize a KeyboardEvent to a string for matching */
export function normalizeEvent(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("ctrl");
  if (e.shiftKey) parts.push("shift");
  if (e.altKey) parts.push("alt");
  parts.push(e.key.toLowerCase());
  return parts.join("+");
}

/** Match a KeyboardEvent against the registry (returns first match including aliases) */
export function matchShortcut(e: KeyboardEvent): ShortcutDefinition | undefined {
  const normalized = normalizeEvent(e);
  return SHORTCUT_REGISTRY.find(s => s.normalized === normalized);
}

  //   SHORTCUT_ACTIONS convenience object
/** Convenience object for referencing action names without magic strings */
export const SHORTCUT_ACTIONS = {
  NEW: "NEW" as const,
  SAVE: "SAVE" as const,
  EDIT: "EDIT" as const,
  PRINT: "PRINT" as const,
  INVOICE_DISCOUNT: "INVOICE_DISCOUNT" as const,
  SEARCH: "SEARCH" as const,
  CHANGE_UNIT: "CHANGE_UNIT" as const,
  ITEM_CARD: "ITEM_CARD" as const,
  LINE_DISCOUNT: "LINE_DISCOUNT" as const,
  POST: "POST" as const,
  CANCEL: "CANCEL" as const,
  DELETE_LINE: "DELETE_LINE" as const,
  COMMAND_PALETTE: "COMMAND_PALETTE" as const,
  SHOW_HELP: "SHOW_HELP" as const,
} as const;

/** shortcutRegistry alias for backward compatibility */
export const shortcutRegistry = SHORTCUT_REGISTRY;

  //   Export for documentation

/** Full registry as a plain array for documentation / help screens */
export const ALL_SHORTCUTS = SHORTCUT_REGISTRY;

/** Count of primary (non-alias) registered shortcuts */
export const SHORTCUT_COUNT = SHORTCUT_REGISTRY.filter(s => !s.isAlias).length;

/** F-key shortcuts only — DOCUMENT + GLOBAL scope (F1-F10) for F-key help display and tests */
export const FKEY_SHORTCUTS = SHORTCUT_REGISTRY
  .filter(s => s.fKey !== undefined && !s.isAlias && (s.scope === "DOCUMENT" || s.scope === "GLOBAL"))
  .sort((a, b) => (a.fKey ?? 0) - (b.fKey ?? 0));
