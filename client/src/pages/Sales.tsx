/**
 * SCREEN 1 — Sales Invoice List (Listing Only)
 * Purpose: search/filter/open invoices.
 * - Clicking Draft row → /sales/:id/edit
 * - Clicking Posted/Reversed row → /sales/:id (read-only)
 * - No invoice entry on this screen.
 */
import { useState, useRef, useEffect, useMemo } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Search, Plus, Eye, Printer, RotateCcw, FileText, TrendingUp, DollarSign } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatCurrency(v: number) {
  if (isNaN(v) || v == null) return "0.00";
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

/** Safe date formatter — never returns "Invalid Date" */
function formatDate(raw: unknown): string {
  if (!raw) return "—";
  const d = raw instanceof Date ? raw : new Date(raw as string);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ar-SA", { year: "numeric", month: "2-digit", day: "2-digit" });
}

const statusLabels: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  draft:    { label: "مسودة",          variant: "secondary" },
  posted:   { label: "مرحّلة",         variant: "default" },
  partial:  { label: "مدفوعة جزئياً", variant: "outline" },
  paid:     { label: "مدفوعة",         variant: "default" },
  cancelled:{ label: "ملغاة",          variant: "destructive" },
  reversed: { label: "معكوسة",         variant: "destructive" },
};

const paymentLabels: Record<string, string> = {
  cash: "نقدي", credit: "آجل", card: "بطاقة", bank: "تحويل", cheque: "شيك", mixed: "مختلط",
};

