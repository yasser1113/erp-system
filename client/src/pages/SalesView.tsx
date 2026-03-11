/**
 * SalesView — عرض الفاتورة المرحَّلة (Read-Only)
 * Route: /sales/:id
 *
 * يعرض تفاصيل الفاتورة كاملةً مع:
 * - Header: رقم، عميل، تاريخ، مستودع، مندوب، نوع دفع
 * - Grid: الأصناف مع الكميات والأسعار والضريبة
 * - Summary: إجمالي + ضريبة + خصم + الصافي
 * - Status Badge: مرحَّلة / مدفوعة / جزئي
 * - أزرار: طباعة، تعديل (F3 → reversal)، رجوع
 */
import { useParams, useLocation } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  ArrowRight, Printer, Edit3, CheckCircle, Clock, DollarSign,
  AlertTriangle, Package, User, Building2, Calendar, CreditCard
} from "lucide-react";
import { cn } from "@/lib/utils";

function fmt(v: number | string | null | undefined) {
  const n = Number(v ?? 0);
  return new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function fmtDate(d: string | Date | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-SA", {
    year: "numeric", month: "2-digit", day: "2-digit"
  });
}

const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: React.ReactNode }> = {
  posted:  { label: "مرحَّلة",  variant: "default",     icon: <CheckCircle className="h-3 w-3" /> },
  paid:    { label: "مدفوعة",  variant: "default",     icon: <DollarSign className="h-3 w-3" /> },
  partial: { label: "جزئي",    variant: "secondary",   icon: <Clock className="h-3 w-3" /> },
  draft:   { label: "مسودة",   variant: "outline",     icon: <Edit3 className="h-3 w-3" /> },
  void:    { label: "ملغاة",   variant: "destructive", icon: <AlertTriangle className="h-3 w-3" /> },
};

