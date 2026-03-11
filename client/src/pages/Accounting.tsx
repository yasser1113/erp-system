import { useState, useMemo } from "react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, BookOpen, FileText, Trash2, Download, Printer, Lock, Unlock, AlertTriangle, CheckCircle, TrendingUp, TrendingDown, DollarSign, Building2, Calendar } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { exportToExcel, printReport, buildTableHtml } from "@/lib/exportUtils";
import { useForm, useFieldArray } from "react-hook-form";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

interface JournalLine {
  accountId: number;
  description: string;
  debit: number;
  credit: number;
  costCenterId?: number;
}

interface JournalFormData {
  date: string;
  description: string;
  reference: string;
  lines: JournalLine[];
}

export default function Accounting() {
  const [activeTab, setActiveTab] = useState("chart");

  // Central keyboard shortcuts registry
  useKeyboardShortcuts({
    onSave: () => { if (showJournalForm) handleSubmit(onSubmitJournal)(); },
    onPost: () => { if (showJournalForm) handleSubmit(onSubmitJournal)(); },
    onPrint: () => window.print(),
    onCancel: () => {
      if (showJournalForm) setShowJournalForm(false);
      else if (showAccountForm) setShowAccountForm(false);
      else if (showCostCenterForm) setShowCostCenterForm(false);
      else if (showPeriodForm) setShowPeriodForm(false);
    },
  });
  const [showJournalForm, setShowJournalForm] = useState(false);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [showCostCenterForm, setShowCostCenterForm] = useState(false);
  const [showPeriodForm, setShowPeriodForm] = useState(false);
  const [journalPage, setJournalPage] = useState(1);
  const [vatDateFrom, setVatDateFrom] = useState(() => {
    const d = new Date(); d.setDate(1); return d.toISOString().split("T")[0];
  });
  const [vatDateTo, setVatDateTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [ledgerAccountId, setLedgerAccountId] = useState<number | null>(null);

  // Queries
  const { data: accounts, isLoading: accountsLoading, refetch: refetchAccounts } = trpc.accounting.getAccounts.useQuery({});
  const { data: journalsData, isLoading: journalsLoading, refetch: refetchJournals } = trpc.accounting.getJournalEntries.useQuery({ page: journalPage, limit: 50 });
  const journals = journalsData as any;
  const { data: trialBalanceRaw } = trpc.accounting.getTrialBalance.useQuery({});
  const trialBalance = trialBalanceRaw as any;
  const { data: incomeStatementRaw } = trpc.accounting.getIncomeStatement.useQuery({});
  const incomeStatement = incomeStatementRaw as any;
  const { data: balanceSheetRaw } = trpc.accounting.getBalanceSheet.useQuery({});
  const balanceSheet = balanceSheetRaw as any;
  const { data: vatSummaryRaw } = trpc.accounting.getVATSummary.useQuery({ fromDate: vatDateFrom ? new Date(vatDateFrom) : undefined, toDate: vatDateTo ? new Date(vatDateTo) : undefined });
  const vatSummary = vatSummaryRaw as any;
  const { data: periods, refetch: refetchPeriods } = trpc.accounting.getPeriods.useQuery({});
  const { data: costCenters, refetch: refetchCostCenters } = trpc.accounting.getCostCenters.useQuery({});
  const { data: ledgerData } = trpc.accounting.getLedger.useQuery(
    { accountId: ledgerAccountId!, fromDate: undefined, toDate: undefined },
    { enabled: !!ledgerAccountId }
  );

  // Mutations
  const createJournalMutation = trpc.accounting.createJournalEntry.useMutation({
    onSuccess: () => { toast.success("تم حفظ القيد بنجاح"); setShowJournalForm(false); refetchJournals(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const createAccountMutation = trpc.accounting.createAccount.useMutation({
    onSuccess: () => { toast.success("تم إنشاء الحساب"); setShowAccountForm(false); refetchAccounts(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const deactivateAccountMutation = trpc.accounting.deactivateAccount.useMutation({
    onSuccess: () => { toast.success("تم تعطيل الحساب"); refetchAccounts(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const closePeriodMutation = trpc.accounting.closePeriod.useMutation({
    onSuccess: () => { toast.success("تم إغلاق الفترة"); refetchPeriods(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const reopenPeriodMutation = trpc.accounting.reopenPeriod.useMutation({
    onSuccess: () => { toast.success("تم إعادة فتح الفترة"); refetchPeriods(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const lockPeriodMutation = trpc.accounting.lockPeriod.useMutation({
    onSuccess: () => { toast.success("تم قفل الفترة نهائياً"); refetchPeriods(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const createPeriodMutation = trpc.accounting.createPeriod.useMutation({
    onSuccess: () => { toast.success("تم إنشاء الفترة"); setShowPeriodForm(false); refetchPeriods(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const createCostCenterMutation = trpc.accounting.createCostCenter.useMutation({
    onSuccess: () => { toast.success("تم إنشاء مركز التكلفة"); setShowCostCenterForm(false); refetchCostCenters(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  // Journal form
  const { register, handleSubmit, control, watch, reset, setValue } = useForm<JournalFormData>({
    defaultValues: {
      date: new Date().toISOString().split("T")[0],
      description: "",
      reference: "",
      lines: [
        { accountId: 0, description: "", debit: 0, credit: 0 },
        { accountId: 0, description: "", debit: 0, credit: 0 },
      ]
    }
  });
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = watch("lines");
  const totalDebit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.001;

  const onSubmitJournal = (data: JournalFormData) => {
    if (!isBalanced) { toast.error("القيد غير متوازن"); return; }
    createJournalMutation.mutate({
      entryDate: new Date(data.date),
      description: `${data.description}${data.reference ? ` - ${data.reference}` : ''}`,
      lines: data.lines.filter(l => l.accountId > 0 && (l.debit > 0 || l.credit > 0)).map(l => ({
        accountId: l.accountId,
        description: l.description,
        debit: l.debit,
        credit: l.credit,
        costCenterId: l.costCenterId || undefined,
      })),
    });
  };

  // Account form
  const [newAccount, setNewAccount] = useState({ code: "", nameAr: "", nameEn: "", type: "asset", level: 2, parentId: "" });
  // Period form
  const [newPeriod, setNewPeriod] = useState({ name: "", startDate: "", endDate: "", fiscalYear: new Date().getFullYear() });
  // Cost center form
  const [newCC, setNewCC] = useState({ code: "", nameAr: "", nameEn: "", description: "" });

  const accountTypeLabels: Record<string, string> = {
    asset: "أصول", liability: "خصوم", equity: "حقوق ملكية",
    revenue: "إيرادات", expense: "مصروفات", cost: "تكاليف",
  };
  const accountTypeColors: Record<string, string> = {
    asset: "text-blue-600", liability: "text-red-600", equity: "text-purple-600",
    revenue: "text-green-600", expense: "text-orange-600", cost: "text-orange-500",
  };

  const periodStatusBadge = (status: string) => {
    if (status === "open") return <Badge variant="default" className="text-xs bg-green-600">مفتوحة</Badge>;
    if (status === "closed") return <Badge variant="secondary" className="text-xs">مغلقة</Badge>;
    if (status === "locked") return <Badge variant="destructive" className="text-xs">مقفلة</Badge>;
    return <Badge variant="outline" className="text-xs">{status}</Badge>;
  };

  return (
    <ERPLayout title="المحاسبة">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="الوحدة المحاسبية"
          subtitle="إدارة الحسابات والقيود والتقارير المالية"
          onNew={() => { reset(); setShowJournalForm(true); }}
          newLabel="قيد يومية جديد"
          onPrint={() => window.print()}
        />

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex-wrap h-auto gap-1">
            <TabsTrigger value="chart">شجرة الحسابات</TabsTrigger>
            <TabsTrigger value="journal">اليومية العامة</TabsTrigger>
            <TabsTrigger value="ledger">الأستاذ العام</TabsTrigger>
            <TabsTrigger value="trial">ميزان المراجعة</TabsTrigger>
            <TabsTrigger value="income">قائمة الدخل</TabsTrigger>
            <TabsTrigger value="balance">الميزانية العمومية</TabsTrigger>
            <TabsTrigger value="vat">ضريبة القيمة المضافة</TabsTrigger>
            <TabsTrigger value="periods">الفترات المحاسبية</TabsTrigger>
            <TabsTrigger value="costcenters">مراكز التكلفة</TabsTrigger>
          </TabsList>

          {/* ── Chart of Accounts ── */}
          <TabsContent value="chart">
            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-base">شجرة الحسابات</CardTitle>
                <Button size="sm" onClick={() => setShowAccountForm(true)} className="gap-1 text-xs">
                  <Plus className="w-3 h-3" /> حساب جديد
                </Button>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الكود</TableHead>
                      <TableHead className="text-right">اسم الحساب</TableHead>
                      <TableHead className="text-right">النوع</TableHead>
                      <TableHead className="text-right">التصنيف الفرعي</TableHead>
                      <TableHead className="text-right">الرصيد</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                      <TableHead className="text-right">إجراء</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accountsLoading ? (
                      [...Array(8)].map((_, i) => (
                        <TableRow key={i}>{[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                      ))
                    ) : accounts?.map(acc => (
                      <TableRow key={acc.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-sm font-medium">{acc.code}</TableCell>
                        <TableCell>
                          <span className={cn("font-medium text-sm", acc.level === 1 ? "font-bold" : "")}>
                            {acc.level > 1 && <span className="text-muted-foreground">{"— ".repeat(acc.level - 1)}</span>}
                            {acc.nameAr}
                          </span>
                          {(acc as any).isControlAccount && (
                            <Badge variant="outline" className="text-xs ml-1 border-amber-500 text-amber-600">رقابي</Badge>
                          )}
                          {(acc as any).isProtected && (
                            <Badge variant="outline" className="text-xs ml-1 border-red-500 text-red-600">محمي</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className={cn("text-xs font-medium", accountTypeColors[acc.type] || "")}>
                            {accountTypeLabels[acc.type] || acc.type}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {(acc as any).subType === 'sales_retail' && (
                            <Badge variant="outline" className="text-xs border-blue-500 text-blue-600">تجزئة</Badge>
                          )}
                          {(acc as any).subType === 'sales_wholesale' && (
                            <Badge variant="outline" className="text-xs border-purple-500 text-purple-600">جملة</Badge>
                          )}
                          {(acc as any).subType === 'vat_input' && (
                            <Badge variant="outline" className="text-xs border-green-500 text-green-600">ضريبة مدخلات</Badge>
                          )}
                          {(acc as any).subType === 'cash_short' && (
                            <Badge variant="outline" className="text-xs border-red-500 text-red-600">عجز صندوق</Badge>
                          )}
                          {(acc as any).subType === 'cash_over' && (
                            <Badge variant="outline" className="text-xs border-emerald-500 text-emerald-600">زيادة صندوق</Badge>
                          )}
                          {(acc as any).subType === 'rounding' && (
                            <Badge variant="outline" className="text-xs border-orange-500 text-orange-600">تقريب</Badge>
                          )}
                          {(acc as any).subType === 'opening_equity' && (
                            <Badge variant="outline" className="text-xs border-yellow-500 text-yellow-600">إقلاع</Badge>
                          )}
                          {!(acc as any).subType && `مستوى ${acc.level}`}
                        </TableCell>
                        <TableCell className={cn("text-sm font-medium", Number(acc.balance) !== 0 ? "" : "text-muted-foreground")}>
                          {formatCurrency(Number(acc.balance || 0))}
                        </TableCell>
                        <TableCell>
                          <Badge variant={acc.isActive ? "default" : "secondary"} className="text-xs">
                            {acc.isActive ? "نشط" : "موقوف"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {acc.isActive && !(acc as any).isProtected && (
                            <Button
                              variant="ghost" size="sm"
                              className="h-7 text-xs text-destructive"
                              onClick={() => {
                                if (confirm(`تعطيل حساب "${acc.nameAr}"؟`))
                                  deactivateAccountMutation.mutate({ id: acc.id });
                              }}
                            >
                              تعطيل
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          {/* ── Journal Entries ── */}
          <TabsContent value="journal">
            <Card>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">رقم القيد</TableHead>
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">البيان</TableHead>
                      <TableHead className="text-right">المرجع</TableHead>
                      <TableHead className="text-right">إجمالي مدين</TableHead>
                      <TableHead className="text-right">إجمالي دائن</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {journalsLoading ? (
                      [...Array(5)].map((_, i) => (
                        <TableRow key={i}>{[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                      ))
                    ) : journals?.data?.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                          <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>لا توجد قيود محاسبية</p>
                        </TableCell>
                      </TableRow>
                    ) : journals?.data?.map((j: any) => (
                      <TableRow key={j.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-sm font-medium text-primary">{j.entryNumber}</TableCell>
                        <TableCell className="text-sm">{new Date(j.entryDate).toLocaleDateString("ar-SA")}</TableCell>
                        <TableCell className="text-sm">{j.description}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{j.reference || "-"}</TableCell>
                        <TableCell className="text-sm font-medium">{formatCurrency(Number(j.totalDebit))}</TableCell>
                        <TableCell className="text-sm font-medium">{formatCurrency(Number(j.totalCredit))}</TableCell>
                        <TableCell>
                          <Badge variant={j.status === "posted" ? "default" : "secondary"} className="text-xs">
                            {j.status === "posted" ? "مرحّل" : "مسودة"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {journals?.total > 50 && (
                <div className="flex justify-center gap-2 p-3">
                  <Button size="sm" variant="outline" disabled={journalPage === 1} onClick={() => setJournalPage(p => p - 1)}>السابق</Button>
                  <span className="text-sm text-muted-foreground py-1">صفحة {journalPage}</span>
                  <Button size="sm" variant="outline" disabled={journals?.data?.length < 50} onClick={() => setJournalPage(p => p + 1)}>التالي</Button>
                </div>
              )}
            </Card>
          </TabsContent>

          {/* ── General Ledger ── */}
          <TabsContent value="ledger">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <Label className="text-xs text-muted-foreground mb-1 block">اختر الحساب</Label>
                    <Select onValueChange={v => setLedgerAccountId(Number(v))}>
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="اختر حساباً لعرض الأستاذ" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts?.filter(a => a.level > 1).map(a => (
                          <SelectItem key={a.id} value={String(a.id)}>
                            {a.code} — {a.nameAr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              {ledgerAccountId && (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="text-right">التاريخ</TableHead>
                        <TableHead className="text-right">رقم القيد</TableHead>
                        <TableHead className="text-right">البيان</TableHead>
                        <TableHead className="text-right">مدين</TableHead>
                        <TableHead className="text-right">دائن</TableHead>
                        <TableHead className="text-right">الرصيد</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(ledgerData as any)?.lines?.map((line: any, i: number) => (
                        <TableRow key={i} className="hover:bg-muted/30">
                          <TableCell className="text-sm">{new Date(line.entryDate).toLocaleDateString("ar-SA")}</TableCell>
                          <TableCell className="font-mono text-sm text-primary">{line.entryNumber}</TableCell>
                          <TableCell className="text-sm">{line.description}</TableCell>
                          <TableCell className="text-sm font-medium text-blue-600">
                            {Number(line.debit) > 0 ? formatCurrency(Number(line.debit)) : "-"}
                          </TableCell>
                          <TableCell className="text-sm font-medium text-red-600">
                            {Number(line.credit) > 0 ? formatCurrency(Number(line.credit)) : "-"}
                          </TableCell>
                          <TableCell className={cn("text-sm font-bold", Number(line.runningBalance) >= 0 ? "text-blue-700" : "text-red-700")}>
                            {formatCurrency(Math.abs(Number(line.runningBalance)))}
                            <span className="text-xs text-muted-foreground ml-1">
                              {Number(line.runningBalance) >= 0 ? "مدين" : "دائن"}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              {!ledgerAccountId && (
                <div className="text-center py-16 text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p>اختر حساباً لعرض حركاته</p>
                </div>
              )}
            </Card>
          </TabsContent>

          {/* ── Trial Balance ── */}
          <TabsContent value="trial">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">ميزان المراجعة</CardTitle>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="gap-1 text-xs"
                      onClick={() => {
                        if (!Array.isArray(trialBalance) || !trialBalance.length) return;
                        exportToExcel(
                          trialBalance.map((a: any) => ({ code: a.code, name: a.nameAr, debit: Number(a.totalDebit) || 0, credit: Number(a.totalCredit) || 0 })),
                          [{ header: "الكود", key: "code", width: 15 }, { header: "اسم الحساب", key: "name", width: 30 }, { header: "مدين", key: "debit", width: 20 }, { header: "دائن", key: "credit", width: 20 }],
                          "ميزان_المراجعة"
                        );
                      }}>
                      <Download className="w-3 h-3" /> Excel
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1 text-xs"
                      onClick={() => {
                        if (!Array.isArray(trialBalance) || !trialBalance.length) return;
                        printReport("ميزان المراجعة", buildTableHtml(
                          trialBalance.map((a: any) => ({ code: a.code, name: a.nameAr, debit: Number(a.totalDebit) > 0 ? formatCurrency(Number(a.totalDebit)) : "-", credit: Number(a.totalCredit) > 0 ? formatCurrency(Number(a.totalCredit)) : "-" })),
                          [{ header: "الكود", key: "code" }, { header: "اسم الحساب", key: "name" }, { header: "مدين", key: "debit" }, { header: "دائن", key: "credit" }]
                        ));
                      }}>
                      <Printer className="w-3 h-3" /> طباعة
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الكود</TableHead>
                      <TableHead className="text-right">اسم الحساب</TableHead>
                      <TableHead className="text-right">مدين</TableHead>
                      <TableHead className="text-right">دائن</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(trialBalance as any[])?.map((acc: any, i: number) => (
                      <TableRow key={i} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-sm">{acc.code}</TableCell>
                        <TableCell className="text-sm font-medium">{acc.nameAr}</TableCell>
                        <TableCell className="text-sm font-medium text-blue-600">
                          {Number(acc.totalDebit) > 0 ? formatCurrency(Number(acc.totalDebit)) : "-"}
                        </TableCell>
                        <TableCell className="text-sm font-medium text-red-600">
                          {Number(acc.totalCredit) > 0 ? formatCurrency(Number(acc.totalCredit)) : "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                    {Array.isArray(trialBalance) && trialBalance.length > 0 && (
                      <TableRow className="bg-muted/50 font-bold">
                        <TableCell colSpan={2} className="text-sm font-bold">الإجمالي</TableCell>
                        <TableCell className="text-sm font-bold text-blue-600">{formatCurrency((trialBalance as any[]).reduce((s, a) => s + Number(a.totalDebit || 0), 0))}</TableCell>
                        <TableCell className="text-sm font-bold text-red-600">{formatCurrency((trialBalance as any[]).reduce((s, a) => s + Number(a.totalCredit || 0), 0))}</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          {/* ── Income Statement ── */}
          <TabsContent value="income">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">قائمة الدخل</CardTitle>
                  <Button variant="outline" size="sm" className="gap-1 text-xs"
                    onClick={() => incomeStatement && printReport("قائمة الدخل", `
                      <table border="1" cellpadding="6" style="width:100%;border-collapse:collapse">
                        <tr><th>البند</th><th>المبلغ</th></tr>
                        <tr><td>الإيرادات</td><td>${formatCurrency(incomeStatement.revenue || 0)}</td></tr>
                        <tr><td>تكلفة المبيعات</td><td>${formatCurrency(incomeStatement.cogs || 0)}</td></tr>
                        <tr><td>إجمالي الربح</td><td>${formatCurrency(incomeStatement.grossProfit || 0)}</td></tr>
                        <tr><td>المصروفات</td><td>${formatCurrency(incomeStatement.expenses || 0)}</td></tr>
                        <tr><td>صافي الربح</td><td>${formatCurrency(incomeStatement.netProfit || 0)}</td></tr>
                      </table>
                    `)}>
                    <Printer className="w-3 h-3" /> طباعة
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {incomeStatement ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="bg-green-50 dark:bg-green-950/30 rounded-lg p-3 border border-green-200 dark:border-green-800">
                        <p className="text-xs text-muted-foreground">الإيرادات</p>
                        <p className="text-lg font-bold text-green-700">{formatCurrency(incomeStatement.revenue || 0)}</p>
                      </div>
                      <div className="bg-orange-50 dark:bg-orange-950/30 rounded-lg p-3 border border-orange-200 dark:border-orange-800">
                        <p className="text-xs text-muted-foreground">تكلفة المبيعات</p>
                        <p className="text-lg font-bold text-orange-700">{formatCurrency(incomeStatement.cogs || 0)}</p>
                      </div>
                      <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
                        <p className="text-xs text-muted-foreground">إجمالي الربح</p>
                        <p className="text-lg font-bold text-blue-700">{formatCurrency(incomeStatement.grossProfit || 0)}</p>
                      </div>
                      <div className={cn("rounded-lg p-3 border", (incomeStatement.netProfit || 0) >= 0 ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800" : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800")}>
                        <p className="text-xs text-muted-foreground">صافي الربح</p>
                        <p className={cn("text-lg font-bold", (incomeStatement.netProfit || 0) >= 0 ? "text-emerald-700" : "text-red-700")}>
                          {formatCurrency(incomeStatement.netProfit || 0)}
                        </p>
                      </div>
                    </div>
                    <div className="border rounded-lg overflow-hidden">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="text-right">البند</TableHead>
                            <TableHead className="text-right">المبلغ</TableHead>
                            <TableHead className="text-right">النسبة</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(incomeStatement.revenueAccounts || []).map((a: any, i: number) => (
                            <TableRow key={i} className="hover:bg-muted/30">
                              <TableCell className="text-sm">{a.nameAr}</TableCell>
                              <TableCell className="text-sm font-medium text-green-600">{formatCurrency(Number(a.amount))}</TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {incomeStatement.revenue > 0 ? ((Number(a.amount) / incomeStatement.revenue) * 100).toFixed(1) + "%" : "-"}
                              </TableCell>
                            </TableRow>
                          ))}
                          {(incomeStatement.expenseAccounts || []).map((a: any, i: number) => (
                            <TableRow key={i} className="hover:bg-muted/30">
                              <TableCell className="text-sm">{a.nameAr}</TableCell>
                              <TableCell className="text-sm font-medium text-red-600">({formatCurrency(Number(a.amount))})</TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {incomeStatement.revenue > 0 ? ((Number(a.amount) / incomeStatement.revenue) * 100).toFixed(1) + "%" : "-"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <TrendingUp className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>جاري تحميل قائمة الدخل...</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Balance Sheet ── */}
          <TabsContent value="balance">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">الميزانية العمومية</CardTitle>
                  <Button variant="outline" size="sm" className="gap-1 text-xs"
                    onClick={() => balanceSheet && printReport("الميزانية العمومية", `
                      <table border="1" cellpadding="6" style="width:100%;border-collapse:collapse">
                        <tr><th>البند</th><th>المبلغ</th></tr>
                        <tr><td>إجمالي الأصول</td><td>${formatCurrency(balanceSheet.totalAssets || 0)}</td></tr>
                        <tr><td>إجمالي الخصوم</td><td>${formatCurrency(balanceSheet.totalLiabilities || 0)}</td></tr>
                        <tr><td>حقوق الملكية</td><td>${formatCurrency(balanceSheet.totalEquity || 0)}</td></tr>
                      </table>
                    `)}>
                    <Printer className="w-3 h-3" /> طباعة
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {balanceSheet ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800 text-center">
                        <p className="text-xs text-muted-foreground">إجمالي الأصول</p>
                        <p className="text-lg font-bold text-blue-700">{formatCurrency(balanceSheet.totalAssets || 0)}</p>
                      </div>
                      <div className="bg-red-50 dark:bg-red-950/30 rounded-lg p-3 border border-red-200 dark:border-red-800 text-center">
                        <p className="text-xs text-muted-foreground">إجمالي الخصوم</p>
                        <p className="text-lg font-bold text-red-700">{formatCurrency(balanceSheet.totalLiabilities || 0)}</p>
                      </div>
                      <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3 border border-purple-200 dark:border-purple-800 text-center">
                        <p className="text-xs text-muted-foreground">حقوق الملكية</p>
                        <p className="text-lg font-bold text-purple-700">{formatCurrency(balanceSheet.totalEquity || 0)}</p>
                      </div>
                    </div>
                    {/* Balance check */}
                    <div className={cn("flex items-center gap-2 p-3 rounded-lg text-sm font-medium",
                      balanceSheet.isBalanced ? "bg-green-50 dark:bg-green-950/30 text-green-700 border border-green-200" : "bg-red-50 dark:bg-red-950/30 text-red-700 border border-red-200"
                    )}>
                      {balanceSheet.isBalanced
                        ? <><CheckCircle className="w-4 h-4" /> الميزانية متوازنة — الأصول = الخصوم + حقوق الملكية</>
                        : <><AlertTriangle className="w-4 h-4" /> تحذير: الميزانية غير متوازنة — الفرق: {formatCurrency(Math.abs((balanceSheet.totalAssets || 0) - (balanceSheet.totalLiabilities || 0) - (balanceSheet.totalEquity || 0)))}</>
                      }
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Assets */}
                      <div>
                        <h3 className="font-semibold text-sm mb-2 text-blue-700">الأصول</h3>
                        <div className="border rounded-lg overflow-hidden">
                          <Table>
                            <TableBody>
                              {(balanceSheet.assets || []).map((a: any, i: number) => (
                                <TableRow key={i}>
                                  <TableCell className="text-sm py-2">{a.nameAr}</TableCell>
                                  <TableCell className="text-sm font-medium text-blue-600 text-left py-2">{formatCurrency(Number(a.balance))}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                      {/* Liabilities + Equity */}
                      <div>
                        <h3 className="font-semibold text-sm mb-2 text-red-700">الخصوم وحقوق الملكية</h3>
                        <div className="border rounded-lg overflow-hidden">
                          <Table>
                            <TableBody>
                              {[...(balanceSheet.liabilities || []), ...(balanceSheet.equity || [])].map((a: any, i: number) => (
                                <TableRow key={i}>
                                  <TableCell className="text-sm py-2">{a.nameAr}</TableCell>
                                  <TableCell className="text-sm font-medium text-red-600 text-left py-2">{formatCurrency(Number(a.balance))}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>جاري تحميل الميزانية العمومية...</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── VAT Summary ── */}
          <TabsContent value="vat">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="text-base">ملخص ضريبة القيمة المضافة</CardTitle>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1">
                      <Label className="text-xs">من:</Label>
                      <Input type="date" value={vatDateFrom} onChange={e => setVatDateFrom(e.target.value)} className="h-8 text-xs w-36" />
                    </div>
                    <div className="flex items-center gap-1">
                      <Label className="text-xs">إلى:</Label>
                      <Input type="date" value={vatDateTo} onChange={e => setVatDateTo(e.target.value)} className="h-8 text-xs w-36" />
                    </div>
                    <Button variant="outline" size="sm" className="gap-1 text-xs"
                      onClick={() => vatSummary && printReport("ملخص ضريبة القيمة المضافة", `
                        <table border="1" cellpadding="6" style="width:100%;border-collapse:collapse">
                          <tr><th>البند</th><th>الوعاء</th><th>الضريبة</th></tr>
                          <tr><td>ضريبة المبيعات (مخرجات)</td><td>${formatCurrency(vatSummary.salesBase || 0)}</td><td>${formatCurrency(vatSummary.salesVAT || 0)}</td></tr>
                          <tr><td>ضريبة المشتريات (مدخلات)</td><td>${formatCurrency(vatSummary.purchasesBase || 0)}</td><td>${formatCurrency(vatSummary.purchasesVAT || 0)}</td></tr>
                          <tr><td>صافي الضريبة المستحقة</td><td>-</td><td>${formatCurrency(vatSummary.netVAT || 0)}</td></tr>
                        </table>
                      `)}>
                      <Printer className="w-3 h-3" /> طباعة
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {vatSummary ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="bg-green-50 dark:bg-green-950/30 rounded-lg p-3 border border-green-200 dark:border-green-800">
                        <p className="text-xs text-muted-foreground">وعاء المبيعات</p>
                        <p className="text-base font-bold text-green-700">{formatCurrency(vatSummary.salesBase || 0)}</p>
                      </div>
                      <div className="bg-green-50 dark:bg-green-950/30 rounded-lg p-3 border border-green-200 dark:border-green-800">
                        <p className="text-xs text-muted-foreground">ضريبة المبيعات (مخرجات)</p>
                        <p className="text-base font-bold text-green-700">{formatCurrency(vatSummary.salesVAT || 0)}</p>
                      </div>
                      <div className="bg-orange-50 dark:bg-orange-950/30 rounded-lg p-3 border border-orange-200 dark:border-orange-800">
                        <p className="text-xs text-muted-foreground">وعاء المشتريات</p>
                        <p className="text-base font-bold text-orange-700">{formatCurrency(vatSummary.purchasesBase || 0)}</p>
                      </div>
                      <div className="bg-orange-50 dark:bg-orange-950/30 rounded-lg p-3 border border-orange-200 dark:border-orange-800">
                        <p className="text-xs text-muted-foreground">ضريبة المشتريات (مدخلات)</p>
                        <p className="text-base font-bold text-orange-700">{formatCurrency(vatSummary.purchasesVAT || 0)}</p>
                      </div>
                    </div>
                    <div className={cn("flex items-center justify-between p-4 rounded-lg border text-lg font-bold",
                      (vatSummary.netVAT || 0) >= 0 ? "bg-red-50 dark:bg-red-950/30 border-red-200 text-red-700" : "bg-green-50 dark:bg-green-950/30 border-green-200 text-green-700"
                    )}>
                      <span>صافي الضريبة {(vatSummary.netVAT || 0) >= 0 ? "المستحقة للهيئة" : "المستردة"}</span>
                      <span>{formatCurrency(Math.abs(vatSummary.netVAT || 0))}</span>
                    </div>
                    {/* VAT Transactions */}
                    {vatSummary.transactions?.length > 0 && (
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/50">
                              <TableHead className="text-right">التاريخ</TableHead>
                              <TableHead className="text-right">المستند</TableHead>
                              <TableHead className="text-right">الوعاء</TableHead>
                              <TableHead className="text-right">الضريبة</TableHead>
                              <TableHead className="text-right">النوع</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {vatSummary.transactions.slice(0, 50).map((t: any, i: number) => (
                              <TableRow key={i} className="hover:bg-muted/30">
                                <TableCell className="text-sm">{new Date(t.date).toLocaleDateString("ar-SA")}</TableCell>
                                <TableCell className="font-mono text-sm text-primary">{t.reference}</TableCell>
                                <TableCell className="text-sm">{formatCurrency(Number(t.base))}</TableCell>
                                <TableCell className={cn("text-sm font-medium", t.type === "output" ? "text-green-600" : "text-orange-600")}>
                                  {formatCurrency(Number(t.vat))}
                                </TableCell>
                                <TableCell>
                                  <Badge variant={t.type === "output" ? "default" : "secondary"} className="text-xs">
                                    {t.type === "output" ? "مخرجات" : "مدخلات"}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <DollarSign className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>جاري تحميل ملخص الضريبة...</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Accounting Periods ── */}
          <TabsContent value="periods">
            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-base">الفترات المحاسبية</CardTitle>
                <Button size="sm" onClick={() => setShowPeriodForm(true)} className="gap-1 text-xs">
                  <Plus className="w-3 h-3" /> فترة جديدة
                </Button>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الفترة</TableHead>
                      <TableHead className="text-right">من</TableHead>
                      <TableHead className="text-right">إلى</TableHead>
                      <TableHead className="text-right">السنة المالية</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                      <TableHead className="text-right">إجراءات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(periods as any[])?.map((p: any) => (
                      <TableRow key={p.id} className="hover:bg-muted/30">
                        <TableCell className="font-medium text-sm">{p.name}</TableCell>
                        <TableCell className="text-sm">{new Date(p.startDate).toLocaleDateString("ar-SA")}</TableCell>
                        <TableCell className="text-sm">{new Date(p.endDate).toLocaleDateString("ar-SA")}</TableCell>
                        <TableCell className="text-sm">{p.fiscalYear}</TableCell>
                        <TableCell>{periodStatusBadge(p.status)}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {p.status === "open" && (
                              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                                onClick={() => closePeriodMutation.mutate(p.id)}>
                                <Lock className="w-3 h-3" /> إغلاق
                              </Button>
                            )}
                            {p.status === "closed" && (
                              <>
                                <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                                  onClick={() => reopenPeriodMutation.mutate(p.id)}>
                                  <Unlock className="w-3 h-3" /> إعادة فتح
                                </Button>
                                <Button size="sm" variant="destructive" className="h-7 text-xs gap-1"
                                  onClick={() => { if (confirm("قفل الفترة نهائياً؟ لا يمكن التراجع!")) lockPeriodMutation.mutate(p.id); }}>
                                  <Lock className="w-3 h-3" /> قفل نهائي
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {(!periods || (periods as any[]).length === 0) && (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                          <Calendar className="w-10 h-10 mx-auto mb-2 opacity-30" />
                          <p>لا توجد فترات محاسبية</p>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          {/* ── Cost Centers ── */}
          <TabsContent value="costcenters">
            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-base">مراكز التكلفة</CardTitle>
                <Button size="sm" onClick={() => setShowCostCenterForm(true)} className="gap-1 text-xs">
                  <Plus className="w-3 h-3" /> مركز جديد
                </Button>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الكود</TableHead>
                      <TableHead className="text-right">الاسم</TableHead>
                      <TableHead className="text-right">الوصف</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(costCenters as any[])?.map((cc: any) => (
                      <TableRow key={cc.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-sm font-medium">{cc.code}</TableCell>
                        <TableCell className="font-medium text-sm">{cc.nameAr}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{cc.description || "-"}</TableCell>
                        <TableCell>
                          <Badge variant={cc.isActive ? "default" : "secondary"} className="text-xs">
                            {cc.isActive ? "نشط" : "موقوف"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {(!costCenters || (costCenters as any[]).length === 0) && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-10 text-muted-foreground">
                          <Building2 className="w-10 h-10 mx-auto mb-2 opacity-30" />
                          <p>لا توجد مراكز تكلفة</p>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Journal Entry Form Dialog ── */}
      <Dialog open={showJournalForm} onOpenChange={setShowJournalForm}>
        <DialogContent dir="rtl" className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>قيد يومية جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmitJournal)} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>التاريخ *</Label>
                <Input type="date" {...register("date", { required: true })} />
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label>البيان *</Label>
                <Input {...register("description", { required: true })} placeholder="وصف القيد المحاسبي" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>المرجع</Label>
              <Input {...register("reference")} placeholder="رقم المرجع أو المستند" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>بنود القيد</Label>
                <Button type="button" variant="outline" size="sm"
                  onClick={() => append({ accountId: 0, description: "", debit: 0, credit: 0 })}>
                  <Plus className="w-3 h-3 ml-1" /> إضافة سطر
                </Button>
              </div>
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الحساب</TableHead>
                      <TableHead className="text-right">البيان</TableHead>
                      <TableHead className="text-right">مركز التكلفة</TableHead>
                      <TableHead className="text-right">مدين</TableHead>
                      <TableHead className="text-right">دائن</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fields.map((field, index) => (
                      <TableRow key={field.id}>
                        <TableCell className="p-1.5">
                          <Select onValueChange={v => setValue(`lines.${index}.accountId`, Number(v))}>
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="اختر الحساب" />
                            </SelectTrigger>
                            <SelectContent>
                              {accounts?.filter(a => a.level > 1).map(a => (
                                <SelectItem key={a.id} value={String(a.id)}>
                                  {a.code} - {a.nameAr}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1.5">
                          <Input {...register(`lines.${index}.description`)} className="h-8 text-xs" placeholder="البيان" />
                        </TableCell>
                        <TableCell className="p-1.5">
                          <Select onValueChange={v => setValue(`lines.${index}.costCenterId`, Number(v))}>
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="اختياري" />
                            </SelectTrigger>
                            <SelectContent>
                              {(costCenters as any[])?.filter(cc => cc.isActive).map((cc: any) => (
                                <SelectItem key={cc.id} value={String(cc.id)}>
                                  {cc.code} - {cc.nameAr}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1.5">
                          <Input type="number" step="0.01" {...register(`lines.${index}.debit`, { valueAsNumber: true })} className="h-8 text-xs text-center" />
                        </TableCell>
                        <TableCell className="p-1.5">
                          <Input type="number" step="0.01" {...register(`lines.${index}.credit`, { valueAsNumber: true })} className="h-8 text-xs text-center" />
                        </TableCell>
                        <TableCell className="p-1.5">
                          <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)} className="h-8 w-8 p-0 text-destructive">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/50 font-bold">
                      <TableCell colSpan={3} className="text-sm font-bold">الإجمالي</TableCell>
                      <TableCell className={cn("text-sm font-bold", isBalanced ? "text-green-600" : "text-red-600")}>{formatCurrency(totalDebit)}</TableCell>
                      <TableCell className={cn("text-sm font-bold", isBalanced ? "text-green-600" : "text-red-600")}>{formatCurrency(totalCredit)}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
              {!isBalanced && (
                <p className="text-red-600 text-xs flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  القيد غير متوازن — الفرق: {formatCurrency(Math.abs(totalDebit - totalCredit))}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowJournalForm(false)}>إلغاء</Button>
              <Button type="submit" disabled={!isBalanced || createJournalMutation.isPending}>حفظ القيد</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── New Account Dialog ── */}
      <Dialog open={showAccountForm} onOpenChange={setShowAccountForm}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>إنشاء حساب جديد</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>كود الحساب *</Label>
                <Input value={newAccount.code} onChange={e => setNewAccount(p => ({ ...p, code: e.target.value }))} placeholder="1001" />
              </div>
              <div className="space-y-1.5">
                <Label>النوع *</Label>
                <Select value={newAccount.type} onValueChange={v => setNewAccount(p => ({ ...p, type: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(accountTypeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>الاسم بالعربية *</Label>
              <Input value={newAccount.nameAr} onChange={e => setNewAccount(p => ({ ...p, nameAr: e.target.value }))} placeholder="اسم الحساب" />
            </div>
            <div className="space-y-1.5">
              <Label>الاسم بالإنجليزية</Label>
              <Input value={newAccount.nameEn} onChange={e => setNewAccount(p => ({ ...p, nameEn: e.target.value }))} placeholder="Account Name" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>المستوى</Label>
                <Select value={String(newAccount.level)} onValueChange={v => setNewAccount(p => ({ ...p, level: Number(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4].map(l => <SelectItem key={l} value={String(l)}>مستوى {l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>الحساب الأب</Label>
                <Select value={newAccount.parentId} onValueChange={v => setNewAccount(p => ({ ...p, parentId: v }))}>
                  <SelectTrigger><SelectValue placeholder="لا يوجد" /></SelectTrigger>
                  <SelectContent>
                    {accounts?.filter(a => a.level < newAccount.level).map(a => (
                      <SelectItem key={a.id} value={String(a.id)}>{a.code} - {a.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAccountForm(false)}>إلغاء</Button>
            <Button onClick={() => {
              if (!newAccount.code || !newAccount.nameAr) { toast.error("الكود والاسم مطلوبان"); return; }
              createAccountMutation.mutate({
                code: newAccount.code, nameAr: newAccount.nameAr, nameEn: newAccount.nameEn || undefined,
                type: newAccount.type as "asset" | "liability" | "equity" | "revenue" | "expense",
                normalBalance: (newAccount.type === "asset" || newAccount.type === "expense" ? "debit" : "credit") as "debit" | "credit",
                level: newAccount.level,
                parentId: newAccount.parentId ? Number(newAccount.parentId) : undefined,
              });
            }} disabled={createAccountMutation.isPending}>إنشاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── New Period Dialog ── */}
      <Dialog open={showPeriodForm} onOpenChange={setShowPeriodForm}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>إنشاء فترة محاسبية</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>اسم الفترة *</Label>
              <Input value={newPeriod.name} onChange={e => setNewPeriod(p => ({ ...p, name: e.target.value }))} placeholder="يناير 2025" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>تاريخ البداية *</Label>
                <Input type="date" value={newPeriod.startDate} onChange={e => setNewPeriod(p => ({ ...p, startDate: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>تاريخ النهاية *</Label>
                <Input type="date" value={newPeriod.endDate} onChange={e => setNewPeriod(p => ({ ...p, endDate: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>السنة المالية</Label>
              <Input type="number" value={newPeriod.fiscalYear} onChange={e => setNewPeriod(p => ({ ...p, fiscalYear: Number(e.target.value) }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPeriodForm(false)}>إلغاء</Button>
            <Button onClick={() => {
              if (!newPeriod.name || !newPeriod.startDate || !newPeriod.endDate) { toast.error("جميع الحقول مطلوبة"); return; }
              createPeriodMutation.mutate({
                periodName: newPeriod.name,
                periodMonth: new Date(newPeriod.startDate).getMonth() + 1,
                startDate: new Date(newPeriod.startDate),
                endDate: new Date(newPeriod.endDate),
                fiscalYear: newPeriod.fiscalYear,
              });
            }} disabled={createPeriodMutation.isPending}>إنشاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── New Cost Center Dialog ── */}
      <Dialog open={showCostCenterForm} onOpenChange={setShowCostCenterForm}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>إنشاء مركز تكلفة</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>الكود *</Label>
                <Input value={newCC.code} onChange={e => setNewCC(p => ({ ...p, code: e.target.value }))} placeholder="CC001" />
              </div>
              <div className="space-y-1.5">
                <Label>الاسم بالعربية *</Label>
                <Input value={newCC.nameAr} onChange={e => setNewCC(p => ({ ...p, nameAr: e.target.value }))} placeholder="قسم المبيعات" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>الاسم بالإنجليزية</Label>
              <Input value={newCC.nameEn} onChange={e => setNewCC(p => ({ ...p, nameEn: e.target.value }))} placeholder="Sales Department" />
            </div>
            <div className="space-y-1.5">
              <Label>الوصف</Label>
              <Input value={newCC.description} onChange={e => setNewCC(p => ({ ...p, description: e.target.value }))} placeholder="وصف مختصر" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCostCenterForm(false)}>إلغاء</Button>
            <Button onClick={() => {
              if (!newCC.code || !newCC.nameAr) { toast.error("الكود والاسم مطلوبان"); return; }
              createCostCenterMutation.mutate({
                code: newCC.code, nameAr: newCC.nameAr,
                nameEn: newCC.nameEn || undefined,
                notes: newCC.description || undefined,
              });
            }} disabled={createCostCenterMutation.isPending}>إنشاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
