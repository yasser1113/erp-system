import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  FileText,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  CheckCircle,
  Clock,
  RefreshCw,
  Settings,
  TrendingUp,
  TrendingDown,
} from "lucide-react";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const today = new Date().toISOString().split("T")[0];
const firstOfMonth = today.slice(0, 8) + "01";

const statusColor: Record<string, string> = {
  not_submitted: "bg-gray-100 text-gray-700",
  pending: "bg-yellow-100 text-yellow-700",
  cleared: "bg-green-100 text-green-700",
  reported: "bg-blue-100 text-blue-700",
  rejected: "bg-red-100 text-red-700",
  error: "bg-red-200 text-red-800",
};

const statusLabel: Record<string, string> = {
  not_submitted: "لم يُرسل",
  pending: "قيد الإرسال",
  cleared: "مُخلَّص",
  reported: "مُبلَّغ",
  rejected: "مرفوض",
  error: "خطأ",
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VatZatca() {
  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [activeTab, setActiveTab] = useState("summary");
  const [queueFilter, setQueueFilter] = useState<"all" | "not_submitted" | "cleared" | "reported" | "rejected" | "error" | "pending">("all");

  // Queries
  const summary = trpc.vatZatca.vat.getSummary.useQuery({ fromDate, toDate });
  const detailed = trpc.vatZatca.vat.getDetailed.useQuery(
    { fromDate, toDate, invoiceType: "all", page: 1, pageSize: 50 },
    { enabled: activeTab === "detailed" }
  );
  const glRecon = trpc.vatZatca.vat.getGlReconciliation.useQuery(
    { fromDate, toDate },
    { enabled: activeTab === "reconciliation" }
  );
  const queueSummary = trpc.vatZatca.zatca.getQueueSummary.useQuery();
  const queueItems = trpc.vatZatca.zatca.getQueueItems.useQuery(
    { status: queueFilter, page: 1, pageSize: 50 },
    { enabled: activeTab === "queue" }
  );
  const zatcaSettings = trpc.vatZatca.zatca.getSettings.useQuery(
    undefined,
    { enabled: activeTab === "settings" }
  );
  const chainVerify = trpc.vatZatca.zatca.verifyChain.useQuery(
    { limit: 200 },
    { enabled: activeTab === "chain" }
  );

  // Mutations
  const stampAll = trpc.vatZatca.zatca.stampAllPending.useMutation({
    onSuccess: (data) => {
      toast.success(`تم ختم ${data.stamped} فاتورة بنجاح`);
      queueSummary.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const s = summary.data;

  return (
    <div className="p-6 space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">ضريبة القيمة المضافة وZATCA</h1>
          <p className="text-muted-foreground text-sm mt-1">
            إدارة الضريبة والفوترة الإلكترونية — API غير مفعَّل (وضع التهيئة)
          </p>
        </div>
        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 px-3 py-1">
          <Clock className="w-3 h-3 ml-1" />
          ZATCA API معطَّل
        </Badge>
      </div>

      {/* Date Filter */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium">من:</label>
              <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-40" />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium">إلى:</label>
              <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-40" />
            </div>
            <Button variant="outline" onClick={() => summary.refetch()} size="sm">
              <RefreshCw className="w-4 h-4 ml-1" />
              تحديث
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards */}
      {s && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">مخرجات الضريبة (مبيعات)</p>
              <p className="text-2xl font-bold text-green-600 mt-1">{fmt(s.sales.vatOutput)}</p>
              <p className="text-xs text-muted-foreground mt-1">{s.sales.invoiceCount} فاتورة</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">مدخلات الضريبة (مشتريات)</p>
              <p className="text-2xl font-bold text-blue-600 mt-1">{fmt(s.purchases.vatInput)}</p>
              <p className="text-xs text-muted-foreground mt-1">{s.purchases.invoiceCount} فاتورة</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">صافي الضريبة المستحقة</p>
              <p className={`text-2xl font-bold mt-1 ${s.vatSummary.vatNet >= 0 ? "text-red-600" : "text-green-600"}`}>
                {fmt(Math.abs(s.vatSummary.vatNet))}
              </p>
              <Badge className={`text-xs mt-1 ${s.vatSummary.status === "payable" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>
                {s.vatSummary.status === "payable" ? "مستحقة للدفع" : "مستردة"}
              </Badge>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">فواتير في طابور ZATCA</p>
              <p className="text-2xl font-bold text-purple-600 mt-1">
                {queueSummary.data?.total ?? 0}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {queueSummary.data?.notSubmitted ?? 0} لم تُرسل
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="summary">ملخص الضريبة</TabsTrigger>
          <TabsTrigger value="detailed">تفصيلي</TabsTrigger>
          <TabsTrigger value="reconciliation">مطابقة GL</TabsTrigger>
          <TabsTrigger value="queue">طابور ZATCA</TabsTrigger>
          <TabsTrigger value="chain">سلسلة الهاش</TabsTrigger>
          <TabsTrigger value="settings">الإعدادات</TabsTrigger>
        </TabsList>

        {/* ── Summary Tab ── */}
        <TabsContent value="summary">
          {s && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
              {/* Sales VAT Breakdown */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-green-600" />
                    مخرجات الضريبة — المبيعات
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <tbody className="divide-y">
                      <tr className="py-2">
                        <td className="py-2 text-muted-foreground">الإيراد الخاضع (15%)</td>
                        <td className="py-2 text-left font-medium">{fmt(s.sales.subtotal - s.sales.vatExempt - s.sales.vatZero - s.sales.vatOutOfScope)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-muted-foreground">ضريبة المخرجات</td>
                        <td className="py-2 text-left font-bold text-green-600">{fmt(s.sales.vatOutput)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-muted-foreground">معفاة من الضريبة</td>
                        <td className="py-2 text-left">{fmt(s.sales.vatExempt)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-muted-foreground">صفرية المعدل</td>
                        <td className="py-2 text-left">{fmt(s.sales.vatZero)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-muted-foreground">خارج النطاق</td>
                        <td className="py-2 text-left">{fmt(s.sales.vatOutOfScope)}</td>
                      </tr>
                      <tr className="border-t-2">
                        <td className="py-2 font-bold">إجمالي المبيعات</td>
                        <td className="py-2 text-left font-bold">{fmt(s.sales.totalAmount)}</td>
                      </tr>
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {/* Purchases VAT + Net */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-blue-600" />
                    مدخلات الضريبة — المشتريات
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <tbody className="divide-y">
                      <tr>
                        <td className="py-2 text-muted-foreground">إجمالي المشتريات (قبل الضريبة)</td>
                        <td className="py-2 text-left font-medium">{fmt(s.purchases.subtotal)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-muted-foreground">ضريبة المدخلات</td>
                        <td className="py-2 text-left font-bold text-blue-600">{fmt(s.purchases.vatInput)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 font-bold">إجمالي المشتريات</td>
                        <td className="py-2 text-left font-bold">{fmt(s.purchases.totalAmount)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="mt-4 p-4 rounded-lg bg-muted">
                    <p className="text-sm font-bold mb-2">صافي الضريبة المستحقة</p>
                    <div className="flex justify-between text-sm">
                      <span>مخرجات المبيعات</span>
                      <span>{fmt(s.vatSummary.netVatOutput)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>مدخلات المشتريات</span>
                      <span>({fmt(s.vatSummary.vatInput)})</span>
                    </div>
                    <div className="flex justify-between font-bold text-base border-t mt-2 pt-2">
                      <span>الصافي</span>
                      <span className={s.vatSummary.vatNet >= 0 ? "text-red-600" : "text-green-600"}>
                        {fmt(Math.abs(s.vatSummary.vatNet))} {s.vatSummary.status === "payable" ? "(مستحق)" : "(مسترد)"}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ── Detailed Tab ── */}
        <TabsContent value="detailed">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base">تقرير الضريبة التفصيلي</CardTitle>
            </CardHeader>
            <CardContent>
              {detailed.isLoading ? (
                <p className="text-center text-muted-foreground py-8">جاري التحميل...</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>رقم الفاتورة</TableHead>
                      <TableHead>التاريخ</TableHead>
                      <TableHead>النوع</TableHead>
                      <TableHead>الطرف</TableHead>
                      <TableHead className="text-left">الصافي</TableHead>
                      <TableHead className="text-left">الضريبة</TableHead>
                      <TableHead className="text-left">الإجمالي</TableHead>
                      <TableHead>UUID</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailed.data?.data.map(inv => (
                      <TableRow key={`${inv.docType}-${inv.id}`}>
                        <TableCell className="font-mono text-xs">{inv.invoiceNumber}</TableCell>
                        <TableCell>{String(inv.invoiceDate).split("T")[0]}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={inv.docType === "sales" ? "text-green-700" : "text-blue-700"}>
                            {inv.docType === "sales" ? "مبيعات" : "مشتريات"}
                            {inv.invoiceType === "return" && " (مرتجع)"}
                          </Badge>
                        </TableCell>
                        <TableCell>{inv.partyName}</TableCell>
                        <TableCell className="text-left">{fmt(inv.subtotal)}</TableCell>
                        <TableCell className="text-left font-medium">{fmt(inv.vatAmount)}</TableCell>
                        <TableCell className="text-left font-bold">{fmt(inv.totalAmount)}</TableCell>
                        <TableCell>
                          {inv.hasQr ? (
                            <Badge className="bg-green-100 text-green-700 text-xs">
                              <QrCode className="w-3 h-3 ml-1" />
                              مختوم
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-gray-500">بدون QR</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── GL Reconciliation Tab ── */}
        <TabsContent value="reconciliation">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                مطابقة الضريبة مع دفتر الأستاذ
              </CardTitle>
            </CardHeader>
            <CardContent>
              {glRecon.isLoading ? (
                <p className="text-center text-muted-foreground py-8">جاري التحميل...</p>
              ) : glRecon.data ? (
                <div className="space-y-4">
                  {/* Overall Status */}
                  <div className={`p-4 rounded-lg flex items-center gap-3 ${glRecon.data.overallReconciled ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
                    {glRecon.data.overallReconciled ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-600" />
                    )}
                    <span className={`font-bold ${glRecon.data.overallReconciled ? "text-green-700" : "text-red-700"}`}>
                      {glRecon.data.overallReconciled ? "المطابقة ناجحة — الضريبة متوازنة مع دفتر الأستاذ" : "تحذير: يوجد فرق بين الضريبة ودفتر الأستاذ"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* VAT Output */}
                    <div className="border rounded-lg p-4">
                      <h4 className="font-bold mb-3 text-green-700">ضريبة المخرجات (2102)</h4>
                      <table className="w-full text-sm">
                        <tbody>
                          <tr className="border-b">
                            <td className="py-1 text-muted-foreground">من الفواتير</td>
                            <td className="py-1 text-left font-medium">{fmt(glRecon.data.vatOutput.fromInvoices)}</td>
                          </tr>
                          <tr className="border-b">
                            <td className="py-1 text-muted-foreground">من دفتر الأستاذ</td>
                            <td className="py-1 text-left font-medium">{fmt(glRecon.data.vatOutput.fromGL)}</td>
                          </tr>
                          <tr>
                            <td className="py-1 font-bold">الفرق</td>
                            <td className={`py-1 text-left font-bold ${glRecon.data.vatOutput.reconciled ? "text-green-600" : "text-red-600"}`}>
                              {fmt(glRecon.data.vatOutput.difference)}
                              {glRecon.data.vatOutput.reconciled && " ✓"}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* VAT Input */}
                    <div className="border rounded-lg p-4">
                      <h4 className="font-bold mb-3 text-blue-700">ضريبة المدخلات (2103)</h4>
                      <table className="w-full text-sm">
                        <tbody>
                          <tr className="border-b">
                            <td className="py-1 text-muted-foreground">من الفواتير</td>
                            <td className="py-1 text-left font-medium">{fmt(glRecon.data.vatInput.fromInvoices)}</td>
                          </tr>
                          <tr className="border-b">
                            <td className="py-1 text-muted-foreground">من دفتر الأستاذ</td>
                            <td className="py-1 text-left font-medium">{fmt(glRecon.data.vatInput.fromGL)}</td>
                          </tr>
                          <tr>
                            <td className="py-1 font-bold">الفرق</td>
                            <td className={`py-1 text-left font-bold ${glRecon.data.vatInput.reconciled ? "text-green-600" : "text-red-600"}`}>
                              {fmt(glRecon.data.vatInput.difference)}
                              {glRecon.data.vatInput.reconciled && " ✓"}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── ZATCA Queue Tab ── */}
        <TabsContent value="queue">
          <div className="mt-4 space-y-4">
            {/* Queue Stats */}
            {queueSummary.data && (
              <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                {Object.entries({
                  not_submitted: queueSummary.data.notSubmitted,
                  pending: queueSummary.data.pending,
                  cleared: queueSummary.data.cleared,
                  reported: queueSummary.data.reported,
                  rejected: queueSummary.data.rejected,
                  error: queueSummary.data.error,
                }).map(([status, count]) => (
                  <button
                    key={status}
                    onClick={() => setQueueFilter(status as any)}
                    className={`p-3 rounded-lg border text-center cursor-pointer transition-all ${queueFilter === status ? "ring-2 ring-primary" : ""} ${statusColor[status]}`}
                  >
                    <p className="text-xl font-bold">{count}</p>
                    <p className="text-xs mt-1">{statusLabel[status]}</p>
                  </button>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <Button
                onClick={() => stampAll.mutate()}
                disabled={stampAll.isPending}
                size="sm"
              >
                <QrCode className="w-4 h-4 ml-1" />
                {stampAll.isPending ? "جاري الختم..." : "ختم جميع الفواتير (UUID + QR)"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => queueItems.refetch()}>
                <RefreshCw className="w-4 h-4 ml-1" />
                تحديث
              </Button>
            </div>

            {/* Queue Table */}
            <Card>
              <CardContent className="pt-4">
                {queueItems.isLoading ? (
                  <p className="text-center text-muted-foreground py-8">جاري التحميل...</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>رقم الفاتورة</TableHead>
                        <TableHead>التاريخ</TableHead>
                        <TableHead>الإجمالي</TableHead>
                        <TableHead>الضريبة</TableHead>
                        <TableHead>UUID</TableHead>
                        <TableHead>الحالة</TableHead>
                        <TableHead>أخطاء</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {queueItems.data?.data.map((item: any) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-mono text-xs">{item.invoiceNumber}</TableCell>
                          <TableCell>{String(item.invoiceDate).split("T")[0]}</TableCell>
                          <TableCell className="text-left">{fmt(item.totalAmount)}</TableCell>
                          <TableCell className="text-left">{fmt(item.vatAmount)}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {item.invoiceUUID ? item.invoiceUUID.slice(0, 8) + "..." : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge className={`text-xs ${statusColor[item.zatcaStatus]}`}>
                              {statusLabel[item.zatcaStatus]}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-red-600">
                            {item.zatcaErrors ?? "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ── Hash Chain Tab ── */}
        <TabsContent value="chain">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                التحقق من سلامة سلسلة الهاش
              </CardTitle>
            </CardHeader>
            <CardContent>
              {chainVerify.isLoading ? (
                <p className="text-center text-muted-foreground py-8">جاري التحقق...</p>
              ) : chainVerify.data ? (
                <div className="space-y-4">
                  <div className={`p-4 rounded-lg flex items-center gap-3 ${chainVerify.data.valid ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
                    {chainVerify.data.valid ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-600" />
                    )}
                    <div>
                      <p className={`font-bold ${chainVerify.data.valid ? "text-green-700" : "text-red-700"}`}>
                        {chainVerify.data.valid
                          ? `سلسلة الهاش سليمة — تم التحقق من ${chainVerify.data.totalChecked} فاتورة`
                          : `تحذير: ${chainVerify.data.brokenLinks.length} رابط مكسور في السلسلة`}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1">
                        إجمالي الفواتير المفحوصة: {chainVerify.data.totalChecked}
                      </p>
                    </div>
                  </div>

                  {chainVerify.data.brokenLinks.length > 0 && (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>رقم الفاتورة</TableHead>
                          <TableHead>الهاش المتوقع</TableHead>
                          <TableHead>الهاش الفعلي</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {chainVerify.data.brokenLinks.map((link, i) => (
                          <TableRow key={i} className="bg-red-50">
                            <TableCell>{link.invoiceNumber}</TableCell>
                            <TableCell className="font-mono text-xs">{link.expected.slice(0, 16)}...</TableCell>
                            <TableCell className="font-mono text-xs text-red-600">{link.actual.slice(0, 16)}...</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Settings Tab ── */}
        <TabsContent value="settings">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="w-4 h-4" />
                إعدادات ZATCA والضريبة
              </CardTitle>
            </CardHeader>
            <CardContent>
              {zatcaSettings.isLoading ? (
                <p className="text-center text-muted-foreground py-8">جاري التحميل...</p>
              ) : (
                <div className="space-y-3">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                    <strong>ملاحظة:</strong> ZATCA API معطَّل حالياً. لتفعيله، غيّر إعداد "تفعيل ZATCA API" إلى "true" عند الاستعداد للإنتاج.
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>الإعداد</TableHead>
                        <TableHead>القيمة الحالية</TableHead>
                        <TableHead>الفئة</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {zatcaSettings.data?.map((s: any) => (
                        <TableRow key={s.key}>
                          <TableCell className="font-medium">{s.label}</TableCell>
                          <TableCell className="font-mono text-sm">
                            {s.key === "enable_zatca_api" ? (
                              <Badge className={s.value === "true" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}>
                                {s.value === "true" ? "مفعَّل" : "معطَّل"}
                              </Badge>
                            ) : s.value}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">{s.category}</Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
