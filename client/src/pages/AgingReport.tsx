import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  AlertCircle, CheckCircle2, Settings, BarChart3, List,
  Plus, Trash2, GripVertical, RefreshCw, Download, Shield
} from "lucide-react";

const fmt = (n: number) =>
  n.toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const BUCKET_COLORS = [
  "bg-emerald-100 text-emerald-800",
  "bg-yellow-100 text-yellow-800",
  "bg-orange-100 text-orange-800",
  "bg-red-100 text-red-800",
  "bg-purple-100 text-purple-800",
  "bg-blue-100 text-blue-800",
];

// ── Bucket Settings Panel ─────────────────────────────────────────────────────
function BucketSettingsPanel() {
  const { data: savedBuckets, refetch } = trpc.aging.getBuckets.useQuery();
  const saveMutation = trpc.aging.saveBuckets.useMutation();
  const validateMutation = trpc.aging.validateBuckets.useMutation();

  const [buckets, setBuckets] = useState<{
    sortOrder: number; label: string; fromDays: number; toDays: number | null; isOpenEnded: boolean;
  }[]>(() => savedBuckets?.map(b => ({
    sortOrder: b.sortOrder, label: b.label, fromDays: b.fromDays,
    toDays: b.toDays, isOpenEnded: b.isOpenEnded,
  })) ?? [
    { sortOrder: 1, label: "جارية (0-30 يوم)", fromDays: 0, toDays: 30, isOpenEnded: false },
    { sortOrder: 2, label: "31-60 يوم", fromDays: 31, toDays: 60, isOpenEnded: false },
    { sortOrder: 3, label: "61-90 يوم", fromDays: 61, toDays: 90, isOpenEnded: false },
    { sortOrder: 4, label: "+90 يوم", fromDays: 91, toDays: null, isOpenEnded: true },
  ]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const addBucket = () => {
    const last = buckets[buckets.length - 1];
    const newFrom = last ? (last.toDays !== null ? last.toDays + 1 : last.fromDays + 30) : 0;
    const updated = buckets.map((b, i) =>
      i === buckets.length - 1 && b.isOpenEnded
        ? { ...b, isOpenEnded: false, toDays: newFrom - 1 }
        : b
    );
    setBuckets([...updated, {
      sortOrder: buckets.length + 1, label: `${newFrom}+ يوم`,
      fromDays: newFrom, toDays: null, isOpenEnded: true,
    }]);
  };

  const removeBucket = (idx: number) => {
    const updated = buckets.filter((_, i) => i !== idx).map((b, i) => ({ ...b, sortOrder: i + 1 }));
    if (updated.length > 0) { updated[updated.length - 1].isOpenEnded = true; updated[updated.length - 1].toDays = null; }
    setBuckets(updated);
  };

  const updateBucket = (idx: number, field: string, value: any) =>
    setBuckets(prev => prev.map((b, i) => i === idx ? { ...b, [field]: value } : b));

  const handleValidate = async () => {
    try {
      const result = await validateMutation.mutateAsync({ buckets });
      setValidationErrors(result.errors);
      if (result.valid) toast.success("تعريف Buckets صحيح ومتسق");
    } catch (e: any) { toast.error(e.message); }
  };

  const handleSave = async () => {
    try {
      await saveMutation.mutateAsync({ buckets });
      await refetch();
      toast.success("تم حفظ إعدادات Buckets بنجاح");
      setValidationErrors([]);
    } catch (e: any) { toast.error(`خطأ في الحفظ: ${e.message}`); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">عرِّف فترات الأعمار حسب احتياج شركتك. آخر bucket يجب أن يكون مفتوح النهاية.</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleValidate} disabled={validateMutation.isPending}>
            <CheckCircle2 className="h-4 w-4 ml-1" />تحقق
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>حفظ الإعدادات</Button>
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
          {validationErrors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />{e}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {buckets.map((b, idx) => (
          <div key={idx} className="flex items-center gap-3 p-3 border rounded-lg bg-card">
            <GripVertical className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className={`w-3 h-3 rounded-full shrink-0 ${BUCKET_COLORS[idx % BUCKET_COLORS.length].split(" ")[0]}`} />
            <div className="flex-1 grid grid-cols-4 gap-2">
              <div>
                <Label className="text-xs">التسمية</Label>
                <Input value={b.label} onChange={e => updateBucket(idx, "label", e.target.value)} className="h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">من (يوم)</Label>
                <Input type="number" value={b.fromDays} onChange={e => updateBucket(idx, "fromDays", Number(e.target.value))} className="h-8 text-sm" min={0} />
              </div>
              <div>
                <Label className="text-xs">إلى (يوم)</Label>
                <Input type="number" value={b.toDays ?? ""} onChange={e => updateBucket(idx, "toDays", e.target.value ? Number(e.target.value) : null)} className="h-8 text-sm" disabled={b.isOpenEnded} placeholder={b.isOpenEnded ? "مفتوح" : ""} />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex items-center gap-1">
                  <Switch checked={b.isOpenEnded} onCheckedChange={v => updateBucket(idx, "isOpenEnded", v)} id={`open-${idx}`} />
                  <Label htmlFor={`open-${idx}`} className="text-xs cursor-pointer">مفتوح</Label>
                </div>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 shrink-0" onClick={() => removeBucket(idx)} disabled={buckets.length <= 1}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      <Button variant="outline" size="sm" onClick={addBucket} className="w-full">
        <Plus className="h-4 w-4 ml-1" />إضافة Bucket جديد
      </Button>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function AgingReport() {
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().split("T")[0]);
  const [basedOn, setBasedOn] = useState<"dueDate" | "invoiceDate">("dueDate");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [exceedingCreditLimit, setExceedingCreditLimit] = useState(false);

  const { data: summary, isLoading: summaryLoading, refetch: refetchSummary } = trpc.aging.getSummary.useQuery({
    asOfDate, basedOn, onlyOverdue, exceedingCreditLimit,
  });

  const { data: detail, isLoading: detailLoading, refetch: refetchDetail } = trpc.aging.getDetail.useQuery({
    asOfDate, basedOn, onlyOverdue,
  });

  const { data: integrity, refetch: refetchIntegrity } = trpc.aging.checkIntegrity.useQuery();

  // AP Aging state
  const [apBasedOn, setApBasedOn] = useState<"dueDate" | "invoiceDate">("dueDate");
  const [apOnlyOverdue, setApOnlyOverdue] = useState(false);
  const { data: apAging, isLoading: apLoading, refetch: refetchAP } = trpc.payments.getAPAging.useQuery({
    basedOn: apBasedOn,
    onlyOverdue: apOnlyOverdue,
  });

  const buckets = summary?.buckets ?? [];

  const exportCSV = () => {
    if (!summary?.rows) return;
    const headers = ["كود", "العميل", "إجمالي المستحق", ...buckets.map(b => b.label), "رصيد دائن", "حد الائتمان", "% استخدام"];
    const rows = summary.rows.map((r: any) => [
      r.code, r.nameAr, r.totalOutstanding,
      ...buckets.map((_, i) => r[`bucket_${i}`] ?? 0),
      r.creditBalance, r.creditLimit,
      r.creditUsagePct !== null ? r.creditUsagePct + "%" : "",
    ]);
    const csv = [headers, ...rows].map(row => row.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `aging-${asOfDate}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">تقرير أعمار الديون الديناميكي</h1>
          <p className="text-sm text-muted-foreground">حساب حي بناءً على الأرصدة المتبقية بعد التخصيص FIFO — Buckets قابلة للتخصيص</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { refetchSummary(); refetchDetail(); refetchIntegrity(); }}>
            <RefreshCw className="h-4 w-4 ml-1" />تحديث
          </Button>
          <Button variant="outline" size="sm" onClick={exportCSV}>
            <Download className="h-4 w-4 ml-1" />تصدير CSV
          </Button>
        </div>
      </div>

      {/* Integrity Banner */}
      {integrity && (
        <div className={`flex items-center gap-3 p-3 rounded-lg border ${
          integrity.isBalanced
            ? "bg-emerald-50 border-emerald-200"
            : "bg-red-50 border-red-200"
        }`}>
          {integrity.isBalanced
            ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            : <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />}
          <div className="flex-1">
            <p className="text-sm font-medium">{integrity.message}</p>
            <p className="text-xs text-muted-foreground">
              إجمالي الأعمار: {fmt(integrity.agingTotal)} | رصيد حساب الذمم: {fmt(integrity.arBalance)} | الفارق: {fmt(integrity.diff)}
            </p>
          </div>
          <Shield className="h-5 w-5 text-muted-foreground" />
        </div>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <Label className="text-xs">تاريخ التقرير</Label>
              <Input type="date" value={asOfDate} onChange={e => setAsOfDate(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">أساس الحساب</Label>
              <Select value={basedOn} onValueChange={(v: any) => setBasedOn(v)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dueDate">تاريخ الاستحقاق</SelectItem>
                  <SelectItem value="invoiceDate">تاريخ الفاتورة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-4 pb-1">
              <div className="flex items-center gap-2">
                <Switch checked={onlyOverdue} onCheckedChange={setOnlyOverdue} id="only-overdue" />
                <Label htmlFor="only-overdue" className="text-xs cursor-pointer">المتأخرة فقط</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={exceedingCreditLimit} onCheckedChange={setExceedingCreditLimit} id="exceed-credit" />
                <Label htmlFor="exceed-credit" className="text-xs cursor-pointer">تجاوز الحد</Label>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">إجمالي المستحق</p>
              <p className="text-xl font-bold text-red-600">{fmt(summary.totals.totalOutstanding ?? 0)}</p>
              <p className="text-xs text-muted-foreground">{summary.rows.length} عميل</p>
            </CardContent>
          </Card>
          {buckets.map((b, idx) => (
            <Card key={idx}>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">{b.label}</p>
                <p className="text-xl font-bold">{fmt(summary.totals[`bucket_${idx}`] ?? 0)}</p>
                <p className="text-xs text-muted-foreground">
                  {(summary.totals.totalOutstanding ?? 0) > 0
                    ? Math.round(((summary.totals[`bucket_${idx}`] ?? 0) / (summary.totals.totalOutstanding ?? 1)) * 100) + "%"
                    : "0%"}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary"><BarChart3 className="h-4 w-4 ml-1" />ملخص (AR)</TabsTrigger>
          <TabsTrigger value="detail"><List className="h-4 w-4 ml-1" />تفصيلي (AR)</TabsTrigger>
          <TabsTrigger value="ap"><BarChart3 className="h-4 w-4 ml-1" />أعمار الموردين (AP)</TabsTrigger>
          <TabsTrigger value="settings"><Settings className="h-4 w-4 ml-1" />إعداد Buckets</TabsTrigger>
        </TabsList>

        {/* Summary Tab */}
        <TabsContent value="summary">
          <Card>
            <CardHeader><CardTitle className="text-base">ملخص أعمار الديون — حسب العميل</CardTitle></CardHeader>
            <CardContent>
              {summaryLoading ? (
                <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
              ) : !summary?.rows.length ? (
                <div className="text-center py-8 text-muted-foreground">لا توجد بيانات مستحقة</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-right p-2 font-medium">العميل</th>
                        <th className="text-right p-2 font-medium">إجمالي المستحق</th>
                        {buckets.map((b, idx) => (
                          <th key={idx} className="text-right p-2 font-medium whitespace-nowrap">{b.label}</th>
                        ))}
                        <th className="text-right p-2 font-medium">رصيد دائن</th>
                        <th className="text-right p-2 font-medium">حد الائتمان</th>
                        <th className="text-right p-2 font-medium">% استخدام</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.rows.map((row: any) => (
                        <tr key={row.customerId} className="border-b hover:bg-muted/30">
                          <td className="p-2">
                            <div className="font-medium">{row.nameAr}</div>
                            <div className="text-xs text-muted-foreground">{row.code}</div>
                          </td>
                          <td className="p-2 font-bold text-red-600">{fmt(row.totalOutstanding)}</td>
                          {buckets.map((_, idx) => {
                            const val = row[`bucket_${idx}`] ?? 0;
                            return (
                              <td key={idx} className="p-2">
                                {val > 0 ? (
                                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${BUCKET_COLORS[idx % BUCKET_COLORS.length]}`}>
                                    {fmt(val)}
                                  </span>
                                ) : <span className="text-muted-foreground">—</span>}
                              </td>
                            );
                          })}
                          <td className="p-2 text-emerald-600">{row.creditBalance > 0 ? fmt(row.creditBalance) : "—"}</td>
                          <td className="p-2">{row.creditLimit > 0 ? fmt(row.creditLimit) : "—"}</td>
                          <td className="p-2">
                            {row.creditUsagePct !== null ? (
                              <span className={`font-medium ${row.creditUsagePct > 100 ? "text-red-600" : row.creditUsagePct > 80 ? "text-orange-600" : "text-emerald-600"}`}>
                                {row.creditUsagePct}%
                              </span>
                            ) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 bg-muted/50 font-bold">
                        <td className="p-2">الإجمالي</td>
                        <td className="p-2 text-red-600">{fmt(summary.totals.totalOutstanding ?? 0)}</td>
                        {buckets.map((_, idx) => (
                          <td key={idx} className="p-2">{fmt(summary.totals[`bucket_${idx}`] ?? 0)}</td>
                        ))}
                        <td className="p-2 text-emerald-600">{fmt(summary.totals.creditBalance ?? 0)}</td>
                        <td className="p-2" colSpan={2}></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Detail Tab */}
        <TabsContent value="detail">
          <Card>
            <CardHeader><CardTitle className="text-base">تفاصيل الفواتير المستحقة</CardTitle></CardHeader>
            <CardContent>
              {detailLoading ? (
                <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
              ) : !detail?.invoices.length ? (
                <div className="text-center py-8 text-muted-foreground">لا توجد فواتير مستحقة</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-right p-2 font-medium">العميل</th>
                        <th className="text-right p-2 font-medium">رقم الفاتورة</th>
                        <th className="text-right p-2 font-medium">تاريخ الفاتورة</th>
                        <th className="text-right p-2 font-medium">تاريخ الاستحقاق</th>
                        <th className="text-right p-2 font-medium">المبلغ الأصلي</th>
                        <th className="text-right p-2 font-medium">المتبقي</th>
                        <th className="text-right p-2 font-medium">أيام التأخر</th>
                        <th className="text-right p-2 font-medium">الفئة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.invoices.map((inv: any) => {
                        const bucketIdx = (detail.buckets ?? []).findIndex((b: any) => b.label === inv.bucketLabel);
                        const colorClass = bucketIdx >= 0 ? BUCKET_COLORS[bucketIdx % BUCKET_COLORS.length] : "bg-gray-100 text-gray-800";
                        return (
                          <tr key={inv.invoiceId} className="border-b hover:bg-muted/30">
                            <td className="p-2">
                              <div className="font-medium">{inv.customerName}</div>
                              <div className="text-xs text-muted-foreground">{inv.customerCode}</div>
                            </td>
                            <td className="p-2 font-mono text-xs">{inv.invoiceNumber}</td>
                            <td className="p-2 text-xs">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString("ar-SA") : "—"}</td>
                            <td className="p-2 text-xs">{inv.dueDate ? new Date(inv.dueDate).toLocaleDateString("ar-SA") : "—"}</td>
                            <td className="p-2">{fmt(inv.totalAmount)}</td>
                            <td className="p-2 font-bold text-red-600">{fmt(inv.remainingAmount)}</td>
                            <td className="p-2">
                              <span className={`font-bold ${inv.daysOverdue > 90 ? "text-red-600" : inv.daysOverdue > 60 ? "text-orange-600" : inv.daysOverdue > 30 ? "text-yellow-600" : "text-emerald-600"}`}>
                                {inv.daysOverdue > 0 ? `${inv.daysOverdue} يوم` : "جارية"}
                              </span>
                            </td>
                            <td className="p-2">
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${colorClass}`}>{inv.bucketLabel}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* AP Aging Tab */}
        <TabsContent value="ap">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <BarChart3 className="h-5 w-5" />أعمار الديون — الموردين (AP)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-4 flex-wrap items-end">
                <div className="space-y-1">
                  <Label className="text-xs">أساس الحساب</Label>
                  <Select value={apBasedOn} onValueChange={(v: any) => setApBasedOn(v)}>
                    <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dueDate">تاريخ الاستحقاق</SelectItem>
                      <SelectItem value="invoiceDate">تاريخ الفاتورة</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pb-1">
                  <Switch checked={apOnlyOverdue} onCheckedChange={setApOnlyOverdue} id="ap-overdue" />
                  <Label htmlFor="ap-overdue" className="text-xs cursor-pointer">المتأخرة فقط</Label>
                </div>
                <Button variant="outline" size="sm" onClick={() => refetchAP()}>
                  <RefreshCw className="h-4 w-4 ml-1" />تحديث
                </Button>
              </div>
              {apAging && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Card>
                    <CardContent className="pt-4">
                      <p className="text-xs text-muted-foreground">إجمالي المستحق للموردين</p>
                      <p className="text-xl font-bold text-orange-600">{fmt(apAging.totals?.totalOutstanding ?? 0)}</p>
                      <p className="text-xs text-muted-foreground">{apAging.rows?.length ?? 0} مورد</p>
                    </CardContent>
                  </Card>
                  {Object.entries(apAging.totals?.buckets ?? {}).map(([label, val], idx) => (
                    <Card key={idx}>
                      <CardContent className="pt-4">
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="text-xl font-bold">{fmt(Number(val))}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
              {apLoading ? (
                <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
              ) : !apAging?.rows?.length ? (
                <div className="text-center py-8 text-muted-foreground">لا توجد ديون مستحقة للموردين</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-right p-2 font-medium">المورد</th>
                        <th className="text-right p-2 font-medium">إجمالي المستحق</th>
                        {Object.keys(apAging.rows[0]?.buckets ?? {}).map((label, i) => (
                          <th key={i} className="text-right p-2 font-medium whitespace-nowrap">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {apAging.rows.map((row: any) => (
                        <tr key={row.supplierId} className="border-b hover:bg-muted/30">
                          <td className="p-2 font-medium">{row.supplierName}</td>
                          <td className="p-2 font-bold text-orange-600">{fmt(row.totalOutstanding)}</td>
                          {Object.entries(row.buckets ?? {}).map(([label, val], i) => (
                            <td key={i} className="p-2">
                              {Number(val) > 0 ? (
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${BUCKET_COLORS[i % BUCKET_COLORS.length]}`}>
                                  {fmt(Number(val))}
                                </span>
                              ) : <span className="text-muted-foreground">—</span>}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 font-bold bg-muted/30">
                        <td className="p-2">الإجمالي</td>
                        <td className="p-2 text-orange-600">{fmt(apAging.totals?.totalOutstanding ?? 0)}</td>
                        {Object.entries(apAging.totals?.buckets ?? {}).map(([label, val], i) => (
                          <td key={i} className="p-2">{fmt(Number(val))}</td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        {/* Settings Tab */}
        <TabsContent value="settings">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="h-5 w-5" />إعداد فترات الأعمار (Buckets)
              </CardTitle>
            </CardHeader>
            <CardContent><BucketSettingsPanel /></CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
