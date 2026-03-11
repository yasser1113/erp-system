import { useState, useMemo } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { exportToExcel, printReport, buildTableHtml } from "@/lib/exportUtils";
import { Download, Printer, RefreshCw, Scale, ChevronRight, ChevronDown, Filter } from "lucide-react";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

export default function TrialBalance() {
  const today = new Date();
  const firstOfYear = new Date(today.getFullYear(), 0, 1);
  const [fromDate, setFromDate] = useState(firstOfYear.toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(today.toISOString().split("T")[0]);
  const [showZeroBalance, setShowZeroBalance] = useState(false);
  const [showHeaders, setShowHeaders] = useState(true);
  const [mode, setMode] = useState<"summary" | "detailed">("summary");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");

  const { data: rows = [], isLoading, refetch } = trpc.accounting.getTrialBalanceDetailed.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
  });

  const filtered = useMemo(() => {
    let data = rows as any[];
    if (!showZeroBalance) {
      data = data.filter((r: any) => Math.abs(r.periodDebit) > 0.001 || Math.abs(r.periodCredit) > 0.001 || Math.abs(r.closingBalance) > 0.001);
    }
    if (!showHeaders) {
      data = data.filter((r: any) => !r.isHeader);
    }
    if (search) {
      const s = search.toLowerCase();
      data = data.filter((r: any) => r.nameAr.toLowerCase().includes(s) || r.code.includes(s));
    }
    return data;
  }, [rows, showZeroBalance, showHeaders, search]);

  const totals = useMemo(() => {
    const detail = filtered.filter((r: any) => !r.isHeader);
    return {
      openingDebit: detail.reduce((s: number, r: any) => s + Math.max(0, r.openingBalance), 0),
      openingCredit: detail.reduce((s: number, r: any) => s + Math.max(0, -r.openingBalance), 0),
      periodDebit: detail.reduce((s: number, r: any) => s + r.periodDebit, 0),
      periodCredit: detail.reduce((s: number, r: any) => s + r.periodCredit, 0),
      closingDebit: detail.reduce((s: number, r: any) => s + Math.max(0, r.closingBalance), 0),
      closingCredit: detail.reduce((s: number, r: any) => s + Math.max(0, -r.closingBalance), 0),
    };
  }, [filtered]);

  const toggleExpand = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleExport = () => {
    const data = filtered.filter((r: any) => !r.isHeader).map((r: any) => ({
      code: r.code,
      nameAr: r.nameAr,
      type: r.type,
      openingDebit: Math.max(0, r.openingBalance),
      openingCredit: Math.max(0, -r.openingBalance),
      periodDebit: r.periodDebit,
      periodCredit: r.periodCredit,
      closingDebit: Math.max(0, r.closingBalance),
      closingCredit: Math.max(0, -r.closingBalance),
    }));
    exportToExcel(data as Record<string, unknown>[], [
      { header: "الكود", key: "code", width: 12 },
      { header: "اسم الحساب", key: "nameAr", width: 30 },
      { header: "النوع", key: "type", width: 12 },
      { header: "رصيد افتتاحي مدين", key: "openingDebit", width: 18 },
      { header: "رصيد افتتاحي دائن", key: "openingCredit", width: 18 },
      { header: "حركة مدين", key: "periodDebit", width: 15 },
      { header: "حركة دائن", key: "periodCredit", width: 15 },
      { header: "رصيد ختامي مدين", key: "closingDebit", width: 18 },
      { header: "رصيد ختامي دائن", key: "closingCredit", width: 18 },
    ], `ميزان-المراجعة-${fromDate}-${toDate}`);
  };

  const handlePrint = () => {
    const printData = filtered.filter((r: any) => !r.isHeader).map((r: any) => ({
      code: r.code,
      nameAr: r.nameAr,
      type: r.type,
      openingDebit: formatCurrency(Math.max(0, r.openingBalance)),
      openingCredit: formatCurrency(Math.max(0, -r.openingBalance)),
      periodDebit: formatCurrency(r.periodDebit),
      periodCredit: formatCurrency(r.periodCredit),
      closingDebit: formatCurrency(Math.max(0, r.closingBalance)),
      closingCredit: formatCurrency(Math.max(0, -r.closingBalance)),
    }));
    const html = buildTableHtml(
      printData as Record<string, unknown>[],
      [
        { header: "الكود", key: "code" },
        { header: "اسم الحساب", key: "nameAr" },
        { header: "النوع", key: "type" },
        { header: "رصيد افتتاحي مدين", key: "openingDebit" },
        { header: "رصيد افتتاحي دائن", key: "openingCredit" },
        { header: "حركة مدين", key: "periodDebit" },
        { header: "حركة دائن", key: "periodCredit" },
        { header: "رصيد ختامي مدين", key: "closingDebit" },
        { header: "رصيد ختامي دائن", key: "closingCredit" },
      ]
    );
    printReport(`ميزان المراجعة — ${fromDate} إلى ${toDate}`, html);
  };

  const isBalanced = Math.abs(totals.closingDebit - totals.closingCredit) < 0.01;

  return (
    <ERPLayout>
      <div className="p-6 space-y-4" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Scale className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">ميزان المراجعة</h1>
              <p className="text-sm text-muted-foreground">عرض الأرصدة الافتتاحية والحركة والأرصدة الختامية لجميع الحسابات</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4 ml-1" /> تحديث
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4 ml-1" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={handlePrint}>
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
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>بحث</Label>
                <Input placeholder="كود أو اسم الحساب..." value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Switch checked={showZeroBalance} onCheckedChange={setShowZeroBalance} id="zero-bal" />
                  <Label htmlFor="zero-bal" className="text-sm">إظهار الأرصدة الصفرية</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={showHeaders} onCheckedChange={setShowHeaders} id="show-headers" />
                  <Label htmlFor="show-headers" className="text-sm">إظهار الحسابات الرئيسية</Label>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Balance Status */}
        <div className="flex items-center gap-4">
          <Badge variant={isBalanced ? "default" : "destructive"} className="text-sm px-3 py-1">
            {isBalanced ? "✓ الميزان متوازن" : "✗ الميزان غير متوازن"}
          </Badge>
          <span className="text-sm text-muted-foreground">
            إجمالي الأرصدة الختامية: مدين {formatCurrency(totals.closingDebit)} | دائن {formatCurrency(totals.closingCredit)}
          </span>
        </div>

        {/* Table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              ميزان المراجعة — {fromDate} إلى {toDate}
              <span className="text-sm font-normal text-muted-foreground mr-2">({filtered.length} حساب)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-right font-bold w-24">الكود</TableHead>
                    <TableHead className="text-right font-bold">اسم الحساب</TableHead>
                    <TableHead className="text-right font-bold w-24">النوع</TableHead>
                    <TableHead className="text-center font-bold" colSpan={2}>رصيد افتتاحي</TableHead>
                    <TableHead className="text-center font-bold" colSpan={2}>حركة الفترة</TableHead>
                    <TableHead className="text-center font-bold" colSpan={2}>رصيد ختامي</TableHead>
                  </TableRow>
                  <TableRow className="bg-muted/30 text-xs">
                    <TableHead></TableHead>
                    <TableHead></TableHead>
                    <TableHead></TableHead>
                    <TableHead className="text-center">مدين</TableHead>
                    <TableHead className="text-center">دائن</TableHead>
                    <TableHead className="text-center">مدين</TableHead>
                    <TableHead className="text-center">دائن</TableHead>
                    <TableHead className="text-center">مدين</TableHead>
                    <TableHead className="text-center">دائن</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">جارٍ التحميل...</TableCell></TableRow>
                  ) : filtered.length === 0 ? (
                    <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">لا توجد بيانات</TableCell></TableRow>
                  ) : (
                    filtered.map((r: any) => {
                      const openingDebit = Math.max(0, r.openingBalance);
                      const openingCredit = Math.max(0, -r.openingBalance);
                      const closingDebit = Math.max(0, r.closingBalance);
                      const closingCredit = Math.max(0, -r.closingBalance);
                      return (
                        <TableRow
                          key={r.id}
                          className={cn(
                            r.isHeader ? "bg-muted/40 font-semibold" : "hover:bg-muted/20",
                            r.level === 1 ? "text-base" : r.level === 2 ? "text-sm" : "text-sm"
                          )}
                        >
                          <TableCell className="font-mono text-xs">{r.code}</TableCell>
                          <TableCell>
                            <span style={{ paddingRight: `${(r.level - 1) * 16}px` }}>
                              {r.isHeader && (
                                <button onClick={() => toggleExpand(r.id)} className="ml-1">
                                  {expandedIds.has(r.id) ? <ChevronDown className="h-3 w-3 inline" /> : <ChevronRight className="h-3 w-3 inline" />}
                                </button>
                              )}
                              {r.nameAr}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">
                              {r.type === "asset" ? "أصول" : r.type === "liability" ? "خصوم" : r.type === "equity" ? "حقوق" : r.type === "revenue" ? "إيرادات" : r.type === "cogs" ? "تكلفة" : "مصروفات"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center font-mono text-sm">{openingDebit > 0 ? formatCurrency(openingDebit) : "-"}</TableCell>
                          <TableCell className="text-center font-mono text-sm">{openingCredit > 0 ? formatCurrency(openingCredit) : "-"}</TableCell>
                          <TableCell className="text-center font-mono text-sm text-blue-600">{r.periodDebit > 0 ? formatCurrency(r.periodDebit) : "-"}</TableCell>
                          <TableCell className="text-center font-mono text-sm text-orange-600">{r.periodCredit > 0 ? formatCurrency(r.periodCredit) : "-"}</TableCell>
                          <TableCell className="text-center font-mono text-sm font-semibold">{closingDebit > 0 ? formatCurrency(closingDebit) : "-"}</TableCell>
                          <TableCell className="text-center font-mono text-sm font-semibold">{closingCredit > 0 ? formatCurrency(closingCredit) : "-"}</TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Totals Row */}
            {!isLoading && filtered.length > 0 && (
              <div className="border-t-2 border-primary bg-primary/5 p-3">
                <div className="grid grid-cols-9 gap-2 text-sm font-bold text-center">
                  <div className="col-span-3 text-right">الإجمالي</div>
                  <div className="font-mono">{formatCurrency(totals.openingDebit)}</div>
                  <div className="font-mono">{formatCurrency(totals.openingCredit)}</div>
                  <div className="font-mono text-blue-600">{formatCurrency(totals.periodDebit)}</div>
                  <div className="font-mono text-orange-600">{formatCurrency(totals.periodCredit)}</div>
                  <div className={cn("font-mono", isBalanced ? "text-green-600" : "text-red-600")}>{formatCurrency(totals.closingDebit)}</div>
                  <div className={cn("font-mono", isBalanced ? "text-green-600" : "text-red-600")}>{formatCurrency(totals.closingCredit)}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </ERPLayout>
  );
}
