import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ERPLayout from "@/components/ERPLayout";
import { useLocation } from "wouter";
import { Download, RefreshCw, FileText, TrendingUp, TrendingDown, Minus } from "lucide-react";

const fmt = (n: number) =>
  n.toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtDate = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("ar-SA");
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  posted: { label: "مرحَّلة", color: "bg-blue-100 text-blue-800" },
  partial: { label: "مدفوعة جزئياً", color: "bg-yellow-100 text-yellow-800" },
  paid: { label: "مدفوعة", color: "bg-emerald-100 text-emerald-800" },
  draft: { label: "مسودة", color: "bg-gray-100 text-gray-800" },
  reversed: { label: "معكوسة", color: "bg-red-100 text-red-800" },
};

export default function CustomerStatement() {
  const [, setLocation] = useLocation();
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().split("T")[0];
  });
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);
  const [mode, setMode] = useState<"detailed" | "summary">("detailed");

  const { data: customers } = trpc.customers.list.useQuery({ search: customerSearch, page: 1, limit: 20 });
  const { data: statement, isLoading, refetch } = trpc.customers.getStatement.useQuery(
    { customerId: customerId!, fromDate: fromDate ? new Date(fromDate) : undefined, toDate: toDate ? new Date(toDate) : undefined },
    { enabled: !!customerId }
  );

  const selectedCustomer = customers?.data?.find((c: any) => c.id === customerId);

  const exportCSV = () => {
    if (!statement?.rows) return;
    const headers = ["التاريخ", "النوع", "المرجع", "مدين", "دائن", "الرصيد"];
    const csvRows = statement.rows.map((t: any) => [
      fmtDate(t.date), t.type, t.reference,
      t.debit > 0 ? t.debit : "",
      t.credit > 0 ? t.credit : "",
      t.runningBalance,
    ]);
    const csv = [headers, ...csvRows].map(r => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `customer-statement-${customerId}-${fromDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = useMemo(() => {
    if (!statement?.rows) return null;
    return {
      totalDebit: statement.totalDebit,
      totalCredit: statement.totalCredit,
      closingBalance: statement.closingBalance,
    };
  }, [statement]);

  return (
    <ERPLayout title="كشف حساب العميل">
      <div className="p-4 lg:p-6 space-y-5" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">كشف حساب العميل</h1>
            <p className="text-sm text-muted-foreground">حركات الحساب مع الرصيد الجاري — AR Statement</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={!customerId}>
              <RefreshCw className="h-4 w-4 ml-1" />تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={exportCSV} disabled={!statement}>
              <Download className="h-4 w-4 ml-1" />تصدير CSV
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Customer Search */}
              <div className="space-y-1">
                <Label className="text-xs">العميل</Label>
                <div className="relative">
                  <Input
                    placeholder="ابحث عن عميل..."
                    value={customerSearch}
                    onChange={e => { setCustomerSearch(e.target.value); setCustomerId(null); }}
                    className="h-9"
                  />
                  {customerSearch && customers?.data && customers.data.length > 0 && !customerId && (
                    <div className="absolute top-full mt-1 w-full bg-popover border rounded-md shadow-lg z-50 max-h-48 overflow-y-auto">
                      {customers.data.map((c: any) => (
                        <div
                          key={c.id}
                          className="px-3 py-2 hover:bg-accent cursor-pointer text-sm"
                          onClick={() => { setCustomerId(c.id); setCustomerSearch(c.nameAr); }}
                        >
                          <div className="font-medium">{c.nameAr}</div>
                          <div className="text-xs text-muted-foreground">{c.code}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {/* From Date */}
              <div className="space-y-1">
                <Label className="text-xs">من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="h-9" />
              </div>
              {/* To Date */}
              <div className="space-y-1">
                <Label className="text-xs">إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="h-9" />
              </div>
              {/* Mode */}
              <div className="space-y-1">
                <Label className="text-xs">نمط العرض</Label>
                <Select value={mode} onValueChange={(v: any) => setMode(v)}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="detailed">تفصيلي</SelectItem>
                    <SelectItem value="summary">ملخص</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Customer Info + KPIs */}
        {selectedCustomer && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="col-span-2">
              <CardContent className="pt-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                    {selectedCustomer.nameAr?.charAt(0)}
                  </div>
                  <div>
                    <p className="font-bold text-lg">{selectedCustomer.nameAr}</p>
                    <p className="text-sm text-muted-foreground">{selectedCustomer.code}</p>
                    {selectedCustomer.phone && <p className="text-xs text-muted-foreground">{selectedCustomer.phone}</p>}
                  </div>
                </div>
              </CardContent>
            </Card>
            {summary && (
              <>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-red-500" />
                      <p className="text-xs text-muted-foreground">إجمالي المديونية</p>
                    </div>
                    <p className="text-xl font-bold text-red-600 mt-1">{fmt(summary.totalDebit)}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="h-4 w-4 text-emerald-500" />
                      <p className="text-xs text-muted-foreground">إجمالي المدفوعات</p>
                    </div>
                    <p className="text-xl font-bold text-emerald-600 mt-1">{fmt(summary.totalCredit)}</p>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )}

        {/* Closing Balance Banner */}
        {summary && (
          <div className={`flex items-center gap-3 p-4 rounded-lg border ${
            summary.closingBalance > 0 ? "bg-red-50 border-red-200" :
            summary.closingBalance < 0 ? "bg-emerald-50 border-emerald-200" :
            "bg-gray-50 border-gray-200"
          }`}>
            {summary.closingBalance > 0
              ? <TrendingUp className="h-5 w-5 text-red-600 shrink-0" />
              : summary.closingBalance < 0
              ? <TrendingDown className="h-5 w-5 text-emerald-600 shrink-0" />
              : <Minus className="h-5 w-5 text-gray-600 shrink-0" />}
            <div>
              <p className="font-bold text-lg">
                الرصيد الختامي: {fmt(Math.abs(summary.closingBalance))} ريال
                {summary.closingBalance > 0 ? " (مدين)" : summary.closingBalance < 0 ? " (دائن)" : " (متوازن)"}
              </p>
              <p className="text-sm text-muted-foreground">
                الفترة: {fmtDate(fromDate)} — {fmtDate(toDate)}
              </p>
            </div>
          </div>
        )}

        {/* Statement Table */}
        {!customerId ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p>اختر عميلاً لعرض كشف الحساب</p>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              جاري التحميل...
            </CardContent>
          </Card>
        ) : !statement?.rows?.length ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p>لا توجد حركات في الفترة المحددة</p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="h-5 w-5" />
                كشف الحساب التفصيلي — {statement.rows.length} حركة
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-right p-2 font-medium">التاريخ</th>
                      <th className="text-right p-2 font-medium">النوع</th>
                      <th className="text-right p-2 font-medium">المرجع</th>
                      {mode === "detailed" && (
                        <th className="text-right p-2 font-medium">الحالة</th>
                      )}
                      <th className="text-right p-2 font-medium text-red-600">مدين</th>
                      <th className="text-right p-2 font-medium text-emerald-600">دائن</th>
                      <th className="text-right p-2 font-medium">الرصيد</th>
                      {mode === "detailed" && (
                        <th className="text-right p-2 font-medium">إجراء</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {statement.rows.map((t: any, idx: number) => (
                      <tr key={idx} className="border-b hover:bg-muted/30">
                        <td className="p-2 whitespace-nowrap">{fmtDate(t.date)}</td>
                        <td className="p-2">
                          <span className="text-xs font-medium">
                            {t.docType === "invoice" ? "فاتورة مبيعات" :
                             t.docType === "receipt" ? "سند قبض" :
                             t.docType === "credit_note" ? "إشعار دائن" :
                             t.type}
                          </span>
                        </td>
                        <td className="p-2 font-mono text-xs">{t.reference}</td>
                        {mode === "detailed" && (
                          <td className="p-2">
                            {t.status && STATUS_LABELS[t.status] ? (
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_LABELS[t.status].color}`}>
                                {STATUS_LABELS[t.status].label}
                              </span>
                            ) : null}
                          </td>
                        )}
                        <td className="p-2 text-red-600 font-medium">
                          {t.debit > 0 ? fmt(t.debit) : "—"}
                        </td>
                        <td className="p-2 text-emerald-600 font-medium">
                          {t.credit > 0 ? fmt(t.credit) : "—"}
                        </td>
                        <td className={`p-2 font-bold ${t.runningBalance > 0 ? "text-red-600" : t.runningBalance < 0 ? "text-emerald-600" : ""}`}>
                          {fmt(Math.abs(t.runningBalance))}
                          {t.runningBalance !== 0 && (
                            <span className="text-xs font-normal mr-1">
                              {t.runningBalance > 0 ? "م" : "د"}
                            </span>
                          )}
                        </td>
                        {mode === "detailed" && (
                          <td className="p-2">
                            {t.docType === "invoice" && t.id && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => setLocation(`/sales/invoices/${t.id}`)}
                              >
                                عرض
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  {summary && (
                    <tfoot>
                      <tr className="border-t-2 font-bold bg-muted/30">
                        <td colSpan={mode === "detailed" ? 3 : 2} className="p-2">الإجمالي</td>
                        {mode === "detailed" && <td className="p-2" />}
                        <td className="p-2 text-red-600">{fmt(summary.totalDebit)}</td>
                        <td className="p-2 text-emerald-600">{fmt(summary.totalCredit)}</td>
                        <td className={`p-2 font-bold ${summary.closingBalance > 0 ? "text-red-600" : "text-emerald-600"}`}>
                          {fmt(Math.abs(summary.closingBalance))}
                          {summary.closingBalance !== 0 && (
                            <span className="text-xs font-normal mr-1">
                              {summary.closingBalance > 0 ? "م" : "د"}
                            </span>
                          )}
                        </td>
                        {mode === "detailed" && <td className="p-2" />}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </ERPLayout>
  );
}