export default function SalesView() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const invoiceId = Number(id);

  const { data: invoice, isLoading, error } = trpc.sales.getById.useQuery(invoiceId, {
    enabled: !!invoiceId && !isNaN(invoiceId),
  });

  if (isLoading) {
    return (
      <ERPLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-muted-foreground text-sm">جاري التحميل...</div>
        </div>
      </ERPLayout>
    );
  }

  if (error || !invoice) {
    return (
      <ERPLayout>
        <div className="flex flex-col items-center justify-center h-64 gap-4">
          <AlertTriangle className="h-12 w-12 text-destructive" />
          <p className="text-muted-foreground">الفاتورة غير موجودة أو تعذّر تحميلها</p>
          <Button variant="outline" onClick={() => navigate("/sales")}>
            <ArrowRight className="h-4 w-4 ml-2" />
            العودة للقائمة
          </Button>
        </div>
      </ERPLayout>
    );
  }

  const status = statusConfig[invoice.status] ?? statusConfig.posted;
  const isReturn = invoice.type === "return";
  const lines = invoice.lines ?? [];

  const subtotal = Number(invoice.subtotal);
  const discountAmount = Number(invoice.discountAmount);
  const taxAmount = Number(invoice.taxAmount);
  const totalAmount = Number(invoice.totalAmount);
  const paidAmount = Number(invoice.paidAmount);
  const remainingAmount = Number(invoice.remainingAmount);

  return (
    <ERPLayout>
      <div className="flex flex-col h-full bg-background">
        {/* ── Toolbar ─────────────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-4 py-2 border-b bg-muted/30 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => navigate("/sales")} className="gap-1">
            <ArrowRight className="h-4 w-4" />
            <span className="text-xs">قائمة الفواتير</span>
          </Button>
          <Separator orientation="vertical" className="h-5" />
          <span className="text-sm font-semibold">
            {isReturn ? "مرتجع مبيعات" : "فاتورة مبيعات"} — {invoice.invoiceNumber}
          </span>
          <Badge variant={status.variant} className="gap-1 text-xs">
            {status.icon}
            {status.label}
          </Badge>
          {isReturn && (
            <Badge variant="destructive" className="text-xs">مرتجع</Badge>
          )}
          <div className="flex-1" />
          {/* Print */}
          <Button variant="outline" size="sm" className="gap-1 text-xs"
            onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            طباعة F4
          </Button>
          {/* Edit (only for posted/partial) */}
          {(invoice.status === "posted" || invoice.status === "partial") && (
            <Button variant="outline" size="sm" className="gap-1 text-xs"
              onClick={() => navigate(`/sales/new?edit=${invoiceId}`)}>
              <Edit3 className="h-3.5 w-3.5" />
              تعديل F3
            </Button>
          )}
        </div>

        {/* ── Content ─────────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-auto p-4">
          <div className="max-w-5xl mx-auto space-y-4">

            {/* ── Header Info Cards ──────────────────────────────────────── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {/* Customer */}
              <div className="bg-card border rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                  العميل
                </div>
                <p className="text-sm font-medium">{invoice.customerName || "عميل نقدي"}</p>
                {invoice.customerPhone && (
                  <p className="text-xs text-muted-foreground">{invoice.customerPhone}</p>
                )}
              </div>
              {/* Date */}
              <div className="bg-card border rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" />
                  التاريخ
                </div>
                <p className="text-sm font-medium">{fmtDate(invoice.invoiceDate)}</p>
                {invoice.dueDate && (
                  <p className="text-xs text-muted-foreground">
                    الاستحقاق: {fmtDate(invoice.dueDate)}
                  </p>
                )}
              </div>
              {/* Payment */}
              <div className="bg-card border rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CreditCard className="h-3.5 w-3.5" />
                  الدفع
                </div>
                <p className="text-sm font-medium">
                  {invoice.paymentMethod === "cash" ? "نقدي" :
                   invoice.paymentMethod === "credit" ? "آجل" :
                   invoice.paymentMethod === "card" ? "بطاقة" :
                   invoice.paymentMethod === "bank" ? "تحويل" : invoice.paymentMethod}
                </p>
                <Badge variant="outline" className="text-[10px]">
                  {invoice.invoiceCategory || "B2C"}
                </Badge>
              </div>
              {/* Warehouse */}
              <div className="bg-card border rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Building2 className="h-3.5 w-3.5" />
                  المستودع
                </div>
                <p className="text-sm font-medium">{invoice.warehouseName || "—"}</p>
                {invoice.notes && (
                  <p className="text-xs text-muted-foreground truncate" title={invoice.notes}>
                    {invoice.notes}
                  </p>
                )}
              </div>
            </div>

            {/* ── Lines Table ─────────────────────────────────────────────── */}
            <div className="border rounded-lg overflow-hidden">
              <div className="bg-muted/50 px-4 py-2 flex items-center gap-2">
                <Package className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">الأصناف ({lines.length})</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground border-b bg-muted/30">
                      <th className="px-3 py-2 text-right w-8">#</th>
                      <th className="px-3 py-2 text-right">الصنف</th>
                      <th className="px-3 py-2 text-center w-20">الوحدة</th>
                      <th className="px-3 py-2 text-center w-20">الكمية</th>
                      <th className="px-3 py-2 text-center w-24">السعر</th>
                      <th className="px-3 py-2 text-center w-20">الخصم</th>
                      <th className="px-3 py-2 text-center w-20">الضريبة</th>
                      <th className="px-3 py-2 text-center w-28">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line: any, idx: number) => {
                      const gross = Number(line.quantity) * Number(line.unitPrice);
                      const disc = Number(line.discountAmount) > 0
                        ? Number(line.discountAmount)
                        : (gross * Number(line.discountPercent)) / 100;
                      const net = gross - disc;
                      const marginPct = Number(line.costPrice) > 0
                        ? ((Number(line.unitPrice) - Number(line.costPrice)) / Number(line.unitPrice)) * 100
                        : null;

                      return (
                        <tr key={line.id || idx}
                          className={cn(
                            "border-b hover:bg-muted/20 transition-colors",
                            line.isBundleLine && "bg-blue-50/30",
                            isReturn && "bg-red-50/20"
                          )}>
                          <td className="px-3 py-2 text-center text-muted-foreground text-xs">{idx + 1}</td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col">
                              <span className="font-medium">{line.productName}</span>
                              <span className="text-xs text-muted-foreground">{line.productCode}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-center text-xs">
                            {line.unitName || "وحدة"}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs">
                            {fmt(Number(line.quantity))}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs">
                            {fmt(Number(line.unitPrice))}
                          </td>
                          <td className="px-3 py-2 text-center text-xs">
                            {disc > 0 ? (
                              <span className="text-orange-600">{fmt(disc)}</span>
                            ) : "—"}
                          </td>
                          <td className="px-3 py-2 text-center text-xs">
                            {fmt(Number(line.taxAmount))}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs font-medium">
                            <div className="flex flex-col items-center">
                              <span>{fmt(Number(line.lineTotal))}</span>
                              {marginPct !== null && (
                                <span className={cn(
                                  "text-[10px]",
                                  marginPct >= 20 ? "text-green-600" :
                                  marginPct >= 10 ? "text-yellow-600" : "text-red-600"
                                )}>
                                  {marginPct.toFixed(1)}%
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* ── Summary ─────────────────────────────────────────────────── */}
            <div className="flex justify-end">
              <div className="w-72 space-y-2 bg-card border rounded-lg p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">المجموع قبل الضريبة</span>
                  <span className="font-mono">{fmt(subtotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-sm text-orange-600">
                    <span>خصم الفاتورة</span>
                    <span className="font-mono">({fmt(discountAmount)})</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">ضريبة القيمة المضافة (15%)</span>
                  <span className="font-mono">{fmt(taxAmount)}</span>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-bold">
                  <span>الإجمالي</span>
                  <span className="font-mono text-primary">{fmt(totalAmount)}</span>
                </div>
                {paidAmount > 0 && paidAmount < totalAmount && (
                  <>
                    <div className="flex justify-between text-sm text-green-600">
                      <span>المدفوع</span>
                      <span className="font-mono">{fmt(paidAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-red-600 font-medium">
                      <span>المتبقي</span>
                      <span className="font-mono">{fmt(remainingAmount)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* ── Original Invoice Reference (for returns) ────────────────── */}
            {isReturn && invoice.originalInvoiceId && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />
                <span className="text-red-700">
                  مرتجع للفاتورة رقم: #{invoice.originalInvoiceId}
                  {invoice.returnReason && ` — السبب: ${invoice.returnReason}`}
                </span>
                <Button variant="link" size="sm" className="text-red-600 text-xs p-0 h-auto mr-auto"
                  onClick={() => navigate(`/sales/${invoice.originalInvoiceId}`)}>
                  عرض الأصلية
                </Button>
              </div>
            )}

          </div>
        </div>
      </div>
    </ERPLayout>
  );
}
