/**
 * POS Enterprise Reports — Hardened Shift Management
 * Phase E Enterprise redesign: Navy header, dense filter bars, native tables, KPI strip
 * Tabs: Z-Report | Shift List | Cash Movements | GL Reconciliation | Cashier Performance | Terminals
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import ERPLayout from "@/components/ERPLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Printer, RefreshCw, TrendingUp, Clock, DollarSign,
  CreditCard, Banknote, AlertTriangle, CheckCircle, XCircle,
  BarChart3, FileText, Eye, Users, Vault, ArrowLeftRight, ArrowRight
} from "lucide-react";
import { cn } from "@/lib/utils";

function fmt(v: number | string | null | undefined) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v ?? 0));
}
function fmtDate(ts: number | string | Date | null | undefined) {
  if (!ts) return "—";
  return new Date(Number(ts)).toLocaleString("ar-SA");
}

// ─── KPI Strip ───────────────────────────────────────────────────────────────
function KPIStrip({ items }: { items: { title: string; value: string; sub?: string; color: string }[] }) {
  return (
    <div style={{ display: "flex", alignItems: "stretch", background: "#f0f6ff", borderBottom: "1px solid #dde6f0" }}>
      {items.map((item, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "8px 12px", borderLeft: i < items.length - 1 ? "1px solid #dde6f0" : "none" }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{item.title}</span>
          <span style={{ fontSize: 16, fontWeight: 800, color: item.color, fontFamily: "monospace" }}>{item.value}</span>
          {item.sub && <span style={{ fontSize: 10, color: "#94a3b8" }}>{item.sub}</span>}
        </div>
      ))}
    </div>
  );
}

// ─── Filter Bar ───────────────────────────────────────────────────────────────
function FilterBar({ children, onPrint }: { children: React.ReactNode; onPrint?: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 14px", background: "#f8fafc", borderBottom: "1px solid #dde6f0", flexWrap: "wrap" }}>
      {children}
      {onPrint && (
        <button onClick={onPrint}
          style={{ display: "flex", alignItems: "center", gap: 5, height: 30, padding: "0 12px", fontSize: 12, color: "#475569", background: "#fff", border: "1px solid #dde6f0", borderRadius: 4, cursor: "pointer", marginRight: "auto" }}>
          <Printer size={12} />طباعة
        </button>
      )}
    </div>
  );
}

// ─── Enterprise Table ─────────────────────────────────────────────────────────
function ETable({ headers, children, empty }: { headers: string[]; children: React.ReactNode; empty?: string }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr style={{ background: "#1e3a5f", color: "#e2e8f0" }}>
          {headers.map((h, i) => (
            <th key={i} style={{ padding: "8px 10px", textAlign: i === 0 ? "right" : "right", fontSize: 11, fontWeight: 700 }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

// ─── Z-Report Tab ─────────────────────────────────────────────────────────────
function ZReportTab() {
  const [date, setDate] = useState(() => new Date().toISOString().substring(0, 10));
  const [terminalId, setTerminalId] = useState<string>("all");
  const { data: terminals } = trpc.posShift.getTerminals.useQuery();
  const { data: zReport, isLoading, refetch } = trpc.posShift.getZReport.useQuery({
    date,
    terminalId: terminalId !== "all" ? parseInt(terminalId) : undefined,
  });
  const s = zReport?.summary;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <FilterBar onPrint={() => window.print()}>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>التاريخ</span>
          <input type="date" value={date} onChange={e => setDate(e.target.value)}
            style={{ height: 30, border: "1px solid #dde6f0", borderRadius: 4, padding: "0 8px", fontSize: 13 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>الطرفية</span>
          <Select value={terminalId} onValueChange={setTerminalId}>
            <SelectTrigger style={{ height: 30, width: 140, fontSize: 12 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">جميع الطرفيات</SelectItem>
              {terminals?.map((t: any) => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <button onClick={() => refetch()}
          style={{ display: "flex", alignItems: "center", gap: 5, height: 30, padding: "0 12px", fontSize: 12, color: "#475569", background: "#fff", border: "1px solid #dde6f0", borderRadius: 4, cursor: "pointer", marginTop: 14 }}>
          <RefreshCw size={12} />تحديث
        </button>
      </FilterBar>

      {isLoading ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8" }}>جاري التحميل...</div>
      ) : zReport ? (
        <div style={{ flex: 1, overflowY: "auto" }} id="z-report-print">
          {s && (
            <KPIStrip items={[
              { title: "صافي المبيعات", value: fmt(s.netSales), color: "#16a34a" },
              { title: "عدد الإيصالات", value: String(s.receiptCount ?? 0), sub: "إيصال", color: "#1e3a5f" },
              { title: "المرتجعات", value: fmt(s.totalReturns), color: "#ef4444" },
              { title: "الفروقات النقدية", value: fmt(s.totalVariance), color: Number(s.totalVariance ?? 0) === 0 ? "#16a34a" : "#f59e0b" },
            ]} />
          )}

          {/* Payment Breakdown */}
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #dde6f0" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#1e3a5f", marginBottom: 6 }}>توزيع طرق الدفع</div>
            <ETable headers={["طريقة الدفع", "المبلغ"]}>
              <tr style={{ borderBottom: "1px solid #e9eef5" }}>
                <td style={{ padding: "7px 10px", display: "flex", alignItems: "center", gap: 7 }}><Banknote size={14} color="#16a34a" />نقدي</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(s?.totalCashSales)}</td>
              </tr>
              <tr style={{ borderBottom: "1px solid #e9eef5" }}>
                <td style={{ padding: "7px 10px", display: "flex", alignItems: "center", gap: 7 }}><CreditCard size={14} color="#3b82f6" />بطاقة</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(s?.totalCardSales)}</td>
              </tr>
              <tr style={{ borderBottom: "1px solid #e9eef5" }}>
                <td style={{ padding: "7px 10px", display: "flex", alignItems: "center", gap: 7 }}><ArrowLeftRight size={14} color="#7c3aed" />تحويل</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(s?.totalTransferSales)}</td>
              </tr>
              <tr style={{ background: "#f0f6ff", fontWeight: 700 }}>
                <td style={{ padding: "7px 10px" }}>الإجمالي</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(s?.totalSales)}</td>
              </tr>
            </ETable>
          </div>

          {/* Cash Movements */}
          {zReport.movements?.length > 0 && (
            <div style={{ padding: "10px 14px", borderBottom: "1px solid #dde6f0" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#1e3a5f", marginBottom: 6 }}>حركات النقدية</div>
              <ETable headers={["الوقت","النوع","المبلغ","السبب"]}>
                {zReport.movements.map((m: any) => (
                  <tr key={m.id} style={{ borderBottom: "1px solid #e9eef5" }}>
                    <td style={{ padding: "6px 10px", fontSize: 11, color: "#94a3b8" }}>{fmtDate(m.createdAt)}</td>
                    <td style={{ padding: "6px 10px" }}>
                      <Badge variant="outline" className="text-xs">
                        {m.type === "cash_in" ? "إيداع" : m.type === "cash_out" ? "سحب" : "خزنة"}
                      </Badge>
                    </td>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: 700, color: m.type === "cash_in" ? "#16a34a" : "#ef4444" }}>
                      {m.type === "cash_in" ? "+" : "-"}{fmt(m.amount)}
                    </td>
                    <td style={{ padding: "6px 10px", fontSize: 11, color: "#64748b" }}>{m.reason}</td>
                  </tr>
                ))}
              </ETable>
            </div>
          )}

          {/* Shifts Summary */}
          <div style={{ padding: "10px 14px" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#1e3a5f", marginBottom: 6 }}>ملخص الورديات</div>
            <ETable headers={["رقم الوردية","وقت الفتح","وقت الإغلاق","المبيعات","الفرق","الحالة"]}>
              {zReport.shifts?.map((shift: any) => (
                <tr key={shift.id} style={{ borderBottom: "1px solid #e9eef5", background: "transparent" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#f8fafc")}
                  onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                  <td style={{ padding: "6px 10px", fontFamily: "monospace", fontSize: 11 }}>{shift.shiftNumber}</td>
                  <td style={{ padding: "6px 10px", fontSize: 11 }}>{fmtDate(shift.openTime)}</td>
                  <td style={{ padding: "6px 10px", fontSize: 11 }}>{shift.closeTime ? fmtDate(shift.closeTime) : "—"}</td>
                  <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{fmt(shift.totalSales)}</td>
                  <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: 700, color: Number(shift.variance ?? 0) > 0 ? "#16a34a" : Number(shift.variance ?? 0) < 0 ? "#ef4444" : "#94a3b8" }}>
                    {shift.variance != null ? (Number(shift.variance) >= 0 ? "+" : "") + fmt(shift.variance) : "—"}
                  </td>
                  <td style={{ padding: "6px 10px" }}>
                    <Badge variant={shift.status === "open" ? "default" : "secondary"}
                      className={shift.status === "open" ? "bg-green-100 text-green-800" : ""}>
                      {shift.status === "open" ? "مفتوحة" : "مغلقة"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </ETable>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8" }}>لا توجد ورديات لهذا التاريخ</div>
      )}
    </div>
  );
}

// ─── Shift List Tab ───────────────────────────────────────────────────────────
function ShiftListTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const [terminalId, setTerminalId] = useState<string>("all");
  const [status, setStatus] = useState<"all" | "open" | "closed">("all");
  const [page, setPage] = useState(1);
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null);

  const { data: terminals } = trpc.posShift.getTerminals.useQuery();
  const { data: shiftList, isLoading } = trpc.posShift.getShiftReport.useQuery({
    fromDate, toDate,
    terminalId: terminalId !== "all" ? parseInt(terminalId) : undefined,
    status, page, pageSize: 20,
  });
  const { data: shiftDetail } = trpc.posShift.getShiftSummary.useQuery(
    { shiftId: selectedShiftId! }, { enabled: !!selectedShiftId }
  );

  const dateInput = (label: string, value: string, onChange: (v: string) => void) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{label}</span>
      <input type="date" value={value} onChange={e => onChange(e.target.value)}
        style={{ height: 30, border: "1px solid #dde6f0", borderRadius: 4, padding: "0 8px", fontSize: 13 }} />
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <FilterBar>
        {dateInput("من", fromDate, setFromDate)}
        {dateInput("إلى", toDate, setToDate)}
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>الطرفية</span>
          <Select value={terminalId} onValueChange={setTerminalId}>
            <SelectTrigger style={{ height: 30, width: 120, fontSize: 12 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">الكل</SelectItem>
              {terminals?.map((t: any) => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>الحالة</span>
          <Select value={status} onValueChange={(v: any) => setStatus(v)}>
            <SelectTrigger style={{ height: 30, width: 100, fontSize: 12 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">الكل</SelectItem>
              <SelectItem value="open">مفتوحة</SelectItem>
              <SelectItem value="closed">مغلقة</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <span style={{ fontSize: 11, color: "#94a3b8", marginTop: 14 }}>{shiftList?.total ?? 0} وردية</span>
      </FilterBar>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {isLoading ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>جاري التحميل...</div>
        ) : !shiftList?.rows?.length ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>لا توجد ورديات</div>
        ) : (
          <>
            <ETable headers={["رقم الوردية","وقت الفتح","وقت الإغلاق","المبيعات","النقدي المتوقع","النقدي الفعلي","الفرق","الحالة",""]}>
              {shiftList.rows.map((shift: any) => {
                const variance = shift.countedCash != null ? Number(shift.countedCash) - Number(shift.expectedCash ?? 0) : null;
                return (
                  <tr key={shift.id} style={{ borderBottom: "1px solid #e9eef5", background: "transparent", cursor: "pointer" }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#f8fafc")}
                    onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace", fontSize: 11 }}>{shift.shiftNumber}</td>
                    <td style={{ padding: "6px 10px", fontSize: 11 }}>{fmtDate(shift.openTime)}</td>
                    <td style={{ padding: "6px 10px", fontSize: 11 }}>{shift.closeTime ? fmtDate(shift.closeTime) : "—"}</td>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{fmt(shift.totalSales)}</td>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{fmt(shift.expectedCash)}</td>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{shift.countedCash != null ? fmt(shift.countedCash) : "—"}</td>
                    <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: 700, color: variance === null ? "#94a3b8" : variance > 0 ? "#16a34a" : variance < 0 ? "#ef4444" : "#94a3b8" }}>
                      {variance === null ? "—" : (variance >= 0 ? "+" : "") + fmt(variance)}
                    </td>
                    <td style={{ padding: "6px 10px" }}>
                      <Badge variant={shift.status === "open" ? "default" : "secondary"}
                        className={shift.status === "open" ? "bg-green-100 text-green-800" : ""}>
                        {shift.status === "open" ? "مفتوحة" : "مغلقة"}
                      </Badge>
                    </td>
                    <td style={{ padding: "6px 6px" }}>
                      <button onClick={() => setSelectedShiftId(shift.id)}
                        style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", background: "#f0f6ff", border: "1px solid #b8cee4", borderRadius: 4, cursor: "pointer" }}>
                        <Eye size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </ETable>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderTop: "1px solid #e9eef5" }}>
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>السابق</Button>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>صفحة {page} من {Math.ceil((shiftList.total ?? 0) / 20)}</span>
              <Button variant="outline" size="sm" disabled={page * 20 >= (shiftList.total ?? 0)} onClick={() => setPage(p => p + 1)}>التالي</Button>
            </div>
          </>
        )}
      </div>

      <Dialog open={!!selectedShiftId} onOpenChange={() => setSelectedShiftId(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader><DialogTitle>تفاصيل الوردية</DialogTitle></DialogHeader>
          {shiftDetail && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div style={{ background: "#f0f6ff", padding: "10px 14px", borderRadius: 6, border: "1px solid #dde6f0" }}>
                  <p style={{ fontSize: 11, color: "#64748b" }}>إجمالي المبيعات</p>
                  <p style={{ fontSize: 22, fontWeight: 800, color: "#16a34a", fontFamily: "monospace" }}>{fmt(shiftDetail.summary.totalSales)}</p>
                </div>
                <div style={{ background: "#f0f6ff", padding: "10px 14px", borderRadius: 6, border: "1px solid #dde6f0" }}>
                  <p style={{ fontSize: 11, color: "#64748b" }}>عدد الإيصالات</p>
                  <p style={{ fontSize: 22, fontWeight: 800, color: "#1e3a5f" }}>{shiftDetail.summary.receiptCount}</p>
                </div>
              </div>
              <div>
                <p className="font-bold mb-2">مطابقة النقدية</p>
                <table className="w-full text-xs">
                  <tbody>
                    {[
                      ["الرصيد الافتتاحي", fmt(shiftDetail.summary.openingFloat), ""],
                      ["مبيعات نقدية", fmt(shiftDetail.summary.cashSales), "green"],
                      ["إيداعات نقدية", fmt(shiftDetail.summary.cashIn), "green"],
                      ["سحوبات نقدية", fmt(shiftDetail.summary.cashOut), "red"],
                      ["إيداعات الخزنة", fmt(shiftDetail.summary.safeDropTotal), "orange"],
                      ["مرتجعات نقدية", fmt(shiftDetail.summary.cashRefunds), "red"],
                    ].map(([label, value, color]) => (
                      <tr key={label} className="border-b">
                        <td className="py-1.5">{label}</td>
                        <td className={cn("text-left font-mono", color === "green" ? "text-green-600" : color === "red" ? "text-red-600" : color === "orange" ? "text-orange-600" : "")}>
                          {color === "green" ? "+" : color === "red" || color === "orange" ? "-" : ""}{value}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-b font-bold bg-blue-50">
                      <td className="py-1.5">النقدي المتوقع</td>
                      <td className="text-left font-mono">{fmt(shiftDetail.summary.expectedCash)}</td>
                    </tr>
                    {shiftDetail.summary.countedCash != null && (
                      <>
                        <tr className="border-b"><td className="py-1.5">النقدي الفعلي</td><td className="text-left font-mono">{fmt(shiftDetail.summary.countedCash)}</td></tr>
                        <tr className={cn("font-bold", Number(shiftDetail.summary.variance ?? 0) >= 0 ? "text-green-700" : "text-red-700")}>
                          <td className="py-1.5">الفرق</td>
                          <td className="text-left font-mono">{(Number(shiftDetail.summary.variance ?? 0) >= 0 ? "+" : "") + fmt(shiftDetail.summary.variance)}</td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
              {shiftDetail.movements?.length > 0 && (
                <div>
                  <p className="font-bold mb-2">حركات النقدية ({shiftDetail.movements.length})</p>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {shiftDetail.movements.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between text-xs bg-muted/20 p-2 rounded">
                        <span className="text-muted-foreground">{fmtDate(m.createdAt)}</span>
                        <Badge variant="outline" className="text-xs">{m.type === "cash_in" ? "إيداع" : m.type === "cash_out" ? "سحب" : "خزنة"}</Badge>
                        <span className={cn("font-mono font-bold", m.type === "cash_in" ? "text-green-600" : "text-red-600")}>
                          {m.type === "cash_in" ? "+" : "-"}{fmt(m.amount)}
                        </span>
                        <span className="text-muted-foreground truncate max-w-24">{m.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {shiftDetail.receipts?.length > 0 && (
                <div>
                  <p className="font-bold mb-2">الإيصالات ({shiftDetail.receipts.length})</p>
                  <div className="max-h-40 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 sticky top-0">
                        <tr>
                          <th className="text-right p-1.5">رقم الفاتورة</th>
                          <th className="text-right p-1.5">النوع</th>
                          <th className="text-right p-1.5">الدفع</th>
                          <th className="text-left p-1.5">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shiftDetail.receipts.map((r: any) => (
                          <tr key={r.id} className="border-t">
                            <td className="p-1.5 font-mono">{r.invoiceNumber}</td>
                            <td className="p-1.5">{r.type === "sale" ? "بيع" : "مرتجع"}</td>
                            <td className="p-1.5">{r.paymentMethod}</td>
                            <td className={cn("p-1.5 text-left font-mono", r.type === "return" ? "text-red-600" : "")}>{fmt(r.totalAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="flex gap-2 pt-2 border-t">
                <Button onClick={() => window.print()} variant="outline" size="sm">
                  <Printer className="w-4 h-4 ml-1" /> طباعة
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Cash Movements Tab ───────────────────────────────────────────────────────
function CashMovementsTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const [type, setType] = useState<"all" | "cash_in" | "cash_out" | "safe_drop">("all");
  const { data, isLoading } = trpc.posShift.getCashMovementsLog.useQuery({ fromDate, toDate, type });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <FilterBar>
        {[["من",fromDate,(v: string) => setFromDate(v)],["إلى",toDate,(v: string) => setToDate(v)]].map(([label,value,onChange]: any) => (
          <div key={label} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{label}</span>
            <input type="date" value={value} onChange={e => onChange(e.target.value)}
              style={{ height: 30, border: "1px solid #dde6f0", borderRadius: 4, padding: "0 8px", fontSize: 13 }} />
          </div>
        ))}
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>النوع</span>
          <Select value={type} onValueChange={(v: any) => setType(v)}>
            <SelectTrigger style={{ height: 30, width: 120, fontSize: 12 }}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">الكل</SelectItem>
              <SelectItem value="cash_in">إيداع</SelectItem>
              <SelectItem value="cash_out">سحب</SelectItem>
              <SelectItem value="safe_drop">إيداع خزنة</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </FilterBar>

      {data && (
        <KPIStrip items={[
          { title: "إجمالي الإيداعات", value: fmt(data.totals.cashIn), color: "#16a34a" },
          { title: "إجمالي السحوبات", value: fmt(data.totals.cashOut), color: "#ef4444" },
          { title: "إيداعات الخزنة", value: fmt(data.totals.safeDrop), color: "#f59e0b" },
        ]} />
      )}

      <div style={{ flex: 1, overflowY: "auto" }}>
        {isLoading ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>جاري التحميل...</div>
        ) : !data?.rows?.length ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>لا توجد حركات نقدية</div>
        ) : (
          <ETable headers={["الوقت","النوع","المبلغ","السبب","المنفذ"]}>
            {data.rows.map((m: any) => (
              <tr key={m.id} style={{ borderBottom: "1px solid #e9eef5", background: "transparent" }}
                onMouseEnter={e => (e.currentTarget.style.background = "#f8fafc")}
                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                <td style={{ padding: "6px 10px", fontSize: 11, color: "#94a3b8" }}>{fmtDate(m.createdAt)}</td>
                <td style={{ padding: "6px 10px" }}>
                  <Badge variant="outline" className={cn("text-xs", m.type === "cash_in" ? "border-green-300 text-green-700" : m.type === "safe_drop" ? "border-orange-300 text-orange-700" : "border-red-300 text-red-700")}>
                    {m.type === "cash_in" ? "إيداع" : m.type === "cash_out" ? "سحب" : "خزنة"}
                  </Badge>
                </td>
                <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: 700, color: m.type === "cash_in" ? "#16a34a" : "#ef4444" }}>
                  {m.type === "cash_in" ? "+" : "-"}{fmt(m.amount)}
                </td>
                <td style={{ padding: "6px 10px", fontSize: 11, color: "#64748b" }}>{m.reason}</td>
                <td style={{ padding: "6px 10px", fontSize: 11 }}>{m.performedBy}</td>
              </tr>
            ))}
          </ETable>
        )}
      </div>
    </div>
  );
}

// ─── GL Reconciliation Tab ────────────────────────────────────────────────────
function GLReconciliationTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const { data, isLoading } = trpc.posShift.getPOSvsGLReconciliation.useQuery({ fromDate, toDate });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <FilterBar>
        {[["من",fromDate,(v: string) => setFromDate(v)],["إلى",toDate,(v: string) => setToDate(v)]].map(([label,value,onChange]: any) => (
          <div key={label} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{label}</span>
            <input type="date" value={value} onChange={e => onChange(e.target.value)}
              style={{ height: 30, border: "1px solid #dde6f0", borderRadius: 4, padding: "0 8px", fontSize: 13 }} />
          </div>
        ))}
      </FilterBar>

      <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
        {isLoading ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>جاري التحميل...</div>
        ) : data ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Status Banner */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 6, border: `2px solid ${data.isReconciled ? "#86efac" : "#fca5a5"}`, background: data.isReconciled ? "#f0fdf4" : "#fff5f5" }}>
              {data.isReconciled
                ? <CheckCircle size={28} color="#16a34a" />
                : <XCircle size={28} color="#ef4444" />}
              <div>
                <p style={{ fontWeight: 700, fontSize: 15, color: data.isReconciled ? "#15803d" : "#b91c1c" }}>
                  {data.isReconciled ? "المطابقة ناجحة — الأرصدة متوازنة" : "تحذير — يوجد فرق في المطابقة"}
                </p>
                <p style={{ fontSize: 11, color: "#64748b" }}>الفترة: {fromDate} إلى {toDate}</p>
              </div>
            </div>

            {/* Comparison */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {[
                { title: "مبيعات POS", rows: [["نقدي", fmt(data.pos.cashSales)],["بطاقة", fmt(data.pos.cardSales)],["إجمالي المبيعات", fmt(data.pos.totalSales)],["المرتجعات", `-${fmt(data.pos.totalReturns)}`],["صافي المبيعات", fmt(data.pos.netSales)]] },
                { title: "دفتر الأستاذ (GL)", rows: [["إجمالي الدائن (قيود POS)", fmt(data.gl.totalCredit)],["الفرق", fmt(data.reconciliationDiff)]] },
              ].map(panel => (
                <div key={panel.title} style={{ border: "1px solid #dde6f0", borderRadius: 6, overflow: "hidden" }}>
                  <div style={{ padding: "7px 12px", background: "#1e3a5f", color: "#e2e8f0", fontSize: 12, fontWeight: 700 }}>{panel.title}</div>
                  <table style={{ width: "100%", fontSize: 13 }}>
                    <tbody>
                      {panel.rows.map(([label, value]) => (
                        <tr key={label} style={{ borderBottom: "1px solid #e9eef5" }}>
                          <td style={{ padding: "6px 12px" }}>{label}</td>
                          <td style={{ padding: "6px 12px", textAlign: "left", fontFamily: "monospace" }}>{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            {!data.isReconciled && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "#fff5f5", border: "1px solid #fca5a5", borderRadius: 6, fontSize: 12, color: "#b91c1c" }}>
                <AlertTriangle size={14} />يوجد فرق بمقدار {fmt(Math.abs(data.reconciliationDiff))} يتطلب مراجعة
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ─── Cashier Performance Tab ──────────────────────────────────────────────────
function CashierPerformanceTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const { data, isLoading } = trpc.posShift.getCashierPerformance.useQuery({ fromDate, toDate });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <FilterBar>
        {[["من",fromDate,(v: string) => setFromDate(v)],["إلى",toDate,(v: string) => setToDate(v)]].map(([label,value,onChange]: any) => (
          <div key={label} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{label}</span>
            <input type="date" value={value} onChange={e => onChange(e.target.value)}
              style={{ height: 30, border: "1px solid #dde6f0", borderRadius: 4, padding: "0 8px", fontSize: 13 }} />
          </div>
        ))}
      </FilterBar>
      <div style={{ flex: 1, overflowY: "auto" }}>
        {isLoading ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>جاري التحميل...</div>
        ) : !data?.length ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>لا توجد بيانات</div>
        ) : (
          <ETable headers={["الكاشير","عدد الورديات","إجمالي المبيعات","عدد الإيصالات","متوسط الفاتورة","الفروقات"]}>
            {(data as any[]).map((row: any, i: number) => (
              <tr key={i} style={{ borderBottom: "1px solid #e9eef5", background: i % 2 === 0 ? "#fff" : "#fafbfc" }}>
                <td style={{ padding: "7px 10px", fontWeight: 600 }}>{row.cashierName}</td>
                <td style={{ padding: "7px 10px" }}>{row.shiftCount}</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(row.totalSales)}</td>
                <td style={{ padding: "7px 10px" }}>{row.receiptCount}</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{fmt(row.avgInvoice)}</td>
                <td style={{ padding: "7px 10px", fontFamily: "monospace", fontWeight: 700, color: Number(row.totalVariance ?? 0) === 0 ? "#94a3b8" : Number(row.totalVariance ?? 0) > 0 ? "#16a34a" : "#ef4444" }}>
                  {(Number(row.totalVariance ?? 0) >= 0 ? "+" : "") + fmt(row.totalVariance)}
                </td>
              </tr>
            ))}
          </ETable>
        )}
      </div>
    </div>
  );
}

// ─── Terminals Tab ────────────────────────────────────────────────────────────
function TerminalsTab() {
  const { data: terminals, isLoading, refetch } = trpc.posShift.getTerminals.useQuery();
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [warehouseId, setWarehouseId] = useState("1");
  const { data: warehouses } = trpc.inventory.getWarehouses.useQuery();

  const addMutation = trpc.posShift.createTerminal.useMutation({
    onSuccess: () => { toast.success("تمت إضافة الطرفية"); setShowAdd(false); setNewName(""); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div style={{ padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>إدارة الطرفيات</span>
        <Button size="sm" onClick={() => setShowAdd(true)}>إضافة طرفية</Button>
      </div>

      {isLoading ? (
        <div style={{ padding: 24, textAlign: "center", color: "#94a3b8" }}>جاري التحميل...</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 10 }}>
          {terminals?.map((t: any) => (
            <div key={t.id} style={{ padding: "12px 14px", border: `1.5px solid ${t.isActive ? "#86efac" : "#e2e8f0"}`, borderRadius: 6, background: t.isActive ? "#f0fdf4" : "#f8fafc" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>{t.name}</div>
                  {t.notes && <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{t.notes}</div>}
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>كود: {t.terminalCode}</div>
                </div>
                <Badge variant={t.isActive ? "default" : "secondary"} className={t.isActive ? "bg-green-100 text-green-800" : ""}>
                  {t.isActive ? "نشطة" : "معطلة"}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent dir="rtl">
          <DialogHeader><DialogTitle>إضافة طرفية جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><Label>اسم الطرفية</Label>
              <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="مثال: كاشير 1" autoFocus /></div>
            <div><Label>المستودع</Label>
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {warehouses?.map((w: any) => <SelectItem key={w.id} value={w.id.toString()}>{w.nameAr}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" onClick={() => setShowAdd(false)}>إلغاء</Button>
            <Button onClick={() => {
              if (!newName.trim()) { toast.error("أدخل اسم الطرفية"); return; }
              addMutation.mutate({ name: newName, warehouseId: parseInt(warehouseId) });
            }} disabled={addMutation.isPending}>
              {addMutation.isPending ? "جاري الإضافة..." : "إضافة"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function POSReports() {
  return (
    <ERPLayout>
      <div style={{ display: "flex", flexDirection: "column", height: "100%" }} dir="rtl">

        {/* Sticky Navy Header */}
        <div style={{
          background: "linear-gradient(135deg,#1e3a5f 0%,#0d2240 100%)",
          borderBottom: "2px solid #0d2240",
          height: 44, display: "flex", alignItems: "center", gap: 10,
          padding: "0 14px", flexShrink: 0
        }}>
          <a href="/pos" style={{ display: "flex", alignItems: "center", gap: 4, color: "#a8c4e0", fontSize: 12, textDecoration: "none" }}>
            <ArrowRight size={13} style={{ transform: "rotate(180deg)" }} />نقطة البيع
          </a>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
          <BarChart3 size={14} color="#6b9bc8" />
          <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>تقارير نقطة البيع — Enterprise</span>
          <div style={{ flex: 1 }} />
          <button onClick={() => window.print()}
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <Printer size={12} />طباعة
          </button>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="zreport" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <TabsList style={{ borderRadius: 0, borderBottom: "1px solid #dde6f0", background: "#f8fafc", height: 38, padding: "0 12px", gap: 2, justifyContent: "flex-start", flexShrink: 0 }}>
            {[
              { value: "zreport", label: "Z-Report" },
              { value: "shifts", label: "الورديات" },
              { value: "cash", label: "النقدية" },
              { value: "gl", label: "مطابقة GL" },
              { value: "cashiers", label: "الكاشيرين" },
              { value: "terminals", label: "الطرفيات" },
            ].map(tab => (
              <TabsTrigger key={tab.value} value={tab.value}
                style={{ fontSize: 12, height: 30, padding: "0 12px" }}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="zreport" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", margin: 0 }}>
            <ZReportTab />
          </TabsContent>
          <TabsContent value="shifts" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", margin: 0 }}>
            <ShiftListTab />
          </TabsContent>
          <TabsContent value="cash" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", margin: 0 }}>
            <CashMovementsTab />
          </TabsContent>
          <TabsContent value="gl" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", margin: 0 }}>
            <GLReconciliationTab />
          </TabsContent>
          <TabsContent value="cashiers" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", margin: 0 }}>
            <CashierPerformanceTab />
          </TabsContent>
          <TabsContent value="terminals" style={{ flex: 1, overflowY: "auto", margin: 0 }}>
            <TerminalsTab />
          </TabsContent>
        </Tabs>
      </div>
    </ERPLayout>
  );
}
