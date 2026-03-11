import { useState } from "react";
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
import { exportToExcel, printReport, buildTableHtml } from "@/lib/exportUtils";
import { Download, Printer, RefreshCw, Wallet, TrendingUp, TrendingDown, DollarSign, ExternalLink } from "lucide-react";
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
  MANUAL: "قيد يدوي",
};

export default function CashBook() {
  const today = new Date();
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const [fromDate, setFromDate] = useState(firstOfMonth.toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(today.toISOString().split("T")[0]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [, navigate] = useLocation();

  // Get cash/bank accounts (asset type)
  const { data: accounts = [] } = trpc.accounting.getAccounts.useQuery({ type: "asset", isActive: true });
  const cashBankAccounts = (accounts as any[]).filter((a: any) => !a.isHeader);

  const { data: cashBookData, isLoading, refetch } = trpc.accounting.getCashBook.useQuery(
    {
      accountId: Number(selectedAccountId),
      fromDate: new Date(fromDate),
      toDate: new Date(toDate),
    },
    { enabled: !!selectedAccountId }
  );

  const handleExport = () => {
    if (!cashBookData) return;
    const data = ((cashBookData as any).lines || []).map((r: any) => ({
      date: formatDate(r.entryDate),
      entryNumber: r.entryNumber,
      description: r.description || r.entryDescription,
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      receipts: r.debit,
      payments: r.credit,
      balance: r.runningBalance,
    }));
    exportToExcel(data as Record<string, unknown>[], [
      { header: "التاريخ", key: "date", width: 12 },
      { header: "رقم القيد", key: "entryNumber", width: 15 },
      { header: "البيان", key: "description", width: 35 },
      { header: "نوع المستند", key: "refType", width: 18 },
      { header: "مقبوضات", key: "receipts", width: 15 },
      { header: "مدفوعات", key: "payments", width: 15 },
      { header: "الرصيد", key: "balance", width: 15 },
    ], `دفتر-النقدية-${selectedAccountId}-${fromDate}-${toDate}`);
  };

  const handlePrint = () => {
    if (!cashBookData) return;
    const printData = ((cashBookData as any).lines || []).map((r: any) => ({
      date: formatDate(r.entryDate),
      entryNumber: r.entryNumber,
      description: r.description || r.entryDescription || "-",
      refType: REF_TYPE_LABELS[r.referenceType] || r.referenceType || "-",
      receipts: formatCurrency(r.debit),
      payments: formatCurrency(r.credit),
      balance: formatCurrency(r.runningBalance),
    }));
    const html = buildTableHtml(
      printData as Record<string, unknown>[],
      [
        { header: "التاريخ", key: "date" },
        { header: "رقم القيد", key: "entryNumber" },
        { header: "البيان", key: "description" },
        { header: "نوع المستند", key: "refType" },
        { header: "مقبوضات", key: "receipts" },
        { header: "مدفوعات", key: "payments" },
        { header: "الرصيد", key: "balance" },
      ]
    );
    const accountName = cashBankAccounts.find((a: any) => a.id === Number(selectedAccountId))?.nameAr || "";
    printReport(`دفتر النقدية — ${accountName} — ${fromDate} إلى ${toDate}`, html);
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
            <Wallet className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">دفتر النقدية والبنك</h1>
              <p className="text-sm text-muted-foreground">حركة حسابات النقدية والبنك مع الرصيد الجاري والربط بالمستندات</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={!selectedAccountId}>
              <RefreshCw className="h-4 w-4 ml-1" /> تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={!cashBookData}>
              <Download className="h-4 w-4 ml-1" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint} disabled={!cashBookData}>
              <Printer className="h-4 w-4 ml-1" /> طباعة
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
              <div className="space-y-1 md:col-span-2">
                <Label>حساب النقدية / البنك</Label>
                <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الحساب..." />
                  </SelectTrigger>
                  <SelectContent>
                    {cashBankAccounts.map((a: any) => (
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
        {cashBookData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="bg-blue-50 dark:bg-blue-950/30">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-1">
                  <DollarSign className="h-4 w-4 text-blue-600" />
                  <p className="text-xs text-muted-foreground">رصيد افتتاحي</p>
                </div>
                <p className={cn("text-lg font-bold font-mono", (cashBookData as any).openingBalance >= 0 ? "text-blue-700" : "text-red-700")}>
                  {formatCurrency(Math.abs((cashBookData as any).openingBalance))}
                </p>
                <p className="text-xs text-muted-foreground">{(cashBookData as any).openingBalance >= 0 ? "مدين" : "دائن"}</p>
              </CardContent>
            </Card>
            <Card className="bg-green-50 dark:bg-green-950/30">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-1">
                  <TrendingUp className="h-4 w-4 text-green-600" />
                  <p className="text-xs text-muted-foreground">إجمالي المقبوضات</p>
                </div>
                <p className="text-lg font-bold font-mono text-green-700">{formatCurrency((cashBookData as any).totalReceipts)}</p>
              </CardContent>
            </Card>
            <Card className="bg-red-50 dark:bg-red-950/30">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-1">
                  <TrendingDown className="h-4 w-4 text-red-600" />
                  <p className="text-xs text-muted-foreground">إجمالي المدفوعات</p>
                </div>
                <p className="text-lg font-bold font-mono text-red-700">{formatCurrency((cashBookData as any).totalPayments)}</p>
              </CardContent>
            </Card>
            <Card className={cn(
              (cashBookData as any).closingBalance >= 0 ? "bg-purple-50 dark:bg-purple-950/30" : "bg-orange-50 dark:bg-orange-950/30"
            )}>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-1">
                  <Wallet className="h-4 w-4 text-purple-600" />
                  <p className="text-xs text-muted-foreground">رصيد ختامي</p>
                </div>
                <p className={cn(
                  "text-lg font-bold font-mono",
                  (cashBookData as any).closingBalance >= 0 ? "text-purple-700" : "text-orange-700"
                )}>
                  {formatCurrency(Math.abs((cashBookData as any).closingBalance))}
                </p>
                <p className="text-xs text-muted-foreground">{(cashBookData as any).closingBalance >= 0 ? "رصيد دائن" : "عجز"}</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Cash Book Table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {selectedAccountId
                ? `دفتر: ${cashBankAccounts.find((a: any) => a.id === Number(selectedAccountId))?.nameAr || ""}`
                : "اختر حساباً لعرض حركته"}
              {cashBookData && (
                <span className="text-sm font-normal text-muted-foreground mr-2">
                  ({((cashBookData as any).lines || []).length} حركة)
                </span>
              )}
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
                    <TableHead className="text-center font-bold w-28 text-green-700">مقبوضات</TableHead>
                    <TableHead className="text-center font-bold w-28 text-red-700">مدفوعات</TableHead>
                    <TableHead className="text-center font-bold w-28">الرصيد</TableHead>
                    <TableHead className="w-8"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!selectedAccountId ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">اختر حساباً من القائمة أعلاه</TableCell></TableRow>
                  ) : isLoading ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">جارٍ التحميل...</TableCell></TableRow>
                  ) : !cashBookData || ((cashBookData as any).lines || []).length === 0 ? (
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
                          {(cashBookData as any).openingBalance > 0 ? formatCurrency((cashBookData as any).openingBalance) : "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono">
                          {(cashBookData as any).openingBalance < 0 ? formatCurrency(Math.abs((cashBookData as any).openingBalance)) : "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold">
                          {formatCurrency((cashBookData as any).openingBalance)}
                        </TableCell>
                        <TableCell></TableCell>
                      </TableRow>

                      {/* Transaction Rows */}
                      {((cashBookData as any).lines || []).map((r: any, idx: number) => (
                        <TableRow key={idx} className="hover:bg-muted/20">
                          <TableCell className="text-sm">{formatDate(r.entryDate)}</TableCell>
                          <TableCell className="font-mono text-sm text-primary">{r.entryNumber}</TableCell>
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
                          <TableCell className="text-center font-mono text-sm text-green-600">
                            {r.debit > 0 ? formatCurrency(r.debit) : "-"}
                          </TableCell>
                          <TableCell className="text-center font-mono text-sm text-red-600">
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
                        <TableCell className="text-center font-mono text-green-600">
                          {formatCurrency((cashBookData as any).totalReceipts)}
                        </TableCell>
                        <TableCell className="text-center font-mono text-red-600">
                          {formatCurrency((cashBookData as any).totalPayments)}
                        </TableCell>
                        <TableCell className={cn(
                          "text-center font-mono",
                          (cashBookData as any).closingBalance >= 0 ? "text-green-700" : "text-red-700"
                        )}>
                          {formatCurrency((cashBookData as any).closingBalance)}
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
      </div>
    </ERPLayout>
  );
}
