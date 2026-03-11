/**
 * ValidationBanner — Unified Validation & Error Display Component
 *
 * Features:
 * - Blocks invalid posting with clear Arabic messages
 * - Shows supervisor PIN requirement when needed
 * - Displays immutable rule violations
 * - Animated entrance for visibility
 */
import { AlertCircle, AlertTriangle, CheckCircle, Info, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ValidationSeverity = "error" | "warning" | "info" | "success" | "immutable" | "pin";

export interface ValidationMessage {
  id: string;
  severity: ValidationSeverity;
  title: string;
  detail?: string;
}

interface ValidationBannerProps {
  messages: ValidationMessage[];
  onDismiss?: (id: string) => void;
  className?: string;
}

const severityConfig: Record<ValidationSeverity, {
  icon: React.ElementType;
  bg: string;
  border: string;
  text: string;
  iconColor: string;
}> = {
  error: {
    icon: AlertCircle,
    bg: "bg-red-50 dark:bg-red-950/30",
    border: "border-red-200 dark:border-red-800",
    text: "text-red-800 dark:text-red-200",
    iconColor: "text-red-500",
  },
  warning: {
    icon: AlertTriangle,
    bg: "bg-yellow-50 dark:bg-yellow-950/30",
    border: "border-yellow-200 dark:border-yellow-800",
    text: "text-yellow-800 dark:text-yellow-200",
    iconColor: "text-yellow-500",
  },
  info: {
    icon: Info,
    bg: "bg-blue-50 dark:bg-blue-950/30",
    border: "border-blue-200 dark:border-blue-800",
    text: "text-blue-800 dark:text-blue-200",
    iconColor: "text-blue-500",
  },
  success: {
    icon: CheckCircle,
    bg: "bg-green-50 dark:bg-green-950/30",
    border: "border-green-200 dark:border-green-800",
    text: "text-green-800 dark:text-green-200",
    iconColor: "text-green-500",
  },
  immutable: {
    icon: ShieldAlert,
    bg: "bg-purple-50 dark:bg-purple-950/30",
    border: "border-purple-200 dark:border-purple-800",
    text: "text-purple-800 dark:text-purple-200",
    iconColor: "text-purple-500",
  },
  pin: {
    icon: ShieldAlert,
    bg: "bg-orange-50 dark:bg-orange-950/30",
    border: "border-orange-200 dark:border-orange-800",
    text: "text-orange-800 dark:text-orange-200",
    iconColor: "text-orange-500",
  },
};

export default function ValidationBanner({ messages, onDismiss, className }: ValidationBannerProps) {
  if (!messages.length) return null;

  return (
    <div className={cn("space-y-2", className)} role="alert" aria-live="polite">
      {messages.map(msg => {
        const cfg = severityConfig[msg.severity];
        const Icon = cfg.icon;
        return (
          <div
            key={msg.id}
            className={cn(
              "flex items-start gap-3 p-3 rounded-lg border text-sm animate-in slide-in-from-top-2 duration-200",
              cfg.bg, cfg.border, cfg.text
            )}
          >
            <Icon className={cn("w-4 h-4 mt-0.5 shrink-0", cfg.iconColor)} />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{msg.title}</p>
              {msg.detail && <p className="text-xs mt-0.5 opacity-80">{msg.detail}</p>}
            </div>
            {onDismiss && (
              <button
                onClick={() => onDismiss(msg.id)}
                className={cn("shrink-0 hover:opacity-70 transition-opacity", cfg.iconColor)}
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Helper: build validation messages from form state */
export function buildSalesValidation(data: {
  customerId?: number;
  lines?: Array<{ productId?: number; quantity?: number; unitPrice?: number }>;
  status?: string;
}): ValidationMessage[] {
  const msgs: ValidationMessage[] = [];

  if (!data.customerId || data.customerId === 0) {
    msgs.push({ id: "no-customer", severity: "error", title: "يجب اختيار عميل", detail: "استخدم F3 للبحث عن عميل أو إضافة عميل جديد" });
  }

  const validLines = data.lines?.filter(l => l.productId && l.productId > 0) || [];
  if (validLines.length === 0) {
    msgs.push({ id: "no-lines", severity: "error", title: "يجب إضافة صنف واحد على الأقل", detail: "استخدم F2 للبحث عن صنف" });
  }

  const zeroQty = validLines.filter(l => !l.quantity || Number(l.quantity) <= 0);
  if (zeroQty.length > 0) {
    msgs.push({ id: "zero-qty", severity: "error", title: "الكمية يجب أن تكون أكبر من صفر", detail: `${zeroQty.length} سطر بكمية غير صحيحة` });
  }

  const zeroPrice = validLines.filter(l => !l.unitPrice || Number(l.unitPrice) < 0);
  if (zeroPrice.length > 0) {
    msgs.push({ id: "zero-price", severity: "warning", title: "بعض الأصناف بسعر صفر", detail: "تأكد من صحة الأسعار قبل الترحيل" });
  }

  if (data.status === "posted") {
    msgs.push({ id: "immutable", severity: "immutable", title: "هذه الفاتورة مرحَّلة ولا يمكن تعديلها", detail: "استخدم إلغاء الفاتورة لإنشاء قيد عكسي" });
  }

  return msgs;
}

export function buildPurchaseValidation(data: {
  supplierId?: number;
  lines?: Array<{ productId?: number; quantity?: number; unitPrice?: number }>;
  status?: string;
}): ValidationMessage[] {
  const msgs: ValidationMessage[] = [];

  if (!data.supplierId || data.supplierId === 0) {
    msgs.push({ id: "no-supplier", severity: "error", title: "يجب اختيار مورد", detail: "استخدم F3 للبحث عن مورد أو إضافة مورد جديد" });
  }

  const validLines = data.lines?.filter(l => l.productId && l.productId > 0) || [];
  if (validLines.length === 0) {
    msgs.push({ id: "no-lines", severity: "error", title: "يجب إضافة صنف واحد على الأقل", detail: "استخدم F2 للبحث عن صنف" });
  }

  const zeroQty = validLines.filter(l => !l.quantity || Number(l.quantity) <= 0);
  if (zeroQty.length > 0) {
    msgs.push({ id: "zero-qty", severity: "error", title: "الكمية يجب أن تكون أكبر من صفر" });
  }

  return msgs;
}
