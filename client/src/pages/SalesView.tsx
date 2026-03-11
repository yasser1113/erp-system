/**
 * SalesView — عرض الفاتورة المرحَّلة (Read-Only) — Enterprise Redesign Phase C
 * Route: /sales/:id
 *
 * F4 → Print
 * F3 → Edit (reversal)
 * Esc → Back to list
 */
import { useEffect } from "react";
import { useParams, useLocation } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import {
  ChevronRight, Printer, Edit3, CheckCircle, Clock, DollarSign,
  AlertTriangle, Package, User, Building2, Calendar, CreditCard,
  RotateCcw
} from "lucide-react";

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

const STATUS: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  posted:  { label: "مرحَّلة",  color: "#4ade80", bg: "rgba(74,222,128,0.12)",  border: "rgba(74,222,128,0.3)",  icon: <CheckCircle size={11} /> },
  paid:    { label: "مدفوعة",  color: "#34d399", bg: "rgba(52,211,153,0.12)",   border: "rgba(52,211,153,0.3)",  icon: <DollarSign size={11} /> },
  partial: { label: "جزئي",    color: "#fbbf24", bg: "rgba(251,191,36,0.12)",   border: "rgba(251,191,36,0.3)",  icon: <Clock size={11} /> },
  draft:   { label: "مسودة",   color: "#94a3b8", bg: "rgba(148,163,184,0.12)",  border: "rgba(148,163,184,0.3)", icon: <Edit3 size={11} /> },
  void:    { label: "ملغاة",   color: "#f87171", bg: "rgba(248,113,113,0.12)",  border: "rgba(248,113,113,0.3)", icon: <AlertTriangle size={11} /> },
};