// ── Component ─────────────────────────────────────────────────────────────────
export default function Sales() {
  const [, navigate] = useLocation();
  const [search, setSearch]           = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage]               = useState(1);
  const searchRef = useRef<HTMLInputElement>(null);

  // 400ms debounce — prevents a DB query on every keystroke
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  // F2 = focus search
  useKeyboardShortcuts({
    onF2: () => searchRef.current?.focus(),
    enabled: true,
  });

  const { data, isLoading, refetch } = trpc.sales.list.useQuery({
    search: debouncedSearch || undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
    page,
    limit: 50,
  });

  const cancelMutation = trpc.sales.cancelInvoice.useMutation({
    onSuccess: () => { toast.success("تم إلغاء الفاتورة"); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  // Memoised — only recalculates when server data changes, not on every render
  const { totalSales, totalPaid, totalBalance } = useMemo(() => {
    const sales = data?.data.reduce((s, i) => s + Number(i.totalAmount), 0) ?? 0;
    const paid  = data?.data.reduce((s, i) => s + Number(i.paidAmount),  0) ?? 0;
    return { totalSales: sales, totalPaid: paid, totalBalance: sales - paid };
  }, [data]);

  function handleRowClick(inv: any) {
    if (inv.status === "draft") {
      navigate(`/sales/${inv.id}/edit`);
    } else {
      navigate(`/sales/${inv.id}`);
    }
  }

  return (
    <ERPLayout title="فواتير المبيعات">
      <div className="p-4 lg:p-6 space-y-5">

        {/* ── Unified Page Header ── */}
        <PageHeader
          title="فواتير المبيعات"
          subtitle={`${data?.total ?? 0} فاتورة`}
          onNew={() => navigate('/sales/new')}
          newLabel="فاتورة جديدة"
          onPrint={() => window.print()}
          onSearch={() => searchRef.current?.focus()}
        />

        {/* ── Stats ── */}
        <div className="grid grid-cols-3 gap-4">
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><TrendingUp className="w-3 h-3" /> إجمالي المبيعات</p>
            <p className="text-xl font-bold text-blue-600">{formatCurrency(totalSales)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><DollarSign className="w-3 h-3" /> المحصّل</p>
            <p className="text-xl font-bold text-green-600">{formatCurrency(totalPaid)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">المتبقي</p>
            <p className="text-xl font-bold text-orange-600">{formatCurrency(totalBalance)}</p>
          </CardContent></Card>
        </div>

        {/* ── Filters ── */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              ref={searchRef}
              placeholder="بحث برقم الفاتورة / اسم العميل / كود العميل... (F2)"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pr-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={v => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="جميع الحالات" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">جميع الحالات</SelectItem>
              <SelectItem value="draft">مسودة</SelectItem>
              <SelectItem value="posted">مرحّلة</SelectItem>
              <SelectItem value="partial">مدفوعة جزئياً</SelectItem>
              <SelectItem value="paid">مدفوعة</SelectItem>
              <SelectItem value="cancelled">ملغاة</SelectItem>
              <SelectItem value="reversed">معكوسة</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* ── Table ── */}
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-right">رقم الفاتورة</TableHead>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">العميل</TableHead>
                  <TableHead className="text-right">طريقة الدفع</TableHead>
                  <TableHead className="text-right">الإجمالي</TableHead>
                  <TableHead className="text-right">المدفوع</TableHead>
                  <TableHead className="text-right">المتبقي</TableHead>
                  <TableHead className="text-right">الحالة</TableHead>
                  <TableHead className="text-right">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(8)].map((_, i) => (
                    <TableRow key={i}>
                      {[...Array(9)].map((_, j) => (
                        <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : !data?.data.length ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                      <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا توجد فواتير</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  data.data.map(inv => {
                    const remaining   = Number(inv.totalAmount) - Number(inv.paidAmount);
                    const statusInfo  = statusLabels[inv.status] ?? { label: inv.status, variant: "secondary" as const };
                    const isDraft     = inv.status === "draft";
                    return (
                      <TableRow
                        key={inv.id}
                        className="hover:bg-muted/30 cursor-pointer"
                        onClick={() => handleRowClick(inv)}
                      >
                        <TableCell className="font-mono font-bold text-sm text-primary">
                          {inv.invoiceNumber}
                        </TableCell>
                        <TableCell className="text-sm">{formatDate(inv.invoiceDate)}</TableCell>
                        <TableCell className="text-sm">{inv.customerName || "عميل نقدي"}</TableCell>
                        <TableCell className="text-sm">{paymentLabels[inv.paymentMethod] ?? inv.paymentMethod}</TableCell>
                        <TableCell className="text-sm font-bold">{formatCurrency(Number(inv.totalAmount))}</TableCell>
                        <TableCell className="text-sm text-green-600">{formatCurrency(Number(inv.paidAmount))}</TableCell>
                        <TableCell className={cn("text-sm font-medium", remaining > 0 ? "text-orange-600" : "text-green-600")}>
                          {formatCurrency(remaining)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusInfo.variant} className="text-xs">{statusInfo.label}</Badge>
                        </TableCell>
                        <TableCell onClick={e => e.stopPropagation()}>
                          <div className="flex gap-1">
                            {/* Open */}
                            <Button
                              variant="ghost" size="sm"
                              title={isDraft ? "تعديل" : "عرض"}
                              onClick={() => handleRowClick(inv)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            {/* Print */}
                            <Button variant="ghost" size="sm" title="طباعة" onClick={() => window.print()}>
                              <Printer className="w-4 h-4" />
                            </Button>
                            {/* Reverse — only posted */}
                            {inv.status === "posted" && (
                              <Button
                                variant="ghost" size="sm"
                                className="text-destructive hover:text-destructive"
                                title="عكس الفاتورة"
                                onClick={() => {
                                  if (confirm(`هل تريد عكس الفاتورة ${inv.invoiceNumber}؟ سيتم إنشاء قيد عكسي.`)) {
                                    cancelMutation.mutate({ id: inv.id });
                                  }
                                }}
                              >
                                <RotateCcw className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>

        {/* ── Pagination ── */}
        {data && data.total > 50 && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              عرض {(page - 1) * 50 + 1}–{Math.min(page * 50, data.total)} من {data.total}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>السابق</Button>
              <Button variant="outline" size="sm" disabled={page * 50 >= data.total} onClick={() => setPage(p => p + 1)}>التالي</Button>
            </div>
          </div>
        )}
      </div>
    </ERPLayout>
  );
}
