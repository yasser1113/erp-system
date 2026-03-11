/**
 * Go-Live Initialization Wizard
 * 4 Steps:
 * 1. Configure & Clean Database
 * 2. Enter Opening Balances (AR/AP/Inventory/Cash/Bank)
 * 3. Review & Validate
 * 4. Activate
 */
import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import ERPLayout from "@/components/ERPLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  CheckCircle2, AlertTriangle, XCircle, Trash2, Plus, RefreshCw,
  Database, Scale, Users, Package, Banknote, Building2, Lock,
  Rocket, ChevronRight, ChevronLeft, Info, Eye, FileText
} from "lucide-react";

const STEPS = [
  { id: 1, title: "الإعداد والتنظيف", icon: Database, desc: "تهيئة النظام وحذف البيانات التجريبية" },
  { id: 2, title: "الأرصدة الافتتاحية", icon: Scale, desc: "إدخال أرصدة العملاء والموردين والمخزون والنقدية" },
  { id: 3, title: "المراجعة والتحقق", icon: Eye, desc: "التحقق من توازن الأرصدة وصحة البيانات" },
  { id: 4, title: "التفعيل", icon: Rocket, desc: "تفعيل النظام وإغلاق الفترات السابقة" },
];

const ENTRY_TYPE_LABELS: Record<string, string> = {
  customer_ar: "ذمم مدينة (عميل)",
  supplier_ap: "ذمم دائنة (مورد)",
  inventory: "مخزون",
  cash: "نقدية",
  bank: "بنك",
  account: "حساب آخر",
};

const ENTRY_TYPE_ICONS: Record<string, React.ReactNode> = {
  customer_ar: <Users className="w-4 h-4" />,
  supplier_ap: <Building2 className="w-4 h-4" />,
  inventory: <Package className="w-4 h-4" />,
  cash: <Banknote className="w-4 h-4" />,
  bank: <Banknote className="w-4 h-4" />,
  account: <FileText className="w-4 h-4" />,
};