export default function SalesView() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const invoiceId = Number(id);

  const { data: invoice, isLoading, error } = trpc.sales.getById.useQuery(invoiceId, {
    enabled: !!invoiceId && !isNaN(invoiceId),
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.("input,textarea,select")) return;
      if (e.key === "F4") { e.preventDefault(); window.print(); }
      if (e.key === "Escape") { e.preventDefault(); navigate("/sales"); }
      if (e.key === "F3" && invoice && (invoice.status === "posted" || invoice.status === "partial")) {
        e.preventDefault();
        navigate(`/sales/new?edit=${invoiceId}`);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [invoice, invoiceId, navigate]);

  if (isLoading) {
    return (
      <ERPLayout>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 280, color: "#94a3b8", fontSize: 13 }}>
          جاري تحميل الفاتورة...
        </div>
      </ERPLayout>
    );
  }

  if (error || !invoice) {
    return (
      <ERPLayout>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 280, gap: 16 }}>
          <AlertTriangle size={40} color="#ef4444" />
          <p style={{ color: "#94a3b8", fontSize: 13 }}>الفاتورة غير موجودة أو تعذّر تحميلها</p>
          <button onClick={() => navigate("/sales")}
            style={{ fontSize: 13, color: "#3b82f6", background: "none", border: "1px solid #3b82f6", borderRadius: 4, padding: "6px 16px", cursor: "pointer" }}>
            العودة للقائمة
          </button>
        </div>
      </ERPLayout>
    );
  }

  const statusCfg = STATUS[invoice.status] ?? STATUS.posted;
  const isReturn = invoice.type === "return";
  const lines = invoice.lines ?? [];
  const subtotal = Number(invoice.subtotal);
  const discountAmount = Number(invoice.discountAmount);
  const taxAmount = Number(invoice.taxAmount);
  const totalAmount = Number(invoice.totalAmount);
  const paidAmount = Number(invoice.paidAmount);
  const remainingAmount = Number(invoice.remainingAmount);
  const canEdit = invoice.status === "posted" || invoice.status === "partial";

  return (
    <ERPLayout>
      <div dir="rtl" style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f8fafc", overflow: "hidden" }}>

        {/* NAVY ACTION BAR */}
        <div style={{
          background: isReturn ? "linear-gradient(135deg,#7f1d1d 0%,#450a0a 100%)" : "linear-gradient(135deg,#1e3a5f 0%,#0d2240 100%)",
          borderBottom: `2px solid ${isReturn ? "#450a0a" : "#0d2240"}`,
          height: 44, display: "flex", alignItems: "center", gap: 10,
          padding: "0 14px", flexShrink: 0
        }}>
          <button onClick={() => navigate("/sales")}
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 4 }}>
            <ChevronRight size={13} />فواتير المبيعات
          </button>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
          <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>
            {isReturn ? "مرتجع مبيعات" : "فاتورة مبيعات"}
          </span>
          <span style={{ fontSize: 11, fontFamily: "monospace", color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 7px" }}>
            {invoice.invoiceNumber}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: statusCfg.color, background: statusCfg.bg, border: `1px solid ${statusCfg.border}`, borderRadius: 10, padding: "2px 9px", fontWeight: 600 }}>
            {statusCfg.icon}{statusCfg.label}
          </span>
          {isReturn && <span style={{ fontSize: 11, color: "#fca5a5", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "2px 8px", fontWeight: 600 }}>مرتجع</span>}
          <div style={{ flex: 1 }} />
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#6b9bc8", fontSize: 11 }}>
            {([["F4","طباعة"],["Esc","رجوع"]] as [string,string][]).map(([k,l]) => (
              <span key={k} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <kbd style={{ background: "#162d4a", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 5px", fontFamily: "monospace", fontSize: 10 }}>{k}</kbd>
                <span>{l}</span>
              </span>
            ))}
          </div>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
          <button onClick={() => window.print()} title="F4"
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <Printer size={12} />طباعة F4
          </button>
          {canEdit && (
            <button onClick={() => navigate(`/sales/new?edit=${invoiceId}`)} title="F3"
              style={{ display: "flex", alignItems: "center", gap: 5, color: "#fbbf24", fontSize: 12, background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
              <Edit3 size={12} />تعديل F3
            </button>
          )}
          {isReturn && invoice.originalInvoiceId && (
            <button onClick={() => navigate(`/sales/${invoice.originalInvoiceId}`)}
              style={{ display: "flex", alignItems: "center", gap: 5, color: "#fca5a5", fontSize: 12, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
              <RotateCcw size={12} />الفاتورة الأصلية
            </button>
          )}
        </div>

        {/* COMPACT HEADER PANEL */}
        <div style={{ background: "#f0f6ff", borderBottom: "1px solid #dde6f0", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "stretch", minHeight: 44 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", borderLeft: "1px solid #dde6f0", minWidth: 220 }}>
              <User size={13} color="#6b9bc8" />
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>العميل</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>{invoice.customerName || "عميل نقدي"}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", borderLeft: "1px solid #dde6f0" }}>
              <Calendar size={13} color="#6b9bc8" />
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>التاريخ</div>
                <div style={{ fontSize: 13, color: "#1e293b" }}>{fmtDate(invoice.invoiceDate)}</div>
              </div>
              {invoice.dueDate && <>
                <div style={{ width: 1, height: 18, background: "#dde6f0" }} />
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>الاستحقاق</div>
                  <div style={{ fontSize: 13, color: "#1e293b" }}>{fmtDate(invoice.dueDate)}</div>
                </div>
              </>}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", borderLeft: "1px solid #dde6f0" }}>
              <Building2 size={13} color="#6b9bc8" />
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>المستودع</div>
                <div style={{ fontSize: 13, color: "#1e293b" }}>{invoice.warehouseName || "—"}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", borderLeft: "1px solid #dde6f0" }}>
              <CreditCard size={13} color="#6b9bc8" />
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>طريقة الدفع</div>
                <div style={{ fontSize: 13, color: "#1e293b" }}>
                  {invoice.paymentMethod === "cash" ? "نقدي" : invoice.paymentMethod === "credit" ? "آجل" : invoice.paymentMethod === "card" ? "بطاقة" : invoice.paymentMethod === "bank" ? "تحويل" : invoice.paymentMethod}
                  <span style={{ fontSize: 11, color: "#94a3b8", marginRight: 6, border: "1px solid #e2e8f0", borderRadius: 3, padding: "0 5px" }}>{invoice.invoiceCategory || "B2C"}</span>
                </div>
              </div>
            </div>
            {invoice.salesRepName && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", borderLeft: "1px solid #dde6f0" }}>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>المندوب</div>
                  <div style={{ fontSize: 13, color: "#1e293b" }}>{invoice.salesRepName}</div>
                </div>
              </div>
            )}
            {isReturn && invoice.originalInvoiceId && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 14px", background: "rgba(239,68,68,0.05)" }}>
                <AlertTriangle size={13} color="#ef4444" />
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: "#dc2626" }}>مرتجع للفاتورة</div>
                  <div style={{ fontSize: 13, color: "#dc2626", fontFamily: "monospace" }}>#{invoice.originalInvoiceId}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* LINES TABLE */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: 36 }} /><col /><col style={{ width: 100 }} />
              <col style={{ width: 90 }} /><col style={{ width: 110 }} />
              <col style={{ width: 90 }} /><col style={{ width: 80 }} /><col style={{ width: 120 }} />
            </colgroup>
            <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
              <tr style={{ background: "#1e3a5f", color: "#e2e8f0" }}>
                {["#","الصنف","الوحدة","الكمية","السعر","الخصم","ض%","الإجمالي"].map((h,i) => (
                  <th key={i} style={{ padding: "8px 8px", textAlign: i <= 1 ? (i===0?"center":"right") : "center", fontSize: 12, fontWeight: 700, borderBottom: "2px solid #0d2240" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line: any, idx: number) => {
                const gross = Number(line.quantity) * Number(line.unitPrice);
                const disc = Number(line.discountAmount) > 0 ? Number(line.discountAmount) : (gross * Number(line.discountPercent)) / 100;
                const net = gross - disc;
                const marginPct = Number(line.costPrice) > 0 && net > 0 ? ((net - Number(line.costPrice) * Number(line.quantity)) / net) * 100 : null;
                return (
                  <tr key={line.id || idx} style={{ background: idx % 2 === 0 ? (isReturn ? "#fff5f5" : "#f8fafc") : "#fff", borderBottom: "1px solid #e9eef5" }}>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontSize: 11, color: "#94a3b8" }}>{idx + 1}</td>
                    <td style={{ padding: "7px 10px" }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b" }}>{line.productName}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8", fontFamily: "monospace" }}>{line.productCode}</div>
                    </td>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontSize: 12, color: "#475569" }}>{line.unitName || "وحدة"}</td>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontFamily: "monospace", fontSize: 13, fontWeight: 600 }}>{fmt(Number(line.quantity))}</td>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontFamily: "monospace", fontSize: 13 }}>{fmt(Number(line.unitPrice))}</td>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontSize: 12 }}>
                      {disc > 0 ? <span style={{ color: "#f59e0b", fontWeight: 600 }}>({fmt(disc)})</span> : <span style={{ color: "#cbd5e1" }}>—</span>}
                    </td>
                    <td style={{ padding: "7px 6px", textAlign: "center", fontSize: 12, color: "#64748b" }}>{Number(line.taxRate) || 15}%</td>
                    <td style={{ padding: "7px 6px", textAlign: "center" }}>
                      <div style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: isReturn ? "#dc2626" : "#1e3a5f" }}>{isReturn && "−"}{fmt(Number(line.lineTotal))}</div>
                      {marginPct !== null && <div style={{ fontSize: 10, fontWeight: 600, color: marginPct >= 20 ? "#16a34a" : marginPct >= 10 ? "#d97706" : "#dc2626" }}>{marginPct.toFixed(1)}%</div>}
                    </td>
                  </tr>
                );
              })}
              {lines.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: "center", padding: 32, color: "#94a3b8", fontSize: 13 }}>لا توجد أصناف</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* STICKY SUMMARY FOOTER */}
        <div style={{ display: "flex", alignItems: "stretch", flexShrink: 0, background: "#f1f5f9", borderTop: "2px solid #dde6f0", minHeight: 52 }}>
          {invoice.notes
            ? <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 16px", borderLeft: "1px solid #dde6f0", flex: 1 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>ملاحظات:</span>
                <span style={{ fontSize: 12, color: "#475569" }}>{invoice.notes}</span>
              </div>
            : <div style={{ flex: 1 }} />
          }
          <div style={{ display: "flex", alignItems: "center", padding: "0 14px", borderLeft: "1px solid #dde6f0" }}>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>{lines.length} صنف</span>
          </div>
          {[["المجموع", fmt(subtotal), "#1e293b"]] .concat(discountAmount > 0 ? [["خصم", `(${fmt(discountAmount)})`, "#f59e0b"]] : []).concat([["ضريبة", fmt(taxAmount), "#1e293b"]]).map(([label, val, col]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 14px", borderLeft: "1px solid #dde6f0", minWidth: 90 }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>{label}</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: col, fontFamily: "monospace" }}>{val}</span>
            </div>
          ))}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 20px", borderLeft: "1px solid #c7d2fe", minWidth: 130, background: "#eef2ff" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#1e3a5f" }}>الإجمالي</span>
            <span style={{ fontSize: 20, fontWeight: 800, color: isReturn ? "#dc2626" : "#1e3a5f", fontFamily: "monospace" }}>
              {fmt(totalAmount)}<span style={{ fontSize: 11, fontWeight: 400, color: "#64748b", marginRight: 4 }}>ر.س</span>
            </span>
          </div>
          {paidAmount > 0 && paidAmount < totalAmount && (
            <>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 14px", borderLeft: "1px solid #dde6f0", minWidth: 90 }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: "#16a34a" }}>المدفوع</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#16a34a", fontFamily: "monospace" }}>{fmt(paidAmount)}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 14px", borderLeft: "1px solid #dde6f0", minWidth: 90 }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: "#dc2626" }}>المتبقي</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#dc2626", fontFamily: "monospace" }}>{fmt(remainingAmount)}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </ERPLayout>
  );
}
