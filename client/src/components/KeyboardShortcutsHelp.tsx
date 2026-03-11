/**
 * KeyboardShortcutsHelp — Global Shortcuts Reference Panel
 * Triggered by ? key (global, from ERPLayout) or Ctrl+? from any screen.
 */
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ALL_SHORTCUTS, type ShortcutScope } from "@/lib/shortcutRegistry";

const SCOPE_LABELS: Record<ShortcutScope, string> = {
  GLOBAL: "عام",
  DOCUMENT: "المستندات",
  POS: "نقطة البيع",
  INVENTORY: "المخزون",
  ACCOUNTING: "المحاسبة",
  ITEM_FORM: "نموذج الصنف",
  SALES_INVOICE_FORM: "فاتورة المبيعات",
  PURCHASE_INVOICE_FORM: "فاتورة المشتريات",
  POS_SCOPE: "نقطة البيع (POS)",
};

const SCOPE_COLORS: Record<ShortcutScope, string> = {
  GLOBAL: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  DOCUMENT: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  POS: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
  INVENTORY: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  ACCOUNTING: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
  ITEM_FORM: "bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200",
  SALES_INVOICE_FORM: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  PURCHASE_INVOICE_FORM: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200",
  POS_SCOPE: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200",
};

interface KeyboardShortcutsHelpProps {
  /** Controlled open state — provided by ERPLayout via useKeyboardShortcutsHelp */
  open?: boolean;
  onClose?: () => void;
}

export function KeyboardShortcutsHelp({ open: controlledOpen, onClose }: KeyboardShortcutsHelpProps = {}) {
  const [internalOpen, setInternalOpen] = useState(false);

  // Internal Ctrl+? listener — still works when used standalone (without ERPLayout prop)
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "?") {
        e.preventDefault();
        setInternalOpen(prev => !prev);
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // If controlled externally, defer to prop; otherwise use internal state
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const handleOpenChange = (v: boolean) => {
    if (controlledOpen !== undefined) {
      if (!v) onClose?.();
    } else {
      setInternalOpen(v);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <span>⌨️</span>
            <span>اختصارات لوحة المفاتيح</span>
            <Badge variant="outline" className="text-xs mr-auto">
              {ALL_SHORTCUTS.length} اختصار
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="mt-2 space-y-1">
          <p className="text-xs text-muted-foreground mb-3">
            هذه الاختصارات موحّدة عبر جميع شاشات النظام ولا يمكن تغييرها.
          </p>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="text-right pb-2 font-medium">الاختصار</th>
                <th className="text-right pb-2 font-medium">الإجراء</th>
                <th className="text-right pb-2 font-medium">النطاق</th>
                <th className="text-right pb-2 font-medium">ملاحظة</th>
              </tr>
            </thead>
            <tbody>
              {ALL_SHORTCUTS.map((s) => (
                <tr key={`${s.action}-${s.scope}-${s.keys}`} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="py-2 pr-0">
                    <kbd className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-muted border border-border text-xs font-mono font-semibold">
                      {s.keys}
                    </kbd>
                  </td>
                  <td className="py-2 px-2">
                    <span className="font-medium">{s.labelAr}</span>
                    <span className="text-muted-foreground text-xs mr-1">— {s.descriptionAr}</span>
                  </td>
                  <td className="py-2 px-2">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${SCOPE_COLORS[s.scope]}`}>
                      {SCOPE_LABELS[s.scope]}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-xs text-muted-foreground">
                    {s.requiresPin && <span className="text-amber-600">🔐 يتطلب PIN</span>}
                    {s.requiredRole && <span className="text-red-600">🔒 {s.requiredRole.join("/")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 p-3 bg-muted/50 rounded-lg text-xs text-muted-foreground">
            <strong>ملاحظة:</strong> اضغط <kbd className="px-1 py-0.5 rounded bg-muted border text-xs">?</kbd> في أي شاشة لعرض هذه القائمة.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * useKeyboardShortcutsHelp — hook for ERPLayout to control the help dialog.
 * Mirrors the pattern of useCommandPalette.
 */
export function useKeyboardShortcutsHelp() {
  const [open, setOpen] = useState(false);
  return {
    open,
    toggle: () => setOpen(prev => !prev),
    close: () => setOpen(false),
  };
}

export default KeyboardShortcutsHelp;
