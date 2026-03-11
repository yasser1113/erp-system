import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exportToExcel, printReport, buildTableHtml } from "@/lib/exportUtils";
import { Download, Printer, RefreshCw, FileText, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}
function formatDate(d: any) {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("ar-SA");
}

const REF_TYPE_LABELS: Record<string, string> = {
  SALES_INVOICE: "فاتورة مبيعات",
  PURCHASE_INVOICE: "فاتورة مشتريات",
  RECEIPT_VOUCHER: "سند قبض",
  PAYMENT_VOUCHER: "سند صرف",
  INVENTORY_ADJUSTMENT: "تسوية مخزون",
  WAREHOUSE_TRANSFER: "تحويل مخزون",
  STOCK_COUNT: "جرد مخزون",
  LANDING_COST: "تكاليف إضافية",
  MANUAL: "قيد يدوي",
};

const REF_TYPES = Object.entries(REF_TYPE_LABELS).map(([value, label]) => ({ value, label }));

export default function JournalReport() {
  const today = new Date();
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const [fromDate, setFromDate] = useState(firstOfMonth.toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(today.toISOString().split("T")[0]);
  const [referenceType, setReferenceType] = useState<string>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const limit = 50;
  const [drillEntryId, setDrillEntryId] = useState<number | null>(null);

  const { data, isLoading, refetch } = trpc.accounting.getJournalReport.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    referenceType: referenceType || undefined,
    search: search || undefined,
    page,
    limit,
  });

  const { data: entryDetail } = trpc.accounting.getJournalEntryDetail.useQuery(
    { entryId: drillEntryId! },
    { enabled: drillEntryId !== null }
  );

  const entries = (data?.entries || []) as any[];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / limit);

  const handleExport = () => {
    exportToExcel(entries.map((r: any) => ({
      entryNumber: r.entryNumber,
      date: formatDate(r.entryDate),
      description: r.description,
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      totalDebit: r.totalDebit,
      totalCredit: r.totalCredit,
      lineCount: r.lineCount,
    })) as Record<string, unknown>[], [
      { header: "رقم القيد", key: "entryNumber", width: 15 },
      { header: "التاريخ", key: "date", width: 12 },
      { header: "البيان", key: "description", width: 35 },
      { header: "نوع المستند", key: "refType", width: 18 },
      { header: "إجمالي مدين", key: "totalDebit", width: 15 },
      { header: "إجمالي دائن", key: "totalCredit", width: 15 },
      { header: "عدد الأسطر", key: "lineCount", width: 12 },
    ], `تقرير-اليومية-${fromDate}-${toDate}`);
  };

  const handlePrint = () => {
    const printData = entries.map((r: any) => ({
      entryNumber: r.entryNumber,
      date: formatDate(r.entryDate),
      description: r.description || "-",
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      totalDebit: formatCurrency(r.totalDebit),
      totalCredit: formatCurrency(r.totalCredit),
    }));
    const html = buildTableHtml(
      printData as Record<string, unknown>[],
      [
        { header: "رقم القيد", key: "entryNumber" },
        { header: "التاريخ", key: "date" },
        { header: "البيان", key: "description" },
        { header: "نوع المستند", key: "refType" },
        { header: "إجمالي مدين", key: "totalDebit" },
        { header: "إجمالي دائن", key: "totalCredit" },
      ]
    );
    printReport(`تقرير اليومية — ${fromDate} إلى ${toDate}`, html);
  };

  return (
    <ERPLayout>
      <div className="p-6 space-y-4" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <FileText className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">تقرير اليومية</h1>
              <p className="text-sm text-muted-foreground">جميع القيود المحاسبية المرحَّلة مع فلترة متقدمة حسب النوع والتاريخ</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4 ml-1" /> تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={entries.length === 0}>
              <Download className="h-4 w-4 ml-1" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={entries.length === 0}>
              <Printer className="h-4 w-4 ml-1" /> طباعة
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
              <div className="space-y-1">
                <Label>من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setPage(1); }} />
              </div>
              <div className="space-y-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => { setToDate(e.target.value); setPage(1); }} />
              </div>
              <div className="space-y-1">
                <Label>نوع المستند</Label>
                <Select value={referenceType || "all"} onValueChange={v => { setReferenceType(v === "all" ? "" : v); setPage(1); }}>
                  <SelectTrigger>
                    <SelectValue placeholder="جميع الأنواع" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">جميع الأنواع</SelectItem>
                    {REF_TYPES.map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>بحث</Label>
                <div className="relative">
                  <Search className="absolute right-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="رقم القيد أو البيان..."
                    value={search}
                    onChange={e => { setSearch(e.target.value); setPage(1); }}
                    className="pr-8"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Stats */}
        {!isLoading && (
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span>إجمالي القيود: <strong className="text-foreground">{total}</strong></span>
            <span>إجمالي المدين: <strong className="text-blue-600 font-mono">{formatCurrency(entries.reduce((s: number, r: any) => s + r.totalDebit, 0))}</strong></span>
            <span>إجمالي الدائن: <strong className="text-orange-600 font-mono">{formatCurrency(entries.reduce((s: number, r: any) => s + r.totalCredit, 0))}</strong></span>
          </div>
        )}

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-right font-bold w-28">رقم القيد</TableHead>
                    <TableHead className="text-right font-bold w-24">التاريخ</TableHead>
                    <TableHead className="text-right font-bold">البيان</TableHead>
                    <TableHead className="text-right font-bold w-28">نوع المستند</TableHead>
                    <TableHead className="text-center font-bold w-28">إجمالي مدين</TableHead>
                    <TableHead className="text-center font-bold w-28">إجمالي دائن</TableHead>
                    <TableHead className="text-center font-bold w-16">الأسطر</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">جارٍ التحميل...</TableCell></TableRow>
                  ) : entries.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">لا توجد قيود في هذه الفترة</TableCell></TableRow>
                  ) : (
                    entries.map((r: any) => (
                      <TableRow key={r.id} className="hover:bg-muted/20">
                        <TableCell>
                          <button
                            className="text-primary hover:underline font-mono text-sm"
                            onClick={() => setDrillEntryId(r.id)}
                          >
                            {r.entryNumber}
                          </button>
                        </TableCell>
                        <TableCell className="text-sm">{formatDate(r.entryDate)}</TableCell>
                        <TableCell className="text-sm max-w-xs truncate">{r.description || "-"}</TableCell>
                        <TableCell>
                          {r.referenceType ? (
                            <Badge variant="outline" className="text-xs">
                              {REF_TYPE_LABELS[r.referenceType] || r.referenceType}
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-xs">يدوي</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono text-sm text-blue-600">{formatCurrency(r.totalDebit)}</TableCell>
                        <TableCell className="text-center font-mono text-sm text-orange-600">{formatCurrency(r.totalCredit)}</TableCell>
                        <TableCell className="text-center text-sm text-muted-foreground">{r.lineCount}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between p-3 border-t">
                <span className="text-sm text-muted-foreground">
                  صفحة {page} من {totalPages} ({total} قيد)
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Drill-down Dialog */}
        <Dialog open={drillEntryId !== null} onOpenChange={() => setDrillEntryId(null)}>
          <DialogContent className="max-w-2xl" dir="rtl">
            <DialogHeader>
              <DialogTitle>تفاصيل القيد المحاسبي</DialogTitle>
            </DialogHeader>
            {entryDetail && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><span className="text-muted-foreground">رقم القيد: </span><span className="font-mono font-bold">{(entryDetail as any).entry?.entryNumber}</span></div>
                  <div><span className="text-muted-foreground">التاريخ: </span><span>{formatDate((entryDetail as any).entry?.entryDate)}</span></div>
                  <div className="col-span-2"><span className="text-muted-foreground">البيان: </span><span>{(entryDetail as any).entry?.description}</span></div>
                  {(entryDetail as any).entry?.referenceType && (
                    <div className="col-span-2 flex items-center gap-2">
                      <span className="text-muted-foreground">المستند المصدر: </span>
                      <Badge variant="outline">{REF_TYPE_LABELS[(entryDetail as any).entry?.referenceType] || (entryDetail as any).entry?.referenceType}</Badge>
                      <span className="font-mono">#{(entryDetail as any).entry?.referenceId}</span>
                    </div>
                  )}
                </div>
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الحساب</TableHead>
                      <TableHead className="text-right">البيان</TableHead>
                      <TableHead className="text-center">مدين</TableHead>
                      <TableHead className="text-center">دائن</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {((entryDetail as any).lines || []).map((l: any, i: number) => (
                      <TableRow key={i}>
                        <TableCell className="text-sm">{l.accountCode} — {l.accountName}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{l.description || "-"}</TableCell>
                        <TableCell className="text-center font-mono text-sm text-blue-600">{l.debit > 0 ? formatCurrency(l.debit) : "-"}</TableCell>
                        <TableCell className="text-center font-mono text-sm text-orange-600">{l.credit > 0 ? formatCurrency(l.credit) : "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="flex justify-between text-sm font-bold bg-muted/30 p-2 rounded">
                  <span>الإجمالي</span>
                  <span className="font-mono">مدين: {formatCurrency((entryDetail as any).totalDebit)} | دائن: {formatCurrency((entryDetail as any).totalCredit)}</span>
                  <Badge variant={(entryDetail as any).isBalanced ? "default" : "destructive"}>
                    {(entryDetail as any).isBalanced ? "متوازن ✓" : "غير متوازن ✗"}
                  </Badge>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </ERPLayout>
  );
}
