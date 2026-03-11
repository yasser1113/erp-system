import { useState, useMemo } from "react";
import { useLocation } from "wouter";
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
import { Download, Printer, RefreshCw, BookOpen, ExternalLink, ArrowRight } from "lucide-react";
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

export default function GeneralLedger() {
  const today = new Date();
  const firstOfYear = new Date(today.getFullYear(), 0, 1);
  const [fromDate, setFromDate] = useState(firstOfYear.toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(today.toISOString().split("T")[0]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [drillEntryId, setDrillEntryId] = useState<number | null>(null);
  const [, navigate] = useLocation();

  const { data: accounts = [] } = trpc.accounting.getAccounts.useQuery({ isActive: true });
  const detailAccounts = (accounts as any[]).filter((a: any) => !a.isHeader);

  const { data: ledgerData, isLoading, refetch } = trpc.accounting.getLedgerWithOpening.useQuery(
    {
      accountId: Number(selectedAccountId),
      fromDate: new Date(fromDate),
      toDate: new Date(toDate),
    },
    { enabled: !!selectedAccountId }
  );

  const { data: entryDetail } = trpc.accounting.getJournalEntryDetail.useQuery(
    { entryId: drillEntryId! },
    { enabled: drillEntryId !== null }
  );

  const handleExport = () => {
    if (!ledgerData) return;
    const data = (ledgerData.lines as any[]).map((r: any) => ({
      date: formatDate(r.entryDate),
      entryNumber: r.entryNumber,
      description: r.description || r.entryDescription,
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      debit: r.debit,
      credit: r.credit,
      balance: r.runningBalance,
    }));
    exportToExcel(data as Record<string, unknown>[], [
      { header: "التاريخ", key: "date", width: 12 },
      { header: "رقم القيد", key: "entryNumber", width: 15 },
      { header: "البيان", key: "description", width: 35 },
      { header: "نوع المستند", key: "refType", width: 18 },
      { header: "مدين", key: "debit", width: 15 },
      { header: "دائن", key: "credit", width: 15 },
      { header: "الرصيد", key: "balance", width: 15 },
    ], `الاستاذ-العام-${selectedAccountId}-${fromDate}-${toDate}`);
  };

  const handlePrint = () => {
    if (!ledgerData) return;
    const printData = (ledgerData.lines as any[]).map((r: any) => ({
      date: formatDate(r.entryDate),
      entryNumber: r.entryNumber,
      description: r.description || r.entryDescription || "-",
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      debit: formatCurrency(r.debit),
      credit: formatCurrency(r.credit),
      balance: formatCurrency(r.runningBalance),
    }));
    const html = buildTableHtml(
      printData as Record<string, unknown>[],
      [
        { header: "التاريخ", key: "date" },
        { header: "رقم القيد", key: "entryNumber" },
        { header: "البيان", key: "description" },
        { header: "نوع المستند", key: "refType" },
        { header: "مدين", key: "debit" },
        { header: "دائن", key: "credit" },
        { header: "الرصيد", key: "balance" },
      ]
    );
    const accountName = (accounts as any[]).find((a: any) => a.id === Number(selectedAccountId))?.nameAr || "";
    printReport(`الأستاذ العام — ${accountName} — ${fromDate} إلى ${toDate}`, html);
  };

  const navigateToSource = (refType: string, refId: number) => {
    if (!refType || !refId) return;
    const routes: Record<string, string> = {
      SALES_INVOICE: `/sales/${refId}`,
      PURCHASE_INVOICE: `/purchases/${refId}`,
      RECEIPT_VOUCHER: `/receipt-voucher?id=${refId}`,
      PAYMENT_VOUCHER: `/supplier-payment?id=${refId}`,
    };
    const route = routes[refType];
    if (route) navigate(route);
  };

  return (
    <ERPLayout>
      <div className="p-6 space-y-4" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BookOpen className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">الأستاذ العام</h1>
              <p className="text-sm text-muted-foreground">حركة الحسابات مع الرصيد الافتتاحي والرصيد الجاري والربط بالمستندات المصدر</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={!selectedAccountId}>
              <RefreshCw className="h-4 w-4 ml-1" /> تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={!ledgerData}>
              <Download className="h-4 w-4 ml-1" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={!ledgerData}>
              <Printer className="h-4 w-4 ml-1" /> طباعة
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
              <div className="space-y-1 md:col-span-2">
                <Label>الحساب</Label>
                <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الحساب..." />
                  </SelectTrigger>
                  <SelectContent>
                    {detailAccounts.map((a: any) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {a.code} — {a.nameAr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        {ledgerData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="bg-blue-50 dark:bg-blue-950/30">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-muted-foreground">رصيد افتتاحي</p>
                <p className={cn("text-lg font-bold font-mono", (ledgerData as any).openingBalance >= 0 ? "text-blue-700" : "text-orange-700")}>
                  {formatCurrency(Math.abs((ledgerData as any).openingBalance))}
                  <span className="text-xs mr-1">{(ledgerData as any).openingBalance >= 0 ? "مدين" : "دائن"}</span>
                </p>
              </CardContent>
            </Card>
            <Card className="bg-green-50 dark:bg-green-950/30">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-muted-foreground">إجمالي المدين</p>
                <p className="text-lg font-bold font-mono text-green-700">{formatCurrency((ledgerData as any).totalReceipts)}</p>
              </CardContent>
            </Card>
            <Card className="bg-red-50 dark:bg-red-950/30">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-muted-foreground">إجمالي الدائن</p>
                <p className="text-lg font-bold font-mono text-red-700">{formatCurrency((ledgerData as any).totalPayments)}</p>
              </CardContent>
            </Card>
            <Card className="bg-purple-50 dark:bg-purple-950/30">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-muted-foreground">رصيد ختامي</p>
                <p className={cn("text-lg font-bold font-mono", (ledgerData as any).closingBalance >= 0 ? "text-purple-700" : "text-orange-700")}>
                  {formatCurrency(Math.abs((ledgerData as any).closingBalance))}
                  <span className="text-xs mr-1">{(ledgerData as any).closingBalance >= 0 ? "مدين" : "دائن"}</span>
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Ledger Table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {selectedAccountId
                ? `حركة حساب: ${(accounts as any[]).find((a: any) => a.id === Number(selectedAccountId))?.nameAr || ""}`
                : "اختر حساباً لعرض حركته"}
              {ledgerData && <span className="text-sm font-normal text-muted-foreground mr-2">({(ledgerData.lines as any[]).length} قيد)</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-right font-bold w-24">التاريخ</TableHead>
                    <TableHead className="text-right font-bold w-28">رقم القيد</TableHead>
                    <TableHead className="text-right font-bold">البيان</TableHead>
                    <TableHead className="text-right font-bold w-28">نوع المستند</TableHead>
                    <TableHead className="text-center font-bold w-28">مدين</TableHead>
                    <TableHead className="text-center font-bold w-28">دائن</TableHead>
                    <TableHead className="text-center font-bold w-28">الرصيد</TableHead>
                    <TableHead className="w-8"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!selectedAccountId ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">اختر حساباً من القائمة أعلاه</TableCell></TableRow>
                  ) : isLoading ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">جارٍ التحميل...</TableCell></TableRow>
                  ) : !ledgerData || (ledgerData.lines as any[]).length === 0 ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">لا توجد حركات في هذه الفترة</TableCell></TableRow>
                  ) : (
                    <>
                      {/* Opening Balance Row */}
                      <TableRow className="bg-blue-50/50 dark:bg-blue-950/20 font-medium">
                        <TableCell>{fromDate}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">—</TableCell>
                        <TableCell className="text-blue-700 dark:text-blue-400">رصيد افتتاحي</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell className="text-center font-mono">
                          {(ledgerData as any).openingBalance > 0 ? formatCurrency((ledgerData as any).openingBalance) : "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono">
                          {(ledgerData as any).openingBalance < 0 ? formatCurrency(Math.abs((ledgerData as any).openingBalance)) : "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold">
                          {formatCurrency((ledgerData as any).openingBalance)}
                        </TableCell>
                        <TableCell></TableCell>
                      </TableRow>
                      {/* Transaction Rows */}
                      {(ledgerData.lines as any[]).map((r: any, idx: number) => (
                        <TableRow key={idx} className="hover:bg-muted/20">
                          <TableCell className="text-sm">{formatDate(r.entryDate)}</TableCell>
                          <TableCell>
                            <button
                              className="text-primary hover:underline text-sm font-mono"
                              onClick={() => setDrillEntryId(r.entryId)}
                            >
                              {r.entryNumber}
                            </button>
                          </TableCell>
                          <TableCell className="text-sm max-w-xs truncate">
                            {r.description || r.entryDescription || "-"}
                          </TableCell>
                          <TableCell>
                            {r.referenceType && (
                              <Badge variant="outline" className="text-xs">
                                {REF_TYPE_LABELS[r.referenceType] || r.referenceType}
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-center font-mono text-sm text-blue-600">
                            {r.debit > 0 ? formatCurrency(r.debit) : "-"}
                          </TableCell>
                          <TableCell className="text-center font-mono text-sm text-orange-600">
                            {r.credit > 0 ? formatCurrency(r.credit) : "-"}
                          </TableCell>
                          <TableCell className={cn(
                            "text-center font-mono text-sm font-semibold",
                            r.runningBalance >= 0 ? "text-green-700" : "text-red-700"
                          )}>
                            {formatCurrency(r.runningBalance)}
                          </TableCell>
                          <TableCell>
                            {r.referenceType && r.referenceId && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() => navigateToSource(r.referenceType, r.referenceId)}
                                title="فتح المستند المصدر"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                      {/* Closing Balance Row */}
                      <TableRow className="bg-purple-50/50 dark:bg-purple-950/20 font-bold border-t-2">
                        <TableCell>{toDate}</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell className="text-purple-700 dark:text-purple-400">رصيد ختامي</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell className="text-center font-mono">{formatCurrency((ledgerData as any).totalReceipts)}</TableCell>
                        <TableCell className="text-center font-mono">{formatCurrency((ledgerData as any).totalPayments)}</TableCell>
                        <TableCell className={cn(
                          "text-center font-mono",
                          (ledgerData as any).closingBalance >= 0 ? "text-green-700" : "text-red-700"
                        )}>
                          {formatCurrency((ledgerData as any).closingBalance)}
                        </TableCell>
                        <TableCell></TableCell>
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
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
                      {(entryDetail as any).entry?.referenceType && (
                        <Button variant="ghost" size="sm" onClick={() => {
                          navigateToSource((entryDetail as any).entry?.referenceType, (entryDetail as any).entry?.referenceId);
                          setDrillEntryId(null);
                        }}>
                          <ArrowRight className="h-3 w-3 ml-1" /> فتح المستند
                        </Button>
                      )}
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