export default function GoLive() {
  const [currentStep, setCurrentStep] = useState(1);
  const [showCleanConfirm, setShowCleanConfirm] = useState(false);
  const [cleanConfirmText, setCleanConfirmText] = useState("");
  const [showAddEntry, setShowAddEntry] = useState(false);
  const [entryForm, setEntryForm] = useState({
    entryType: "customer_ar" as string,
    customerId: "",
    customerName: "",
    supplierId: "",
    supplierName: "",
    productId: "",
    productName: "",
    warehouseId: "",
    quantity: "",
    unitCost: "",
    accountId: "",
    accountName: "",
    amount: "",
    referenceNo: "",
    notes: "",
  });

  // Config form
  const [configForm, setConfigForm] = useState({
    goLiveDate: new Date().toISOString().split("T")[0],
    fiscalYearStart: `${new Date().getFullYear()}-01-01`,
    companyName: "",
    vatNumber: "",
    notes: "",
  });

  // Queries
  const statusQ = trpc.goLive.getStatus.useQuery(undefined, { refetchInterval: 5000 });
  const config = statusQ.data?.config;
  const goLiveId = config?.id;

  const entriesQ = trpc.goLive.getOpeningEntries.useQuery(
    { goLiveId: goLiveId! },
    { enabled: !!goLiveId }
  );
  const validationQ = trpc.goLive.validateBalance.useQuery(
    { goLiveId: goLiveId! },
    { enabled: !!goLiveId }
  );
  const trialBalanceQ = trpc.goLive.getTrialBalance.useQuery(undefined, { enabled: currentStep === 3 });
  const reconciliationQ = trpc.goLive.getReconciliation.useQuery(undefined, { enabled: currentStep === 3 });

  // Mutations
  const initMutation = trpc.goLive.initialize.useMutation({
    onSuccess: () => { statusQ.refetch(); toast.success("تم حفظ إعدادات Go-Live"); },
    onError: (e) => toast.error(e.message),
  });
  const cleanMutation = trpc.goLive.cleanDatabase.useMutation({
    onSuccess: (data) => {
      setShowCleanConfirm(false);
      statusQ.refetch();
      toast.success(`تم حذف ${Object.values(data.deleted).reduce((a: number, b: unknown) => a + (b as number), 0)} سجل`);
    },
    onError: (e) => toast.error(e.message),
  });
  const addEntryMutation = trpc.goLive.addOpeningEntry.useMutation({
    onSuccess: () => {
      setShowAddEntry(false);
      entriesQ.refetch();
      validationQ.refetch();
      toast.success("تم إضافة رصيد افتتاحي");
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteEntryMutation = trpc.goLive.deleteOpeningEntry.useMutation({
    onSuccess: () => { entriesQ.refetch(); validationQ.refetch(); },
    onError: (e) => toast.error(e.message),
  });
  const postMutation = trpc.goLive.postOpeningBalances.useMutation({
    onSuccess: (data) => {
      entriesQ.refetch();
      validationQ.refetch();
      trialBalanceQ.refetch();
      reconciliationQ.refetch();
      toast.success(`تم ترحيل ${data.posted} قيد افتتاحي`);
    },
    onError: (e) => toast.error(e.message),
  });
  const lockMutation = trpc.goLive.lockPeriods.useMutation({
    onSuccess: (data) => toast.success(`تم إغلاق ${data.lockedPeriods} فترة محاسبية`),
    onError: (e) => toast.error(e.message),
  });
  const activateMutation = trpc.goLive.activate.useMutation({
    onSuccess: () => {
      statusQ.refetch();
      toast.success("🎉 النظام جاهز للإنتاج!");
    },
    onError: (e) => toast.error(e.message),
  });

  const handleInitialize = () => {
    if (!configForm.companyName) {
      toast.error("اسم الشركة مطلوب");
      return;
    }
    initMutation.mutate(configForm);
  };

  const handleClean = () => {
    if (!goLiveId) return;
    cleanMutation.mutate({ goLiveId, confirmPhrase: cleanConfirmText });
  };

  const handleAddEntry = () => {
    if (!goLiveId) return;
    const amount = parseFloat(entryForm.amount);
    if (!amount || amount <= 0) {
      toast.error("المبلغ يجب أن يكون أكبر من صفر");
      return;
    }
    addEntryMutation.mutate({
      goLiveId,
      entryType: entryForm.entryType as any,
      customerId: entryForm.customerId ? parseInt(entryForm.customerId) : undefined,
      customerName: entryForm.customerName || undefined,
      supplierId: entryForm.supplierId ? parseInt(entryForm.supplierId) : undefined,
      supplierName: entryForm.supplierName || undefined,
      productId: entryForm.productId ? parseInt(entryForm.productId) : undefined,
      productName: entryForm.productName || undefined,
      warehouseId: entryForm.warehouseId ? parseInt(entryForm.warehouseId) : undefined,
      quantity: entryForm.quantity ? parseFloat(entryForm.quantity) : undefined,
      unitCost: entryForm.unitCost ? parseFloat(entryForm.unitCost) : undefined,
      accountId: entryForm.accountId ? parseInt(entryForm.accountId) : undefined,
      accountName: entryForm.accountName || undefined,
      amount,
      referenceNo: entryForm.referenceNo || undefined,
      notes: entryForm.notes || undefined,
    });
  };

  const fmt = (n: number) => n.toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isCompleted = config?.status === "completed";

  return (
    <ERPLayout>
      <div className="p-6 max-w-6xl mx-auto" dir="rtl">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Rocket className="w-8 h-8 text-primary" />
            <h1 className="text-2xl font-bold">تهيئة الانطلاق للإنتاج (Go-Live)</h1>
            {isCompleted && <Badge className="bg-green-500">مُفعَّل ✓</Badge>}
          </div>
          <p className="text-muted-foreground">
            تنظيف البيانات التجريبية، إدخال الأرصدة الافتتاحية، والتحقق من التوازن قبل بدء التشغيل الفعلي
          </p>
        </div>

        {/* Steps Progress */}
        <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isActive = currentStep === step.id;
            const isDone = currentStep > step.id;
            return (
              <div key={step.id} className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => setCurrentStep(step.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-all ${
                    isActive ? "bg-primary text-primary-foreground border-primary" :
                    isDone ? "bg-green-50 border-green-200 text-green-700 dark:bg-green-900/20 dark:border-green-800 dark:text-green-400" :
                    "border-border text-muted-foreground hover:border-primary/50"
                  }`}
                >
                  {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  <span className="text-sm font-medium">{step.title}</span>
                </button>
                {idx < STEPS.length - 1 && <ChevronLeft className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
              </div>
            );
          })}
        </div>

        {/* Step 1: Configure & Clean */}
        {currentStep === 1 && (
          <div className="space-y-6">
            {/* Config Form */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="w-5 h-5" />
                  إعدادات الانطلاق
                </CardTitle>
                <CardDescription>حدد تاريخ الانطلاق وبيانات الشركة</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>اسم الشركة *</Label>
                  <Input
                    value={configForm.companyName}
                    onChange={(e) => setConfigForm({ ...configForm, companyName: e.target.value })}
                    placeholder="شركة المثال للتجارة"
                  />
                </div>
                <div>
                  <Label>الرقم الضريبي (VAT)</Label>
                  <Input
                    value={configForm.vatNumber}
                    onChange={(e) => setConfigForm({ ...configForm, vatNumber: e.target.value })}
                    placeholder="300000000000003"
                  />
                </div>
                <div>
                  <Label>تاريخ الانطلاق *</Label>
                  <Input
                    type="date"
                    value={configForm.goLiveDate}
                    onChange={(e) => setConfigForm({ ...configForm, goLiveDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label>بداية السنة المالية *</Label>
                  <Input
                    type="date"
                    value={configForm.fiscalYearStart}
                    onChange={(e) => setConfigForm({ ...configForm, fiscalYearStart: e.target.value })}
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>ملاحظات</Label>
                  <Textarea
                    value={configForm.notes}
                    onChange={(e) => setConfigForm({ ...configForm, notes: e.target.value })}
                    rows={2}
                  />
                </div>
                <div className="md:col-span-2">
                  <Button onClick={handleInitialize} disabled={initMutation.isPending}>
                    {initMutation.isPending ? "جاري الحفظ..." : "حفظ الإعدادات"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Data Overview */}
            {statusQ.data && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card className="border-red-200 dark:border-red-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
                      <Trash2 className="w-4 h-4" />
                      البيانات التجريبية (ستُحذف)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-1 text-sm">
                      {Object.entries(statusQ.data.dataToClean).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <span className="text-muted-foreground">{k}</span>
                          <span className={v > 0 ? "text-red-500 font-medium" : "text-muted-foreground"}>{v.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-green-200 dark:border-green-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-green-600 dark:text-green-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      البيانات الأساسية (ستُحفظ)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-1 text-sm">
                      {Object.entries(statusQ.data.masterDataToPreserve).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <span className="text-muted-foreground">{k}</span>
                          <span className="text-green-600 font-medium">{v.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Clean Button */}
            {goLiveId && (
              <Card className="border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-900/10">
                <CardContent className="pt-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-orange-500 mt-0.5 flex-shrink-0" />
                    <div className="flex-1">
                      <p className="font-medium text-orange-700 dark:text-orange-400">تنظيف قاعدة البيانات</p>
                      <p className="text-sm text-orange-600 dark:text-orange-500 mt-1">
                        سيتم حذف جميع الفواتير والقيود والمدفوعات التجريبية. هذا الإجراء لا يمكن التراجع عنه.
                        سيتم الحفاظ على: دليل الحسابات، العملاء، الموردين، الأصناف، الإعدادات.
                      </p>
                      <Button
                        variant="destructive"
                        className="mt-3"
                        onClick={() => setShowCleanConfirm(true)}
                        disabled={config?.cleanedAt != null}
                      >
                        {config?.cleanedAt ? `✓ تم التنظيف في ${new Date(config.cleanedAt).toLocaleDateString("ar-SA")}` : "تنظيف قاعدة البيانات"}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex justify-start">
              <Button onClick={() => setCurrentStep(2)} disabled={!goLiveId}>
                التالي: الأرصدة الافتتاحية
                <ChevronLeft className="w-4 h-4 mr-2" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Opening Balances */}
        {currentStep === 2 && goLiveId && (
          <div className="space-y-6">
            {/* Summary Cards */}
            {validationQ.data && (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {Object.entries(validationQ.data.summary.byType).map(([type, total]) => (
                  <Card key={type} className="text-center">
                    <CardContent className="pt-3 pb-3">
                      <div className="flex justify-center mb-1">{ENTRY_TYPE_ICONS[type]}</div>
                      <p className="text-xs text-muted-foreground">{ENTRY_TYPE_LABELS[type]}</p>
                      <p className="font-bold text-sm mt-1">{fmt(total as number)}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Balance Summary */}
            {validationQ.data && (
              <Card className={validationQ.data.isValid ? "border-green-200 dark:border-green-800" : "border-orange-200 dark:border-orange-800"}>
                <CardContent className="pt-4">
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                      <p className="text-xs text-muted-foreground">إجمالي الأصول</p>
                      <p className="text-lg font-bold text-green-600">{fmt(validationQ.data.summary.totalAssets)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">إجمالي الالتزامات</p>
                      <p className="text-lg font-bold text-red-500">{fmt(validationQ.data.summary.totalLiabilities)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">حقوق الملكية الافتتاحية</p>
                      <p className="text-lg font-bold text-primary">{fmt(validationQ.data.summary.openingEquity)}</p>
                    </div>
                  </div>
                  {validationQ.data.issues.length > 0 && (
                    <div className="mt-3 space-y-1">
                      {validationQ.data.issues.map((issue, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm text-orange-600">
                          <AlertTriangle className="w-3 h-3" />
                          {issue}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Entries Table */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Scale className="w-5 h-5" />
                  الأرصدة الافتتاحية ({entriesQ.data?.entries.length ?? 0})
                </CardTitle>
                <div className="flex gap-2">
                  {goLiveId && (entriesQ.data?.entries.filter(e => !e.isPosted).length ?? 0) > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => postMutation.mutate({ goLiveId })}
                      disabled={postMutation.isPending}
                    >
                      {postMutation.isPending ? "جاري الترحيل..." : "ترحيل الكل"}
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setShowAddEntry(true)}>
                    <Plus className="w-4 h-4 ml-1" />
                    إضافة رصيد
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {entriesQ.data?.entries.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Scale className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>لا توجد أرصدة افتتاحية. أضف الأرصدة للبدء.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="text-right py-2 px-3">النوع</th>
                          <th className="text-right py-2 px-3">الاسم / الوصف</th>
                          <th className="text-right py-2 px-3">الكمية</th>
                          <th className="text-right py-2 px-3">التكلفة</th>
                          <th className="text-left py-2 px-3">المبلغ</th>
                          <th className="text-center py-2 px-3">الحالة</th>
                          <th className="py-2 px-3"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {entriesQ.data?.entries.map((entry) => (
                          <tr key={entry.id} className="border-b hover:bg-muted/30">
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-1">
                                {ENTRY_TYPE_ICONS[entry.entryType]}
                                <span className="text-xs">{ENTRY_TYPE_LABELS[entry.entryType]}</span>
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              {entry.customerName || entry.supplierName || entry.productName || entry.accountName || "—"}
                            </td>
                            <td className="py-2 px-3 text-muted-foreground">
                              {entry.quantity ? Number(entry.quantity).toLocaleString("ar-SA") : "—"}
                            </td>
                            <td className="py-2 px-3 text-muted-foreground">
                              {entry.unitCost ? fmt(Number(entry.unitCost)) : "—"}
                            </td>
                            <td className="py-2 px-3 text-left font-medium">{fmt(Number(entry.amount))}</td>
                            <td className="py-2 px-3 text-center">
                              {entry.isPosted ? (
                                <Badge className="bg-green-500 text-xs">مُرحَّل</Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs">معلق</Badge>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              {!entry.isPosted && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-red-500 hover:text-red-700 h-6 w-6 p-0"
                                  onClick={() => deleteEntryMutation.mutate({ id: entry.id })}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setCurrentStep(1)}>
                <ChevronRight className="w-4 h-4 ml-2" />
                السابق
              </Button>
              <Button onClick={() => setCurrentStep(3)}>
                التالي: المراجعة والتحقق
                <ChevronLeft className="w-4 h-4 mr-2" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Review & Validate */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Trial Balance */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="w-4 h-4" />
                    ميزان المراجعة الافتتاحي
                    {trialBalanceQ.data?.isBalanced && (
                      <Badge className="bg-green-500 text-xs">متوازن ✓</Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {trialBalanceQ.isLoading ? (
                    <div className="text-center py-4 text-muted-foreground">جاري التحميل...</div>
                  ) : trialBalanceQ.data?.rows.length === 0 ? (
                    <div className="text-center py-4 text-muted-foreground text-sm">لا توجد قيود مرحَّلة بعد</div>
                  ) : (
                    <>
                      <div className="overflow-y-auto max-h-64">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b text-muted-foreground">
                              <th className="text-right py-1">الحساب</th>
                              <th className="text-left py-1">مدين</th>
                              <th className="text-left py-1">دائن</th>
                            </tr>
                          </thead>
                          <tbody>
                            {trialBalanceQ.data?.rows.map((row: { id: number; code: string; name: string; totalDebit: number; totalCredit: number }) => (
                              <tr key={row.id} className="border-b hover:bg-muted/20">
                                <td className="py-1">{row.code} - {row.name}</td>
                                <td className="py-1 text-left">{row.totalDebit > 0 ? fmt(row.totalDebit) : "—"}</td>
                                <td className="py-1 text-left">{row.totalCredit > 0 ? fmt(row.totalCredit) : "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t font-bold">
                              <td className="py-1">الإجمالي</td>
                              <td className="py-1 text-left text-green-600">{fmt(trialBalanceQ.data?.totalDebit ?? 0)}</td>
                              <td className="py-1 text-left text-red-500">{fmt(trialBalanceQ.data?.totalCredit ?? 0)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Reconciliation */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Scale className="w-4 h-4" />
                    مطابقة الأرصدة
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {reconciliationQ.isLoading ? (
                    <div className="text-center py-4 text-muted-foreground">جاري التحميل...</div>
                  ) : (
                    <div className="space-y-4">
                      {[
                        { label: "الذمم المدينة (AR)", data: reconciliationQ.data?.ar },
                        { label: "الذمم الدائنة (AP)", data: reconciliationQ.data?.ap },
                        { label: "المخزون", data: reconciliationQ.data?.inventory },
                      ].map(({ label, data }) => (
                        <div key={label} className={`p-3 rounded-lg border ${data?.isReconciled ? "border-green-200 bg-green-50 dark:bg-green-900/10 dark:border-green-800" : "border-orange-200 bg-orange-50 dark:bg-orange-900/10 dark:border-orange-800"}`}>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-medium">{label}</span>
                            {data?.isReconciled ? (
                              <CheckCircle2 className="w-4 h-4 text-green-500" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-orange-500" />
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                            <div>
                              <p>رصيد GL</p>
                              <p className="font-medium text-foreground">{fmt(data?.glBalance ?? 0)}</p>
                            </div>
                            <div>
                              <p>رصيد الدفتر</p>
                              <p className="font-medium text-foreground">{fmt((data as any)?.subledgerBalance ?? (data as any)?.ledgerBalance ?? 0)}</p>
                            </div>
                            <div>
                              <p>الفرق</p>
                              <p className={`font-medium ${Math.abs(data?.difference ?? 0) < 0.01 ? "text-green-600" : "text-red-500"}`}>
                                {fmt(Math.abs(data?.difference ?? 0))}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setCurrentStep(2)}>
                <ChevronRight className="w-4 h-4 ml-2" />
                السابق
              </Button>
              <Button onClick={() => setCurrentStep(4)}>
                التالي: التفعيل
                <ChevronLeft className="w-4 h-4 mr-2" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Activate */}
        {currentStep === 4 && goLiveId && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="w-5 h-5" />
                  إغلاق الفترات السابقة
                </CardTitle>
                <CardDescription>
                  إغلاق جميع الفترات المحاسبية قبل تاريخ الانطلاق لمنع أي تعديلات
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  onClick={() => lockMutation.mutate({
                    goLiveId,
                    beforeDate: config?.goLiveDate ? new Date(config.goLiveDate).toISOString().split("T")[0] : new Date().toISOString().split("T")[0]
                  })}
                  disabled={lockMutation.isPending}
                >
                  <Lock className="w-4 h-4 ml-2" />
                  {lockMutation.isPending ? "جاري الإغلاق..." : "إغلاق الفترات السابقة"}
                </Button>
              </CardContent>
            </Card>

            <Card className={isCompleted ? "border-green-300 dark:border-green-700" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Rocket className="w-5 h-5" />
                  تفعيل النظام
                </CardTitle>
                <CardDescription>
                  بعد التفعيل، سيكون النظام جاهزاً للتشغيل الفعلي. تأكد من:
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 mb-6">
                  {[
                    "تم إدخال جميع الأرصدة الافتتاحية",
                    "تم ترحيل جميع القيود الافتتاحية",
                    "ميزان المراجعة متوازن",
                    "تمت مطابقة AR/AP/Inventory",
                    "تم إغلاق الفترات السابقة",
                  ].map((item, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="w-4 h-4 text-green-500" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>

                {isCompleted ? (
                  <div className="flex items-center gap-3 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-6 h-6 text-green-500" />
                    <div>
                      <p className="font-medium text-green-700 dark:text-green-400">النظام مُفعَّل ✓</p>
                      <p className="text-sm text-green-600 dark:text-green-500">
                        تم التفعيل في {config?.activatedAt ? new Date(config.activatedAt).toLocaleString("ar-SA") : "—"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="lg"
                    className="bg-green-600 hover:bg-green-700"
                    onClick={() => activateMutation.mutate({ goLiveId })}
                    disabled={activateMutation.isPending}
                  >
                    <Rocket className="w-5 h-5 ml-2" />
                    {activateMutation.isPending ? "جاري التفعيل..." : "تفعيل النظام للإنتاج"}
                  </Button>
                )}
              </CardContent>
            </Card>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setCurrentStep(3)}>
                <ChevronRight className="w-4 h-4 ml-2" />
                السابق
              </Button>
            </div>
          </div>
        )}

        {/* Clean Confirm Dialog */}
        <Dialog open={showCleanConfirm} onOpenChange={setShowCleanConfirm}>
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="w-5 h-5" />
                تأكيد تنظيف قاعدة البيانات
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                هذا الإجراء سيحذف جميع البيانات التجريبية بشكل نهائي. لا يمكن التراجع عنه.
              </p>
              <div>
                <Label>اكتب <strong>CONFIRM_CLEAN</strong> للتأكيد</Label>
                <Input
                  value={cleanConfirmText}
                  onChange={(e) => setCleanConfirmText(e.target.value)}
                  placeholder="CONFIRM_CLEAN"
                  className="mt-1 font-mono"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCleanConfirm(false)}>إلغاء</Button>
              <Button
                variant="destructive"
                onClick={handleClean}
                disabled={cleanConfirmText !== "CONFIRM_CLEAN" || cleanMutation.isPending}
              >
                {cleanMutation.isPending ? "جاري التنظيف..." : "تنظيف الآن"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Entry Dialog */}
        <Dialog open={showAddEntry} onOpenChange={setShowAddEntry}>
          <DialogContent dir="rtl" className="max-w-lg">
            <DialogHeader>
              <DialogTitle>إضافة رصيد افتتاحي</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>نوع الرصيد</Label>
                <Select value={entryForm.entryType} onValueChange={(v) => setEntryForm({ ...entryForm, entryType: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ENTRY_TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {entryForm.entryType === "customer_ar" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>رقم العميل</Label>
                    <Input value={entryForm.customerId} onChange={(e) => setEntryForm({ ...entryForm, customerId: e.target.value })} placeholder="1" />
                  </div>
                  <div>
                    <Label>اسم العميل</Label>
                    <Input value={entryForm.customerName} onChange={(e) => setEntryForm({ ...entryForm, customerName: e.target.value })} placeholder="شركة الأمل" />
                  </div>
                </div>
              )}

              {entryForm.entryType === "supplier_ap" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>رقم المورد</Label>
                    <Input value={entryForm.supplierId} onChange={(e) => setEntryForm({ ...entryForm, supplierId: e.target.value })} placeholder="1" />
                  </div>
                  <div>
                    <Label>اسم المورد</Label>
                    <Input value={entryForm.supplierName} onChange={(e) => setEntryForm({ ...entryForm, supplierName: e.target.value })} placeholder="مورد المواد" />
                  </div>
                </div>
              )}

              {entryForm.entryType === "inventory" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>رقم الصنف</Label>
                    <Input value={entryForm.productId} onChange={(e) => setEntryForm({ ...entryForm, productId: e.target.value })} placeholder="1" />
                  </div>
                  <div>
                    <Label>اسم الصنف</Label>
                    <Input value={entryForm.productName} onChange={(e) => setEntryForm({ ...entryForm, productName: e.target.value })} placeholder="صنف أ" />
                  </div>
                  <div>
                    <Label>رقم المستودع</Label>
                    <Input value={entryForm.warehouseId} onChange={(e) => setEntryForm({ ...entryForm, warehouseId: e.target.value })} placeholder="1" />
                  </div>
                  <div>
                    <Label>الكمية</Label>
                    <Input type="number" value={entryForm.quantity} onChange={(e) => setEntryForm({ ...entryForm, quantity: e.target.value })} placeholder="100" />
                  </div>
                  <div>
                    <Label>تكلفة الوحدة</Label>
                    <Input type="number" value={entryForm.unitCost} onChange={(e) => {
                      const cost = parseFloat(e.target.value) || 0;
                      const qty = parseFloat(entryForm.quantity) || 0;
                      setEntryForm({ ...entryForm, unitCost: e.target.value, amount: String(cost * qty) });
                    }} placeholder="50.00" />
                  </div>
                  <div>
                    <Label>القيمة الإجمالية</Label>
                    <Input type="number" value={entryForm.amount} onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })} placeholder="5000.00" />
                  </div>
                </div>
              )}

              {["cash", "bank", "account"].includes(entryForm.entryType) && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>رقم الحساب</Label>
                    <Input value={entryForm.accountId} onChange={(e) => setEntryForm({ ...entryForm, accountId: e.target.value })} placeholder="101" />
                  </div>
                  <div>
                    <Label>اسم الحساب</Label>
                    <Input value={entryForm.accountName} onChange={(e) => setEntryForm({ ...entryForm, accountName: e.target.value })} placeholder="الصندوق الرئيسي" />
                  </div>
                </div>
              )}

              {entryForm.entryType !== "inventory" && (
                <div>
                  <Label>المبلغ</Label>
                  <Input type="number" value={entryForm.amount} onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })} placeholder="10000.00" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>رقم المرجع</Label>
                  <Input value={entryForm.referenceNo} onChange={(e) => setEntryForm({ ...entryForm, referenceNo: e.target.value })} placeholder="OB-001" />
                </div>
                <div>
                  <Label>ملاحظات</Label>
                  <Input value={entryForm.notes} onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })} placeholder="..." />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAddEntry(false)}>إلغاء</Button>
              <Button onClick={handleAddEntry} disabled={addEntryMutation.isPending}>
                {addEntryMutation.isPending ? "جاري الإضافة..." : "إضافة"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </ERPLayout>
  );
}
