import { useState, useMemo } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { printReport } from "@/lib/exportUtils";
import { Printer, RefreshCw, TrendingUp, BarChart3, Building2, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}
function formatDate(d: string) {
  return new Date(d).toLocaleDateString("ar-SA");
}

function StatCard({ label, value, color, icon: Icon }: { label: string; value: number; color: string; icon: any }) {
  return (
    <Card className={cn("border-r-4", color)}>
      <CardContent className="pt-4 pb-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-bold font-mono mt-1">{formatCurrency(value)}</p>
          </div>
          <Icon className="h-8 w-8 text-muted-foreground/30" />
        </div>
      </CardContent>
    </Card>
  );
}

export default function FinancialReports() {
  const today = new Date();
  const firstOfYear = new Date(today.getFullYear(), 0, 1);
  const [fromDate, setFromDate] = useState(firstOfYear.toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(today.toISOString().split("T")[0]);
  const [compareFromDate, setCompareFromDate] = useState("");
  const [compareToDate, setCompareToDate] = useState("");
  const [showComparison, setShowComparison] = useState(false);

  // Income Statement
  const { data: incomeData, isLoading: incomeLoading, refetch: refetchIncome } = trpc.accounting.getIncomeStatementFull.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    compareFromDate: showComparison && compareFromDate ? new Date(compareFromDate) : undefined,
    compareToDate: showComparison && compareToDate ? new Date(compareToDate) : undefined,
  });

  // Balance Sheet
  const { data: balanceData, isLoading: balanceLoading, refetch: refetchBalance } = trpc.accounting.getBalanceSheet.useQuery({
    asOfDate: new Date(toDate),
  });

  const income = incomeData as any;
  const balance = balanceData as any;

  const assets = (balance?.data || []).filter((r: any) => r.type === "asset");
  const liabilities = (balance?.data || []).filter((r: any) => r.type === "liability");
  const equity = (balance?.data || []).filter((r: any) => r.type === "equity");

  const totalAssets = assets.filter((r: any) => !r.isHeader).reduce((s: number, r: any) => s + r.netBalance, 0);
  const totalLiabilities = liabilities.filter((r: any) => !r.isHeader).reduce((s: number, r: any) => s + r.netBalance, 0);
  const totalEquity = equity.filter((r: any) => !r.isHeader).reduce((s: number, r: any) => s + r.netBalance, 0);

  const handlePrintIncome = () => {
    if (!income) return;
    const rows = [
      ...income.revenue.map((r: any) => `<tr><td>${r.nameAr}</td><td></td><td class="num">${formatCurrency(r.revenueAmount)}</td></tr>`),
      `<tr class="total"><td>إجمالي الإيرادات</td><td></td><td class="num">${formatCurrency(income.totalRevenue)}</td></tr>`,
      `<tr class="separator"><td colspan="3"></td></tr>`,
      ...income.cogs.map((r: any) => `<tr><td>${r.nameAr}</td><td class="num">${formatCurrency(r.expenseAmount)}</td><td></td></tr>`),
      `<tr class="subtotal"><td>إجمالي تكلفة المبيعات</td><td class="num">${formatCurrency(income.totalCOGS)}</td><td></td></tr>`,
      `<tr class="total"><td>مجمل الربح</td><td></td><td class="num">${formatCurrency(income.grossProfit)}</td></tr>`,
      `<tr class="separator"><td colspan="3"></td></tr>`,
      ...income.expenses.map((r: any) => `<tr><td>${r.nameAr}</td><td class="num">${formatCurrency(r.expenseAmount)}</td><td></td></tr>`),
      `<tr class="subtotal"><td>إجمالي المصروفات</td><td class="num">${formatCurrency(income.totalExpenses)}</td><td></td></tr>`,
      `<tr class="total highlight"><td>صافي الربح / (الخسارة)</td><td></td><td class="num">${formatCurrency(income.netIncome)}</td></tr>`,
    ].join("");
    printReport(`قائمة الدخل — ${fromDate} إلى ${toDate}`, `
      <style>
        table { width: 100%; border-collapse: collapse; }
        td { padding: 6px 8px; border-bottom: 1px solid #eee; }
        .num { text-align: left; font-family: monospace; }
        .total { font-weight: bold; background: #f0f0f0; }
        .subtotal { font-weight: 600; }
        .highlight { background: #e8f5e9; }
        .separator td { border: none; height: 8px; }
      </style>
      <table>${rows}</table>
    `);
  };

  const handlePrintBalance = () => {
    if (!balance) return;
    const section = (items: any[], title: string) => `
      <tr class="section-header"><td colspan="2"><strong>${title}</strong></td></tr>
      ${items.filter((r: any) => !r.isHeader).map((r: any) => `<tr><td>${r.nameAr}</td><td class="num">${formatCurrency(Math.abs(r.netBalance))}</td></tr>`).join("")}
    `;
    printReport(`الميزانية العمومية — ${toDate}`, `
      <style>
        table { width: 100%; border-collapse: collapse; }
        td { padding: 6px 8px; border-bottom: 1px solid #eee; }
        .num { text-align: left; font-family: monospace; }
        .section-header td { background: #f5f5f5; font-weight: bold; padding: 8px; }
        .total td { font-weight: bold; background: #e3f2fd; }
      </style>
      <table>
        ${section(assets, "الأصول")}
        <tr class="total"><td>إجمالي الأصول</td><td class="num">${formatCurrency(totalAssets)}</td></tr>
        ${section(liabilities, "الخصوم")}
        ${section(equity, "حقوق الملكية")}
        <tr class="total"><td>إجمالي الخصوم وحقوق الملكية</td><td class="num">${formatCurrency(totalLiabilities + totalEquity)}</td></tr>
      </table>
    `);
  };

  return (
    <ERPLayout>
      <div className="p-6 space-y-4" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BarChart3 className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">التقارير المالية</h1>
              <p className="text-sm text-muted-foreground">قائمة الدخل والميزانية العمومية مع إمكانية المقارنة بين الفترات</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => { refetchIncome(); refetchBalance(); }}>
            <RefreshCw className="h-4 w-4 ml-1" /> تحديث
          </Button>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
              <div className="space-y-1">
                <Label>من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-2">
                  <input type="checkbox" checked={showComparison} onChange={e => setShowComparison(e.target.checked)} />
                  فترة مقارنة — من
                </Label>
                <Input type="date" value={compareFromDate} onChange={e => setCompareFromDate(e.target.value)} disabled={!showComparison} />
              </div>
              <div className="space-y-1">
                <Label>إلى</Label>
                <Input type="date" value={compareToDate} onChange={e => setCompareToDate(e.target.value)} disabled={!showComparison} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="income">
          <TabsList className="mb-4">
            <TabsTrigger value="income">قائمة الدخل</TabsTrigger>
            <TabsTrigger value="balance">الميزانية العمومية</TabsTrigger>
          </TabsList>

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* قائمة الدخل */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          <TabsContent value="income">
            {incomeLoading ? (
              <div className="text-center py-8 text-muted-foreground">جارٍ التحميل...</div>
            ) : income ? (
              <div className="space-y-4">
                {/* KPI Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard label="إجمالي الإيرادات" value={income.totalRevenue} color="border-r-green-500" icon={TrendingUp} />
                  <StatCard label="تكلفة المبيعات" value={income.totalCOGS} color="border-r-orange-500" icon={DollarSign} />
                  <StatCard label="مجمل الربح" value={income.grossProfit} color="border-r-blue-500" icon={BarChart3} />
                  <StatCard label="صافي الربح" value={income.netIncome} color={income.netIncome >= 0 ? "border-r-emerald-500" : "border-r-red-500"} icon={TrendingUp} />
                </div>

                <div className="flex justify-end">
                  <Button variant="outline" size="sm" onClick={handlePrintIncome}>
                    <Printer className="h-4 w-4 ml-1" /> طباعة قائمة الدخل
                  </Button>
                </div>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">قائمة الدخل — {fromDate} إلى {toDate}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead className="text-right font-bold">البند</TableHead>
                          <TableHead className="text-center font-bold">المبلغ</TableHead>
                          {showComparison && income.compare?.length > 0 && (
                            <TableHead className="text-center font-bold">مقارنة</TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {/* Revenue Section */}
                        <TableRow className="bg-green-50/50 dark:bg-green-950/20">
                          <TableCell colSpan={3} className="font-bold text-green-700">الإيرادات</TableCell>
                        </TableRow>
                        {income.revenue.map((r: any) => (
                          <TableRow key={r.id} className="hover:bg-muted/20">
                            <TableCell className="pr-8 text-sm">{r.nameAr}</TableCell>
                            <TableCell className="text-center font-mono text-sm text-green-600">{formatCurrency(r.revenueAmount)}</TableCell>
                            {showComparison && income.compare?.length > 0 && (
                              <TableCell className="text-center font-mono text-sm text-muted-foreground">
                                {formatCurrency(income.compare.find((c: any) => c.id === r.id)?.revenueAmount || 0)}
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                        <TableRow className="font-bold bg-green-100/50 dark:bg-green-900/20">
                          <TableCell>إجمالي الإيرادات</TableCell>
                          <TableCell className="text-center font-mono text-green-700">{formatCurrency(income.totalRevenue)}</TableCell>
                          {showComparison && income.compare?.length > 0 && (
                            <TableCell className="text-center font-mono text-muted-foreground">
                              {formatCurrency(income.compare.filter((c: any) => c.type === 'revenue').reduce((s: number, c: any) => s + c.revenueAmount, 0))}
                            </TableCell>
                          )}
                        </TableRow>

                        <TableRow><TableCell colSpan={3} className="py-1"></TableCell></TableRow>

                        {/* COGS Section */}
                        <TableRow className="bg-orange-50/50 dark:bg-orange-950/20">
                          <TableCell colSpan={3} className="font-bold text-orange-700">تكلفة البضاعة المباعة (COGS)</TableCell>
                        </TableRow>
                        {income.cogs.map((r: any) => (
                          <TableRow key={r.id} className="hover:bg-muted/20">
                            <TableCell className="pr-8 text-sm">{r.nameAr}</TableCell>
                            <TableCell className="text-center font-mono text-sm text-orange-600">{formatCurrency(r.expenseAmount)}</TableCell>
                            {showComparison && income.compare?.length > 0 && (
                              <TableCell className="text-center font-mono text-sm text-muted-foreground">
                                {formatCurrency(income.compare.find((c: any) => c.id === r.id)?.expenseAmount || 0)}
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                        <TableRow className="font-bold bg-orange-100/50 dark:bg-orange-900/20">
                          <TableCell>إجمالي تكلفة المبيعات</TableCell>
                          <TableCell className="text-center font-mono text-orange-700">{formatCurrency(income.totalCOGS)}</TableCell>
                          {showComparison && income.compare?.length > 0 && (
                            <TableCell className="text-center font-mono text-muted-foreground">
                              {formatCurrency(income.compare.filter((c: any) => c.type === 'cogs').reduce((s: number, c: any) => s + c.expenseAmount, 0))}
                            </TableCell>
                          )}
                        </TableRow>

                        {/* Gross Profit */}
                        <TableRow className="font-bold text-base bg-blue-100/50 dark:bg-blue-900/20 border-t-2">
                          <TableCell>مجمل الربح</TableCell>
                          <TableCell className={cn("text-center font-mono", income.grossProfit >= 0 ? "text-blue-700" : "text-red-700")}>
                            {formatCurrency(income.grossProfit)}
                          </TableCell>
                          {showComparison && income.compare?.length > 0 && <TableCell></TableCell>}
                        </TableRow>

                        <TableRow><TableCell colSpan={3} className="py-1"></TableCell></TableRow>

                        {/* Expenses Section */}
                        <TableRow className="bg-red-50/50 dark:bg-red-950/20">
                          <TableCell colSpan={3} className="font-bold text-red-700">المصروفات التشغيلية</TableCell>
                        </TableRow>
                        {income.expenses.map((r: any) => (
                          <TableRow key={r.id} className="hover:bg-muted/20">
                            <TableCell className="pr-8 text-sm">{r.nameAr}</TableCell>
                            <TableCell className="text-center font-mono text-sm text-red-600">{formatCurrency(r.expenseAmount)}</TableCell>
                            {showComparison && income.compare?.length > 0 && (
                              <TableCell className="text-center font-mono text-sm text-muted-foreground">
                                {formatCurrency(income.compare.find((c: any) => c.id === r.id)?.expenseAmount || 0)}
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                        <TableRow className="font-bold bg-red-100/50 dark:bg-red-900/20">
                          <TableCell>إجمالي المصروفات</TableCell>
                          <TableCell className="text-center font-mono text-red-700">{formatCurrency(income.totalExpenses)}</TableCell>
                          {showComparison && income.compare?.length > 0 && (
                            <TableCell className="text-center font-mono text-muted-foreground">
                              {formatCurrency(income.compare.filter((c: any) => c.type === 'expense').reduce((s: number, c: any) => s + c.expenseAmount, 0))}
                            </TableCell>
                          )}
                        </TableRow>

                        {/* Net Income */}
                        <TableRow className={cn(
                          "font-bold text-lg border-t-2",
                          income.netIncome >= 0 ? "bg-emerald-100/50 dark:bg-emerald-900/20" : "bg-red-100/50 dark:bg-red-900/20"
                        )}>
                          <TableCell>صافي الربح / (الخسارة)</TableCell>
                          <TableCell className={cn(
                            "text-center font-mono text-lg",
                            income.netIncome >= 0 ? "text-emerald-700" : "text-red-700"
                          )}>
                            {formatCurrency(income.netIncome)}
                          </TableCell>
                          {showComparison && income.compare?.length > 0 && <TableCell></TableCell>}
                        </TableRow>
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">لا توجد بيانات</div>
            )}
          </TabsContent>

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* الميزانية العمومية */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          <TabsContent value="balance">
            {balanceLoading ? (
              <div className="text-center py-8 text-muted-foreground">جارٍ التحميل...</div>
            ) : balance ? (
              <div className="space-y-4">
                {/* KPI Cards */}
                <div className="grid grid-cols-3 gap-4">
                  <StatCard label="إجمالي الأصول" value={totalAssets} color="border-r-blue-500" icon={Building2} />
                  <StatCard label="إجمالي الخصوم" value={Math.abs(totalLiabilities)} color="border-r-red-500" icon={DollarSign} />
                  <StatCard label="حقوق الملكية" value={Math.abs(totalEquity)} color="border-r-green-500" icon={TrendingUp} />
                </div>

                {/* Balance Check */}
                <div className="flex items-center gap-3">
                  <Badge variant={Math.abs(totalAssets - Math.abs(totalLiabilities) - Math.abs(totalEquity)) < 0.01 ? "default" : "destructive"}>
                    {Math.abs(totalAssets - Math.abs(totalLiabilities) - Math.abs(totalEquity)) < 0.01 ? "✓ الميزانية متوازنة" : "✗ الميزانية غير متوازنة"}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={handlePrintBalance}>
                    <Printer className="h-4 w-4 ml-1" /> طباعة الميزانية
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Assets */}
                  <Card>
                    <CardHeader className="pb-2 bg-blue-50/50 dark:bg-blue-950/20">
                      <CardTitle className="text-base text-blue-700">الأصول</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableBody>
                          {assets.map((r: any) => (
                            <TableRow
                              key={r.id}
                              className={cn(
                                r.isHeader ? "bg-muted/30 font-semibold" : "hover:bg-muted/10"
                              )}
                            >
                              <TableCell className="text-sm" style={{ paddingRight: `${(r.level - 1) * 12 + 8}px` }}>
                                {r.nameAr}
                              </TableCell>
                              <TableCell className="text-left font-mono text-sm">
                                {!r.isHeader && formatCurrency(Math.abs(r.netBalance))}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="font-bold bg-blue-100/50 dark:bg-blue-900/20 border-t-2">
                            <TableCell>إجمالي الأصول</TableCell>
                            <TableCell className="text-left font-mono text-blue-700">{formatCurrency(totalAssets)}</TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>

                  {/* Liabilities + Equity */}
                  <Card>
                    <CardHeader className="pb-2 bg-red-50/50 dark:bg-red-950/20">
                      <CardTitle className="text-base text-red-700">الخصوم وحقوق الملكية</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableBody>
                          {/* Liabilities */}
                          <TableRow className="bg-red-50/30 dark:bg-red-950/10">
                            <TableCell colSpan={2} className="font-bold text-red-700 text-sm">الخصوم</TableCell>
                          </TableRow>
                          {liabilities.map((r: any) => (
                            <TableRow
                              key={r.id}
                              className={cn(r.isHeader ? "bg-muted/30 font-semibold" : "hover:bg-muted/10")}
                            >
                              <TableCell className="text-sm" style={{ paddingRight: `${(r.level - 1) * 12 + 8}px` }}>
                                {r.nameAr}
                              </TableCell>
                              <TableCell className="text-left font-mono text-sm">
                                {!r.isHeader && formatCurrency(Math.abs(r.netBalance))}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="font-semibold bg-red-100/30">
                            <TableCell>إجمالي الخصوم</TableCell>
                            <TableCell className="text-left font-mono">{formatCurrency(Math.abs(totalLiabilities))}</TableCell>
                          </TableRow>

                          {/* Equity */}
                          <TableRow className="bg-green-50/30 dark:bg-green-950/10">
                            <TableCell colSpan={2} className="font-bold text-green-700 text-sm">حقوق الملكية</TableCell>
                          </TableRow>
                          {equity.map((r: any) => (
                            <TableRow
                              key={r.id}
                              className={cn(r.isHeader ? "bg-muted/30 font-semibold" : "hover:bg-muted/10")}
                            >
                              <TableCell className="text-sm" style={{ paddingRight: `${(r.level - 1) * 12 + 8}px` }}>
                                {r.nameAr}
                              </TableCell>
                              <TableCell className="text-left font-mono text-sm">
                                {!r.isHeader && formatCurrency(Math.abs(r.netBalance))}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="font-semibold bg-green-100/30">
                            <TableCell>إجمالي حقوق الملكية</TableCell>
                            <TableCell className="text-left font-mono">{formatCurrency(Math.abs(totalEquity))}</TableCell>
                          </TableRow>

                          {/* Total */}
                          <TableRow className="font-bold bg-muted/50 border-t-2">
                            <TableCell>إجمالي الخصوم وحقوق الملكية</TableCell>
                            <TableCell className="text-left font-mono">{formatCurrency(Math.abs(totalLiabilities) + Math.abs(totalEquity))}</TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">لا توجد بيانات</div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ERPLayout>
  );
}
