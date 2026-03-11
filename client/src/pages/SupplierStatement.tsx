import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ERPLayout from "@/components/ERPLayout";
import { useLocation } from "wouter";
import { Download, RefreshCw, FileText, TrendingUp, TrendingDown, Minus } from "lucide-react";

const fmt = (n: number) =>
  n.toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtDate = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("ar-SA");
};

export default function SupplierStatement() {
  const [, setLocation] = useLocation();
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().split("T")[0];
  });
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);
  const [mode, setMode] = useState<"detailed" | "summary">("detailed");

  const { data: suppliers } = trpc.suppliers.list.useQuery({ search: supplierSearch, page: 1, limit: 20 });
  const { data: statement, isLoading, refetch } = trpc.suppliers.getStatement.useQuery(
    { supplierId: supplierId!, fromDate, toDate },
    { enabled: !!supplierId }
  );

  const selectedSupplier = suppliers?.data?.find((s: any) => s.id === supplierId);

  const exportCSV = () => {
    if (!statement?.transactions) return;
    const headers = ["التاريخ", "النوع", "المرجع", "مدين", "دائن", "الرصيد"];
    const rows = statement.transactions.map((t: any) => [
      fmtDate(t.date), t.type, t.reference,
      t.debit > 0 ? t.debit : "",
      t.credit > 0 ? t.credit : "",
      t.balance,
    ]);
    const csv = [headers, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `supplier-statement-${supplierId}-${fromDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = useMemo(() => {
    if (!statement?.transactions) return null;
    const totalDebit = statement.transactions.reduce((s: number, t: any) => s + (t.debit || 0), 0);
    const totalCredit = statement.transactions.reduce((s: number, t: any) => s + (t.credit || 0), 0);
    const closingBalance = statement.transactions.length > 0
      ? statement.transactions[statement.transactions.length - 1].balance
      : 0;
    return { totalDebit, totalCredit, closingBalance };
  }, [statement]);

  return (
    <ERPLayout title="كشف حساب المورد">
      <div className="p-4 lg:p-6 space-y-5" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">كشف حساب المورد</h1>
            <p className="text-sm text-muted-foreground">حركات الحساب مع الرصيد الجاري — AP Statement</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={!supplierId}>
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
              <div className="space-y-1">
                <Label className="text-xs">المورد</Label>
                <div className="relative">
                  <Input
                    placeholder="ابحث عن مورد..."
                    value={supplierSearch}
                    onChange={e => { setSupplierSearch(e.target.value); setSupplierId(null); }}
                    className="h-9"
                  />
                  {supplierSearch && suppliers?.data && suppliers.data.length > 0 && !supplierId && (
                    <div className="absolute top-full mt-1 w-full bg-popover border rounded-md shadow-lg z-50 max-h-48 overflow-y-auto">
                      {suppliers.data.map((s: any) => (
                        <div
                          key={s.id}
                          className="px-3 py-2 hover:bg-accent cursor-pointer text-sm"
                          onClick={() => { setSupplierId(s.id); setSupplierSearch(s.nameAr); }}
                        >
                          <div className="font-medium">{s.nameAr}</div>
                          <div className="text-xs text-muted-foreground">{s.code}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="h-9" />
              </div>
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

        {/* Supplier Info + KPIs */}
        {selectedSupplier && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="col-span-2">
              <CardContent className="pt-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center text-orange-700 font-bold text-lg shrink-0">
                    {selectedSupplier.nameAr?.charAt(0)}
                  </div>
                  <div>
                    <p className="font-bold text-lg">{selectedSupplier.nameAr}</p>
                    <p className="text-sm text-muted-foreground">{selectedSupplier.code}</p>
                    {selectedSupplier.phone && <p className="text-xs text-muted-foreground">{selectedSupplier.phone}</p>}
                  </div>
                </div>
              </CardContent>
            </Card>
            {summary && (
              <>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="h-4 w-4 text-emerald-500" />
                      <p className="text-xs text-muted-foreground">إجمالي المدفوعات</p>
                    </div>
                    <p className="text-xl font-bold text-emerald-600 mt-1">{fmt(summary.totalDebit)}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-orange-500" />
                      <p className="text-xs text-muted-foreground">إجمالي الفواتير</p>
                    </div>
                    <p className="text-xl font-bold text-orange-600 mt-1">{fmt(summary.totalCredit)}</p>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )}

        {/* Closing Balance Banner */}
        {summary && (
          <div className={`flex items-center gap-3 p-4 rounded-lg border ${
            summary.closingBalance > 0 ? "bg-orange-50 border-orange-200" :
            summary.closingBalance < 0 ? "bg-emerald-50 border-emerald-200" :
            "bg-gray-50 border-gray-200"
          }`}>
            {summary.closingBalance > 0
              ? <TrendingUp className="h-5 w-5 text-orange-600 shrink-0" />
              : summary.closingBalance < 0
              ? <TrendingDown className="h-5 w-5 text-emerald-600 shrink-0" />
              : <Minus className="h-5 w-5 text-gray-600 shrink-0" />}
            <div>
              <p className="font-bold text-lg">
                الرصيد الختامي: {fmt(Math.abs(summary.closingBalance))} ريال
                {summary.closingBalance > 0 ? " (مستحق للمورد)" : summary.closingBalance < 0 ? " (دائن)" : " (متوازن)"}
              </p>
              <p className="text-sm text-muted-foreground">
                الفترة: {fmtDate(fromDate)} — {fmtDate(toDate)}
              </p>
            </div>
          </div>
        )}

        {/* Statement Table */}
        {!supplierId ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p>اختر مورداً لعرض كشف الحساب</p>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              جاري التحميل...
            </CardContent>
          </Card>
        ) : !statement?.transactions?.length ? (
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
                كشف الحساب التفصيلي — {statement.transactions.length} حركة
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
                      <th className="text-right p-2 font-medium text-emerald-600">مدين (دفع)</th>
                      <th className="text-right p-2 font-medium text-orange-600">دائن (فاتورة)</th>
                      <th className="text-right p-2 font-medium">الرصيد</th>
                      {mode === "detailed" && (
                        <th className="text-right p-2 font-medium">إجراء</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {statement.transactions.map((t: any, idx: number) => (
                      <tr key={idx} className="border-b hover:bg-muted/30">
                        <td className="p-2 whitespace-nowrap">{fmtDate(t.date)}</td>
                        <td className="p-2">
                          <span className="text-xs font-medium">
                            {t.docType === "invoice" ? "فاتورة مشتريات" :
                             t.docType === "payment" ? "سند صرف" :
                             t.type}
                          </span>
                        </td>
                        <td className="p-2 font-mono text-xs">{t.reference}</td>
                        <td className="p-2 text-emerald-600 font-medium">
                          {t.debit > 0 ? fmt(t.debit) : "—"}
                        </td>
                        <td className="p-2 text-orange-600 font-medium">
                          {t.credit > 0 ? fmt(t.credit) : "—"}
                        </td>
                        <td className={`p-2 font-bold ${t.balance > 0 ? "text-orange-600" : t.balance < 0 ? "text-emerald-600" : ""}`}>
                          {fmt(Math.abs(t.balance))}
                          {t.balance !== 0 && (
                            <span className="text-xs font-normal mr-1">
                              {t.balance > 0 ? "مستحق" : "دائن"}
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
                                onClick={() => setLocation(`/purchases/${t.id}`)}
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
                        <td colSpan={2} className="p-2">الإجمالي</td>
                        <td className="p-2" />
                        <td className="p-2 text-emerald-600">{fmt(summary.totalDebit)}</td>
                        <td className="p-2 text-orange-600">{fmt(summary.totalCredit)}</td>
                        <td className={`p-2 font-bold ${summary.closingBalance > 0 ? "text-orange-600" : "text-emerald-600"}`}>
                          {fmt(Math.abs(summary.closingBalance))}
                          {summary.closingBalance !== 0 && (
                            <span className="text-xs font-normal mr-1">
                              {summary.closingBalance > 0 ? "مستحق" : "دائن"}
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
