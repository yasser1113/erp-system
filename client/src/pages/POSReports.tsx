/**
 * POS Enterprise Reports — Hardened Shift Management
 * Tabs: Z-Report | Shift List | Cash Movements | GL Reconciliation | Cashier Performance | Terminals
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import ERPLayout from "@/components/ERPLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Printer, RefreshCw, TrendingUp, Clock, DollarSign,
  CreditCard, Banknote, AlertTriangle, CheckCircle, XCircle,
  BarChart3, FileText, Eye, Users, Vault, ArrowLeftRight
} from "lucide-react";
import { cn } from "@/lib/utils";

function fmt(v: number | string | null | undefined) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v ?? 0));
}
function fmtDate(ts: number | string | Date | null | undefined) {
  if (!ts) return "—";
  return new Date(Number(ts)).toLocaleString("ar-SA");
}

// ─── KPI Card ────────────────────────────────────────────────────────────────
function KPI({ title, value, sub, icon: Icon, color = "blue" }: {
  title: string; value: string; sub?: string;
  icon: React.ElementType; color?: "blue" | "green" | "red" | "yellow" | "purple";
}) {
  const bg = { blue: "bg-blue-50 border-blue-200 text-blue-700", green: "bg-green-50 border-green-200 text-green-700", red: "bg-red-50 border-red-200 text-red-700", yellow: "bg-yellow-50 border-yellow-200 text-yellow-700", purple: "bg-purple-50 border-purple-200 text-purple-700" };
  return (
    <Card className={cn("border", bg[color])}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs opacity-70">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {sub && <p className="text-xs opacity-60 mt-0.5">{sub}</p>}
          </div>
          <Icon className="w-5 h-5 opacity-30 mt-1" />
        </div>
      </CardContent>
    </Card>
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
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <Label className="text-xs">التاريخ</Label>
              <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-40" />
            </div>
            <div>
              <Label className="text-xs">الطرفية</Label>
              <Select value={terminalId} onValueChange={setTerminalId}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">جميع الطرفيات</SelectItem>
                  {terminals?.map((t: any) => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="w-4 h-4 ml-1" /> تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 ml-1" /> طباعة Z-Report
            </Button>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
      ) : zReport ? (
        <div className="space-y-4" id="z-report-print">
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI title="صافي المبيعات" value={fmt(s?.netSales)} icon={TrendingUp} color="green" />
            <KPI title="عدد الإيصالات" value={String(s?.receiptCount ?? 0)} sub="إيصال" icon={FileText} color="blue" />
            <KPI title="المرتجعات" value={fmt(s?.totalReturns)} icon={ArrowLeftRight} color="red" />
            <KPI title="الفروقات النقدية" value={fmt(s?.totalVariance)} icon={Vault} color={Number(s?.totalVariance ?? 0) === 0 ? "green" : "red"} />
          </div>

          {/* Payment Breakdown */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">توزيع طرق الدفع</CardTitle></CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-right p-3">طريقة الدفع</th>
                    <th className="text-left p-3">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t"><td className="p-3 flex items-center gap-2"><Banknote className="w-4 h-4 text-green-600" />نقدي</td><td className="p-3 text-left font-mono">{fmt(s?.totalCashSales)}</td></tr>
                  <tr className="border-t"><td className="p-3 flex items-center gap-2"><CreditCard className="w-4 h-4 text-blue-600" />بطاقة ائتمان</td><td className="p-3 text-left font-mono">{fmt(s?.totalCardSales)}</td></tr>
                  <tr className="border-t"><td className="p-3 flex items-center gap-2"><ArrowLeftRight className="w-4 h-4 text-purple-600" />تحويل بنكي</td><td className="p-3 text-left font-mono">{fmt(s?.totalTransferSales)}</td></tr>
                  <tr className="border-t font-bold bg-muted/30"><td className="p-3">الإجمالي</td><td className="p-3 text-left font-mono">{fmt(s?.totalSales)}</td></tr>
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Cash Movements */}
          {zReport.movements?.length > 0 && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">حركات النقدية</CardTitle></CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-right p-3">الوقت</th>
                      <th className="text-right p-3">النوع</th>
                      <th className="text-left p-3">المبلغ</th>
                      <th className="text-right p-3">السبب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {zReport.movements.map((m: any) => (
                      <tr key={m.id} className="border-t">
                        <td className="p-3 text-xs">{fmtDate(m.createdAt)}</td>
                        <td className="p-3">
                          <Badge variant="outline" className="text-xs">
                            {m.type === "cash_in" ? "إيداع" : m.type === "cash_out" ? "سحب" : "خزنة"}
                          </Badge>
                        </td>
                        <td className={cn("p-3 text-left font-mono", m.type === "cash_in" ? "text-green-600" : "text-red-600")}>
                          {m.type === "cash_in" ? "+" : "-"}{fmt(m.amount)}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">{m.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Shifts Summary */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">ملخص الورديات</CardTitle></CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-right p-3">رقم الوردية</th>
                    <th className="text-right p-3">وقت الفتح</th>
                    <th className="text-right p-3">وقت الإغلاق</th>
                    <th className="text-left p-3">المبيعات</th>
                    <th className="text-left p-3">الفرق</th>
                    <th className="text-right p-3">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {zReport.shifts?.map((shift: any) => (
                    <tr key={shift.id} className="border-t">
                      <td className="p-3 font-mono text-xs">{shift.shiftNumber}</td>
                      <td className="p-3 text-xs">{fmtDate(shift.openTime)}</td>
                      <td className="p-3 text-xs">{shift.closeTime ? fmtDate(shift.closeTime) : "—"}</td>
                      <td className="p-3 text-left font-mono">{fmt(shift.totalSales)}</td>
                      <td className={cn("p-3 text-left font-mono font-bold", Number(shift.variance ?? 0) > 0 ? "text-green-600" : Number(shift.variance ?? 0) < 0 ? "text-red-600" : "text-muted-foreground")}>
                        {shift.variance != null ? (Number(shift.variance) >= 0 ? "+" : "") + fmt(shift.variance) : "—"}
                      </td>
                      <td className="p-3">
                        <Badge variant={shift.status === "open" ? "default" : "secondary"} className={shift.status === "open" ? "bg-green-100 text-green-800" : ""}>
                          {shift.status === "open" ? "مفتوحة" : "مغلقة"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="p-8 text-center text-muted-foreground">لا توجد ورديات لهذا التاريخ</div>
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
    status,
    page,
    pageSize: 20,
  });
  const { data: shiftDetail } = trpc.posShift.getShiftSummary.useQuery(
    { shiftId: selectedShiftId! },
    { enabled: !!selectedShiftId }
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div><Label className="text-xs">من</Label><Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36" /></div>
            <div><Label className="text-xs">إلى</Label><Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36" /></div>
            <div>
              <Label className="text-xs">الطرفية</Label>
              <Select value={terminalId} onValueChange={setTerminalId}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  {terminals?.map((t: any) => <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">الحالة</Label>
              <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  <SelectItem value="open">مفتوحة</SelectItem>
                  <SelectItem value="closed">مغلقة</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex justify-between items-center">
            <CardTitle className="text-sm">سجل الورديات ({shiftList?.total ?? 0})</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
          ) : !shiftList?.rows?.length ? (
            <div className="p-8 text-center text-muted-foreground">لا توجد ورديات</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-right p-3">رقم الوردية</th>
                      <th className="text-right p-3">وقت الفتح</th>
                      <th className="text-right p-3">وقت الإغلاق</th>
                      <th className="text-left p-3">المبيعات</th>
                      <th className="text-left p-3">النقدي المتوقع</th>
                      <th className="text-left p-3">النقدي الفعلي</th>
                      <th className="text-left p-3">الفرق</th>
                      <th className="text-right p-3">الحالة</th>
                      <th className="text-right p-3">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shiftList.rows.map((shift: any) => {
                      const variance = shift.countedCash != null ? Number(shift.countedCash) - Number(shift.expectedCash ?? 0) : null;
                      return (
                        <tr key={shift.id} className="border-t hover:bg-muted/30">
                          <td className="p-3 font-mono text-xs">{shift.shiftNumber}</td>
                          <td className="p-3 text-xs">{fmtDate(shift.openTime)}</td>
                          <td className="p-3 text-xs">{shift.closeTime ? fmtDate(shift.closeTime) : "—"}</td>
                          <td className="p-3 text-left font-mono">{fmt(shift.totalSales)}</td>
                          <td className="p-3 text-left font-mono">{fmt(shift.expectedCash)}</td>
                          <td className="p-3 text-left font-mono">{shift.countedCash != null ? fmt(shift.countedCash) : "—"}</td>
                          <td className={cn("p-3 text-left font-mono font-bold", variance === null ? "text-muted-foreground" : variance > 0 ? "text-green-600" : variance < 0 ? "text-red-600" : "text-muted-foreground")}>
                            {variance === null ? "—" : (variance >= 0 ? "+" : "") + fmt(variance)}
                          </td>
                          <td className="p-3">
                            <Badge variant={shift.status === "open" ? "default" : "secondary"} className={shift.status === "open" ? "bg-green-100 text-green-800" : ""}>
                              {shift.status === "open" ? "مفتوحة" : "مغلقة"}
                            </Badge>
                          </td>
                          <td className="p-3">
                            <Button size="sm" variant="ghost" onClick={() => setSelectedShiftId(shift.id)}>
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Pagination */}
              <div className="flex items-center justify-between p-3 border-t">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>السابق</Button>
                <span className="text-xs text-muted-foreground">صفحة {page} من {Math.ceil((shiftList.total ?? 0) / 20)}</span>
                <Button variant="outline" size="sm" disabled={page * 20 >= (shiftList.total ?? 0)} onClick={() => setPage(p => p + 1)}>التالي</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Shift Detail Dialog */}
      <Dialog open={!!selectedShiftId} onOpenChange={() => setSelectedShiftId(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader><DialogTitle>تفاصيل الوردية</DialogTitle></DialogHeader>
          {shiftDetail && (
            <div className="space-y-4 text-sm">
              {/* Summary */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-muted/30 p-3 rounded">
                  <p className="text-xs text-muted-foreground">إجمالي المبيعات</p>
                  <p className="text-xl font-bold text-green-700">{fmt(shiftDetail.summary.totalSales)}</p>
                </div>
                <div className="bg-muted/30 p-3 rounded">
                  <p className="text-xs text-muted-foreground">عدد الإيصالات</p>
                  <p className="text-xl font-bold">{shiftDetail.summary.receiptCount}</p>
                </div>
              </div>
              {/* Cash Reconciliation */}
              <div>
                <p className="font-bold mb-2">مطابقة النقدية</p>
                <table className="w-full text-xs">
                  <tbody>
                    <tr className="border-b"><td className="py-1.5">الرصيد الافتتاحي</td><td className="text-left font-mono">{fmt(shiftDetail.summary.openingFloat)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">مبيعات نقدية</td><td className="text-left font-mono text-green-600">+{fmt(shiftDetail.summary.cashSales)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">إيداعات نقدية</td><td className="text-left font-mono text-green-600">+{fmt(shiftDetail.summary.cashIn)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">سحوبات نقدية</td><td className="text-left font-mono text-red-600">-{fmt(shiftDetail.summary.cashOut)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">إيداعات الخزنة</td><td className="text-left font-mono text-orange-600">-{fmt(shiftDetail.summary.safeDropTotal)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">مرتجعات نقدية</td><td className="text-left font-mono text-red-600">-{fmt(shiftDetail.summary.cashRefunds)}</td></tr>
                    <tr className="border-b font-bold bg-muted/30"><td className="py-1.5">النقدي المتوقع</td><td className="text-left font-mono">{fmt(shiftDetail.summary.expectedCash)}</td></tr>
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
              {/* Movements */}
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
              {/* Receipts */}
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
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div><Label className="text-xs">من</Label><Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36" /></div>
            <div><Label className="text-xs">إلى</Label><Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36" /></div>
            <div>
              <Label className="text-xs">النوع</Label>
              <Select value={type} onValueChange={(v: any) => setType(v)}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  <SelectItem value="cash_in">إيداع</SelectItem>
                  <SelectItem value="cash_out">سحب</SelectItem>
                  <SelectItem value="safe_drop">إيداع خزنة</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {data && (
        <div className="grid grid-cols-3 gap-3">
          <KPI title="إجمالي الإيداعات" value={fmt(data.totals.cashIn)} icon={Banknote} color="green" />
          <KPI title="إجمالي السحوبات" value={fmt(data.totals.cashOut)} icon={DollarSign} color="red" />
          <KPI title="إيداعات الخزنة" value={fmt(data.totals.safeDrop)} icon={Vault} color="yellow" />
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
          ) : !data?.rows?.length ? (
            <div className="p-8 text-center text-muted-foreground">لا توجد حركات نقدية</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-right p-3">الوقت</th>
                  <th className="text-right p-3">النوع</th>
                  <th className="text-left p-3">المبلغ</th>
                  <th className="text-right p-3">السبب</th>
                  <th className="text-right p-3">المنفذ</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((m: any) => (
                  <tr key={m.id} className="border-t hover:bg-muted/20">
                    <td className="p-3 text-xs">{fmtDate(m.createdAt)}</td>
                    <td className="p-3">
                      <Badge variant="outline" className={cn("text-xs", m.type === "cash_in" ? "border-green-300 text-green-700" : m.type === "safe_drop" ? "border-orange-300 text-orange-700" : "border-red-300 text-red-700")}>
                        {m.type === "cash_in" ? "إيداع" : m.type === "cash_out" ? "سحب" : "خزنة"}
                      </Badge>
                    </td>
                    <td className={cn("p-3 text-left font-mono font-bold", m.type === "cash_in" ? "text-green-600" : "text-red-600")}>
                      {m.type === "cash_in" ? "+" : "-"}{fmt(m.amount)}
                    </td>
                    <td className="p-3 text-muted-foreground text-xs">{m.reason}</td>
                    <td className="p-3 text-xs">{m.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── GL Reconciliation Tab ────────────────────────────────────────────────────
function GLReconciliationTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const { data, isLoading } = trpc.posShift.getPOSvsGLReconciliation.useQuery({ fromDate, toDate });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div><Label className="text-xs">من</Label><Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36" /></div>
            <div><Label className="text-xs">إلى</Label><Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36" /></div>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
      ) : data ? (
        <div className="space-y-4">
          {/* Status Banner */}
          <Card className={cn("border-2", data.isReconciled ? "border-green-300 bg-green-50" : "border-red-300 bg-red-50")}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                {data.isReconciled
                  ? <CheckCircle className="w-8 h-8 text-green-600" />
                  : <XCircle className="w-8 h-8 text-red-600" />}
                <div>
                  <p className={cn("font-bold text-lg", data.isReconciled ? "text-green-700" : "text-red-700")}>
                    {data.isReconciled ? "المطابقة ناجحة — الأرصدة متوازنة" : "تحذير — يوجد فرق في المطابقة"}
                  </p>
                  <p className="text-sm text-muted-foreground">الفترة: {fromDate} إلى {toDate}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">مبيعات POS</CardTitle></CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <tbody>
                    <tr className="border-b"><td className="py-1.5">نقدي</td><td className="text-left font-mono">{fmt(data.pos.cashSales)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">بطاقة</td><td className="text-left font-mono">{fmt(data.pos.cardSales)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">إجمالي المبيعات</td><td className="text-left font-mono">{fmt(data.pos.totalSales)}</td></tr>
                    <tr className="border-b"><td className="py-1.5">المرتجعات</td><td className="text-left font-mono text-red-600">-{fmt(data.pos.totalReturns)}</td></tr>
                    <tr className="font-bold"><td className="py-1.5">صافي المبيعات</td><td className="text-left font-mono">{fmt(data.pos.netSales)}</td></tr>
                  </tbody>
                </table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">دفتر الأستاذ (GL)</CardTitle></CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <tbody>
                    <tr className="border-b"><td className="py-1.5">إجمالي الدائن (قيود POS)</td><td className="text-left font-mono">{fmt(data.gl.totalCredit)}</td></tr>
                    <tr className={cn("font-bold", !data.isReconciled ? "text-red-700" : "text-green-700")}>
                      <td className="py-1.5">الفرق</td>
                      <td className="text-left font-mono">{fmt(data.reconciliationDiff)}</td>
                    </tr>
                  </tbody>
                </table>
                {!data.isReconciled && (
                  <div className="mt-3 bg-red-50 border border-red-200 p-3 rounded text-xs text-red-700">
                    <AlertTriangle className="w-4 h-4 inline ml-1" />
                    يوجد فرق بمقدار {fmt(Math.abs(data.reconciliationDiff))} يتطلب مراجعة
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ─── Cashier Performance Tab ──────────────────────────────────────────────────
function CashierPerformanceTab() {
  const [fromDate, setFromDate] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().substring(0, 10); });
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const { data, isLoading } = trpc.posShift.getCashierPerformance.useQuery({ fromDate, toDate });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div><Label className="text-xs">من</Label><Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36" /></div>
            <div><Label className="text-xs">إلى</Label><Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36" /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">أداء الكاشيرين</CardTitle></CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
          ) : !data?.length ? (
            <div className="p-8 text-center text-muted-foreground">لا توجد بيانات</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-right p-3">الكاشير</th>
                  <th className="text-right p-3">عدد الورديات</th>
                  <th className="text-left p-3">إجمالي المبيعات</th>
                  <th className="text-left p-3">عدد الإيصالات</th>
                  <th className="text-left p-3">متوسط الفاتورة</th>
                  <th className="text-left p-3">الفروقات</th>
                </tr>
              </thead>
              <tbody>
                {(data as any[]).map((row: any, i: number) => (
                  <tr key={i} className="border-t hover:bg-muted/20">
                    <td className="p-3 font-medium">{row.cashierName}</td>
                    <td className="p-3">{row.shiftCount}</td>
                    <td className="p-3 text-left font-mono">{fmt(row.totalSales)}</td>
                    <td className="p-3 text-left">{row.receiptCount}</td>
                    <td className="p-3 text-left font-mono">{fmt(row.avgInvoice)}</td>
                    <td className={cn("p-3 text-left font-mono font-bold", Number(row.totalVariance ?? 0) === 0 ? "text-muted-foreground" : Number(row.totalVariance ?? 0) > 0 ? "text-green-600" : "text-red-600")}>
                      {(Number(row.totalVariance ?? 0) >= 0 ? "+" : "") + fmt(row.totalVariance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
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
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-medium">إدارة الطرفيات</h3>
        <Button size="sm" onClick={() => setShowAdd(true)}>إضافة طرفية</Button>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-muted-foreground">جاري التحميل...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {terminals?.map((t: any) => (
            <Card key={t.id} className={cn("border", t.isActive ? "border-green-200" : "border-muted")}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-bold">{t.name}</p>
                    {t.notes && <p className="text-xs text-muted-foreground mt-0.5">{t.notes}</p>}
                    <p className="text-xs text-muted-foreground mt-1">كود: {t.terminalCode}</p>
                  </div>
                  <Badge variant={t.isActive ? "default" : "secondary"} className={t.isActive ? "bg-green-100 text-green-800" : ""}>
                    {t.isActive ? "نشطة" : "معطلة"}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent dir="rtl">
          <DialogHeader><DialogTitle>إضافة طرفية جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>اسم الطرفية</Label>
              <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="مثال: كاشير 1" autoFocus />
            </div>
            <div>
              <Label>المستودع</Label>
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
      <div className="p-6 space-y-4" dir="rtl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">تقارير نقطة البيع — Enterprise</h1>
            <p className="text-muted-foreground text-sm">إدارة الورديات والمطابقة المحاسبية وأداء الكاشيرين</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => window.print()} className="print:hidden">
            <Printer className="w-4 h-4 ml-1" /> طباعة
          </Button>
        </div>

        <Tabs defaultValue="zreport">
          <TabsList className="grid grid-cols-5 w-full max-w-2xl">
            <TabsTrigger value="zreport">Z-Report</TabsTrigger>
            <TabsTrigger value="shifts">الورديات</TabsTrigger>
            <TabsTrigger value="cash">النقدية</TabsTrigger>
            <TabsTrigger value="gl">مطابقة GL</TabsTrigger>
            <TabsTrigger value="cashiers">الكاشيرين</TabsTrigger>
          </TabsList>

          <TabsContent value="zreport" className="mt-4"><ZReportTab /></TabsContent>
          <TabsContent value="shifts" className="mt-4"><ShiftListTab /></TabsContent>
          <TabsContent value="cash" className="mt-4"><CashMovementsTab /></TabsContent>
          <TabsContent value="gl" className="mt-4"><GLReconciliationTab /></TabsContent>
          <TabsContent value="cashiers" className="mt-4"><CashierPerformanceTab /></TabsContent>
        </Tabs>
      </div>
    </ERPLayout>
  );
}
