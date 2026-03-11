/**
 * ═══════════════════════════════════════════════════════════════════
 *  useKeyboardShortcuts — Central Hook v2.1
 *
 *  Powered by SHORTCUT_REGISTRY v2.0 (single source of truth).
 *
 *  ── DOCUMENT Scope (Sales/Purchases/Accounting/POS) ──────────────
 *    F1  → NEW
 *    F2  → SAVE (Draft)
 *    F3  → EDIT
 *    F4  → PRINT
 *    F5  → INVOICE_DISCOUNT
 *    F10 → POST
 *    F6  → SEARCH
 *    F7  → CHANGE_UNIT
 *    F8  → ITEM_CARD
 *    F9  → LINE_DISCOUNT
 *    Esc → CANCEL
 *
 *  ── ITEM_FORM Scope (ItemEdit.tsx) — Blueprint v1 ────────────────
 *    F2  → NEW    (with dirty protection)
 *    F3  → EDIT   (switch to edit mode)
 *    F8  → SAVE   (save item)
 *    Esc → BACK   (with dirty protection)
 *
 *  Aliases (backward compat):
 *    Ctrl+S → SAVE, Ctrl+P → PRINT, Ctrl+E → EDIT
 *    Ctrl+Shift+D → INVOICE_DISCOUNT, Ctrl+Enter → POST
 * ═══════════════════════════════════════════════════════════════════
 */
import { useEffect, useCallback } from "react";
import { matchShortcut } from "@/lib/shortcutRegistry";

// ─── ITEM_FORM scope types ────────────────────────────────────────────────────

export type ItemFormMode = "view" | "edit" | "create";

export interface ItemFormHandlers {
  /** scope must be "ITEM_FORM" to activate item-form behavior */
  scope: "ITEM_FORM";
  /** Current screen mode */
  mode: ItemFormMode;
  /** Whether the form has unsaved changes */
  isDirty: boolean;
  /**
   * Called when a destructive action is triggered while form is dirty.
   * Must call the provided callback with true (proceed) or false (cancel).
   * Implementation: set showDirtyDialog=true and resolve via callback.
   */
  confirmDiscardChanges: (onConfirm: () => void) => void;
  /** Toast function for informational messages */
  toast: (msg: string) => void;
  /** Navigate to /items/new */
  onNew: () => void;
  /** Switch to edit mode */
  onEdit: () => void;
  /** Trigger save action */
  onSave: () => void;
  /** Navigate back to /products */
  onBack: () => void;
  /** Whether the hook is active (default: true) */
  enabled?: boolean;
}

// ─── DOCUMENT scope types ─────────────────────────────────────────────────────

export interface DocumentHandlers {
  scope?: "DOCUMENT" | "GLOBAL" | "POS" | "INVENTORY" | "ACCOUNTING" | undefined;
  // ── Main F-Key Operations ────────────────────────────────────────
  /** F1 — New document */
  onNew?: () => void;
  /** F2 / Ctrl+S — Save Draft */
  onSave?: () => void;
  /** F3 / Ctrl+E — Edit posted document */
  onEdit?: () => void;
  /** F4 / Ctrl+P — Print */
  onPrint?: () => void;
  /** F5 / Ctrl+Shift+D — Invoice discount */
  onInvoiceDiscount?: () => void;
  /** F10 / Ctrl+Enter — Post (direct, no confirmation) */
  onPost?: () => void;
  // ── Grid Operations ──────────────────────────────────────────────
  /** F6 — Search item in grid */
  onSearch?: () => void;
  /** F7 — Change unit of measure */
  onChangeUnit?: () => void;
  /** F8 — Open item card */
  onItemCard?: () => void;
  /** F9 — Line discount */
  onLineDiscount?: () => void;
  // ── General ──────────────────────────────────────────────────────
  /** Esc — Cancel / Close */
  onCancel?: () => void;
  /** Shift+Delete — Delete current line */
  onDeleteLine?: () => void;
  /** Ctrl+K — Command palette (handled globally by ERPLayout) */
  onCommandPalette?: () => void;
  // ── Legacy aliases (backward compatibility) ──────────────────────
  /** @deprecated Use onSave */
  onF2?: () => void;
  /** @deprecated Use onEdit */
  onF3?: () => void;
  /** @deprecated Use onPrint */
  onF4?: () => void;
  /** @deprecated Use onSearch */
  onF6?: () => void;
  /** @deprecated Use onChangeUnit */
  onF7?: () => void;
  /** @deprecated Use onPost */
  onCtrlEnter?: () => void;
  /** @deprecated Use onCancel */
  onEsc?: () => void;
  /** @deprecated Use onLineDiscount */
  onDetails?: () => void;
  /** Whether the hook is active (default: true) */
  enabled?: boolean;
}

export type KeyboardShortcutHandlers = DocumentHandlers;

// ─── ITEM_FORM hook overload ──────────────────────────────────────────────────

export function useKeyboardShortcuts(handlers: ItemFormHandlers): void;
export function useKeyboardShortcuts(handlers: DocumentHandlers): void;

export function useKeyboardShortcuts(handlers: ItemFormHandlers | DocumentHandlers): void {
  const { enabled = true } = handlers;

  // ── ITEM_FORM scope handler ───────────────────────────────────────────────
  const handleItemForm = useCallback((e: KeyboardEvent) => {
    if (!enabled) return;
    const h = handlers as ItemFormHandlers;
    const { mode, isDirty, confirmDiscardChanges, toast, onNew, onEdit, onSave, onBack } = h;

    const key = e.key;

    if (key === "F2") {
      e.preventDefault();
      if (mode === "view") {
        onNew();
      } else if (isDirty) {
        confirmDiscardChanges(() => onNew());
      } else {
        onNew();
      }
    } else if (key === "F3") {
      e.preventDefault();
      if (mode === "view") {
        onEdit();
      } else if (mode === "create") {
        toast("لا يمكن تعديل سجل غير محفوظ");
      } else if (mode === "edit") {
        toast("أنت في وضع التعديل");
      }
    } else if (key === "F8") {
      e.preventDefault();
      if (mode === "view") {
        toast("حوّل إلى وضع التعديل أولاً (F3)");
      } else {
        onSave();
      }
    } else if (key === "Escape") {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;
      if (isInput) return;
      e.preventDefault();
      if ((mode === "create" || mode === "edit") && isDirty) {
        confirmDiscardChanges(() => onBack());
      } else if (mode === "edit" && !isDirty) {
        // In edit mode with no changes → go back to view
        onBack();
      } else {
        onBack();
      }
    }
  }, [handlers, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── DOCUMENT scope handler ────────────────────────────────────────────────
  const handleDocument = useCallback((e: KeyboardEvent) => {
    if (!enabled) return;
    const h = handlers as DocumentHandlers;

    const shortcut = matchShortcut(e);
    if (!shortcut) return;

    const target = e.target as HTMLElement;
    const isInput =
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable;

    switch (shortcut.action) {
      case "NEW":
        e.preventDefault();
        h.onNew?.();
        break;
      case "SAVE":
        e.preventDefault();
        (h.onSave ?? h.onF2)?.();
        break;
      case "EDIT":
        e.preventDefault();
        (h.onEdit ?? h.onF3)?.();
        break;
      case "PRINT":
        if (h.onPrint ?? h.onF4) {
          e.preventDefault();
          (h.onPrint ?? h.onF4)?.();
        }
        break;
      case "INVOICE_DISCOUNT":
        e.preventDefault();
        h.onInvoiceDiscount?.();
        break;
      case "POST":
        e.preventDefault();
        (h.onPost ?? h.onCtrlEnter)?.();
        break;
      case "SEARCH":
        e.preventDefault();
        (h.onSearch ?? h.onF6)?.();
        break;
      case "CHANGE_UNIT":
        e.preventDefault();
        (h.onChangeUnit ?? h.onF7)?.();
        break;
      case "ITEM_CARD":
        e.preventDefault();
        (h.onItemCard ?? h.onDetails)?.();
        break;
      case "LINE_DISCOUNT":
        e.preventDefault();
        h.onLineDiscount?.();
        break;
      case "CANCEL":
        if (!isInput) {
          (h.onCancel ?? h.onEsc)?.();
        }
        break;
      case "DELETE_LINE":
        e.preventDefault();
        h.onDeleteLine?.();
        break;
      case "COMMAND_PALETTE":
        if (h.onCommandPalette) {
          e.preventDefault();
          h.onCommandPalette();
        }
        break;
    }
  }, [handlers, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const isItemForm = (handlers as ItemFormHandlers).scope === "ITEM_FORM";
    const handler = isItemForm ? handleItemForm : handleDocument;
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handlers, handleItemForm, handleDocument]);
}

// ─── Re-export registry for convenience ───────────────────────────────────────
export {
  SHORTCUT_REGISTRY,
  ALL_SHORTCUTS,
  FKEY_SHORTCUTS,
  SHORTCUT_ACTIONS,
  getShortcut,
  getShortcutsForScope,
} from "@/lib/shortcutRegistry";

/** Legacy SHORTCUTS export for backward compatibility */
export const SHORTCUTS = [
  { key: "F1",           label: "جديد" },
  { key: "F2",           label: "حفظ مسودة" },
  { key: "F3",           label: "تعديل" },
  { key: "F4",           label: "طباعة" },
  { key: "F5",           label: "خصم الفاتورة" },
  { key: "F6",           label: "بحث صنف" },
  { key: "F7",           label: "تغيير الوحدة" },
  { key: "F8",           label: "كارت الصنف" },
  { key: "F9",           label: "خصم السطر" },
  { key: "F10",          label: "ترحيل" },
  { key: "Esc",          label: "إلغاء" },
  { key: "Shift+Delete", label: "حذف السطر" },
  { key: "Ctrl+K",       label: "لوحة الأوامر" },
] as const;
