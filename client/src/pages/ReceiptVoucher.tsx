import { useState, useEffect } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plus, Search, Receipt, DollarSign, AlertTriangle, CheckCircle2, Trash2, Info, RotateCcw } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}
function formatDate(d: any) {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("ar-SA");
}

interface PaymentLine {
  method: "cash" | "bank" | "card" | "cheque" | "transfer";
  amount: number;
  reference?: string;
}

interface ManualAlloc {
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  remainingAmount: number;
  allocatedAmount: number;
}

export default function ReceiptVoucher() {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Form state
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [paymentLines, setPaymentLines] = useState<PaymentLine[]>([
    { method: "cash", amount: 0, reference: "" }
  ]);
  const [manualAllocs, setManualAllocs] = useState<ManualAlloc[]>([]);
  const [supervisorPin, setSupervisorPin] = useState("");
  const [showPinField, setShowPinField] = useState(false);
  // Reversal state
  const [reverseId, setReverseId] = useState<number | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [showReverseDialog, setShowReverseDialog] = useState(false);

  // Queries
  const { data: paymentsData, isLoading, refetch } = trpc.payments.list.useQuery({
    type: "customer_receipt", page, limit: 50
  });
  const { data: customers } = trpc.customers.list.useQuery({ search: customerSearch, limit: 20 });
  const { data: outstanding } = trpc.payments.getCustomerOutstanding.useQuery(
    customerId ?? 0, { enabled: !!customerId }
  );
  const { data: unpaidInvoices } = trpc.payments.getUnpaidInvoices.useQuery(
    { partyType: "customer", partyId: customerId ?? 0 },
    { enabled: !!customerId && !autoAllocate }
  );

  const reverseMutation = trpc.reversals.reversePayment.useMutation({
    onSuccess: () => {
      toast.success("تم عكس السند بنجاح وتصفير التسويات المرتبطة");
      setShowReverseDialog(false);
      setReverseId(null);
      setReverseReason("");
      refetch();
    },
    onError: (e: any) => toast.error(`خطأ في العكس: ${e.message}`),
  });
  const createMutation = trpc.payments.create.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إنشاء سند القبض ${data.paymentNumber} بنجاح`);
      if (data.creditBalance > 0) {
        toast.info(`رصيد دائن متبقٍ: ${formatCurrency(data.creditBalance)} ريال`);
      }
      setShowForm(false);
      resetForm();
      refetch();
    },
    onError: (e: any) => {
      if (e.message?.includes("رمز المشرف") || e.message?.includes("محظور")) {
        setShowPinField(true);
      }
      toast.error(`خطأ: ${e.message}`);
    },
  });

  const totalPayment = paymentLines.reduce((s, l) => s + (l.amount || 0), 0);
  const totalAllocated = manualAllocs.reduce((s, a) => s + (a.allocatedAmount || 0), 0);

  // When unpaid invoices load, initialize manual allocs
  useEffect(() => {
    if (unpaidInvoices && !autoAllocate) {
      setManualAllocs(unpaidInvoices.map((inv: any) => ({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        totalAmount: Number(inv.totalAmount),
        remainingAmount: Number(inv.remainingAmount),
        allocatedAmount: 0,
      })));
    }
  }, [unpaidInvoices, autoAllocate]);

  const resetForm = () => {
    setCustomerId(null);
    setCustomerSearch("");
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setNotes("");
    setAutoAllocate(true);
    setPaymentLines([{ method: "cash", amount: 0, reference: "" }]);
    setManualAllocs([]);
    setSupervisorPin("");
    setShowPinField(false);
  };

  const addPaymentLine = () => {
    setPaymentLines(prev => [...prev, { method: "cash", amount: 0, reference: "" }]);
  };

  const removePaymentLine = (i: number) => {
    setPaymentLines(prev => prev.filter((_, idx) => idx !== i));
  };

  const updatePaymentLine = (i: number, field: keyof PaymentLine, value: any) => {
    setPaymentLines(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: value } : l));
  };

  const updateAllocAmount = (invoiceId: number, amount: number) => {
    setManualAllocs(prev => prev.map(a =>
      a.invoiceId === invoiceId ? { ...a, allocatedAmount: Math.min(amount, a.remainingAmount) } : a
    ));
  };

  // Auto-fill allocations from FIFO simulation
  const autoFillAllocations = () => {
    if (!unpaidInvoices) return;
    let remaining = totalPayment;
    setManualAllocs(prev => prev.map(a => {
      const alloc = Math.min(a.remainingAmount, remaining);
      remaining -= alloc;
      return { ...a, allocatedAmount: alloc };
    }));
  };

  const handleSubmit = () => {
    if (!customerId) { toast.error("يرجى اختيار العميل"); return; }
    if (totalPayment <= 0) { toast.error("يرجى إدخال مبلغ الدفع"); return; }

    const primaryMethod = paymentLines[0]?.method || "cash";
    const multiPayments = paymentLines.length > 1 ? paymentLines : undefined;

    createMutation.mutate({
      type: "customer_receipt",
      partyType: "customer",
      partyId: customerId,
      amount: totalPayment,
      paymentMethod: primaryMethod,
      paymentDate: new Date(paymentDate),
      notes: notes || undefined,
      autoAllocate,
      multiPayments,
      allocations: !autoAllocate && manualAllocs.length > 0
        ? manualAllocs.filter(a => a.allocatedAmount > 0).map(a => ({
            invoiceType: "sales" as const,
            invoiceId: a.invoiceId,
            allocatedAmount: a.allocatedAmount,
          }))
        : undefined,
      supervisorPin: supervisorPin || undefined,
    });
  };

  const methodLabels: Record<string, string> = {
    cash: "نقد", bank: "تحويل بنكي", card: "بطاقة", cheque: "شيك", transfer: "حوالة"
  };

  return (
    <ERPLayout title="سندات القبض">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="سندات القبض"
          subtitle="تحصيل مستحقات العملاء"
          onNew={() => { resetForm(); setShowForm(true); }}
          newLabel="سند قبض جديد"
          onPrint={() => window.print()}
          onSearch={() => {}}
        />

        {/* Search */}
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="بحث..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" />
        </div>

        {/* Payments Table */}
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-right">رقم السند</TableHead>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">العميل</TableHead>
                  <TableHead className="text-right">المبلغ</TableHead>
                  <TableHead className="text-right">طريقة الدفع</TableHead>
                  <TableHead className="text-right">رصيد دائن</TableHead>
                  <TableHead className="text-right">الحالة</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>{[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                  ))
                ) : paymentsData?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Receipt className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا توجد سندات قبض</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  paymentsData?.data.filter(p =>
                    !search || p.partyName?.includes(search) || p.paymentNumber?.includes(search)
                  ).map((p: any) => (
                    <TableRow key={p.id} className="hover:bg-muted/30">
                      <TableCell className="font-mono text-sm font-medium text-primary">{p.paymentNumber}</TableCell>
                      <TableCell className="text-sm">{formatDate(p.paymentDate)}</TableCell>
                      <TableCell className="text-sm font-medium">{p.partyName || "-"}</TableCell>
                      <TableCell className="text-sm font-bold text-green-600">{formatCurrency(Number(p.amount))}</TableCell>
                      <TableCell className="text-sm">{methodLabels[p.paymentMethod] || p.paymentMethod}</TableCell>
                      <TableCell className="text-sm">
                        {Number(p.creditBalance) > 0
                          ? <span className="text-green-600 font-medium">{formatCurrency(Number(p.creditBalance))}</span>
                          : <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        <Badge className="bg-green-100 text-green-700 text-xs">
                          <CheckCircle2 className="w-3 h-3 mr-1" />مرحَّل
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                          onClick={() => { setReverseId(p.id); setShowReverseDialog(true); }}
                          title="عكس السند"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>

      {/* Receipt Voucher Form */}
      <Dialog open={showForm} onOpenChange={v => { if (!v) { setShowForm(false); resetForm(); } }}>
        <DialogContent dir="rtl" className="max-w-3xl max-h-[95vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="w-5 h-5" />
              سند قبض جديد
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            {/* Customer Selection */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">اختيار العميل *</Label>
              <div className="relative">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="بحث عن العميل..."
                  value={customerSearch}
                  onChange={e => { setCustomerSearch(e.target.value); setCustomerId(null); }}
                  className="pr-9"
                />
              </div>
              {customerSearch && !customerId && customers?.data && customers.data.length > 0 && (
                <div className="border rounded-md shadow-sm max-h-40 overflow-y-auto bg-background">
                  {customers.data.map((c: any) => (
                    <button
                      key={c.id}
                      className="w-full text-right px-3 py-2 hover:bg-muted/50 flex items-center justify-between text-sm"
                      onClick={() => { setCustomerId(c.id); setCustomerSearch(c.nameAr); }}
                    >
                      <span className="font-medium">{c.nameAr}</span>
                      <span className="text-muted-foreground text-xs">{c.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Outstanding Balance */}
            {customerId && outstanding && (
              <div className="grid grid-cols-3 gap-3">
                <Card className="bg-orange-50 border-orange-200">
                  <CardContent className="p-3">
                    <p className="text-xs text-orange-600">إجمالي المستحق</p>
                    <p className="text-lg font-bold text-orange-700">{formatCurrency(outstanding.totalOutstanding)}</p>
                    <p className="text-xs text-orange-500">{outstanding.unpaidCount} فاتورة غير مسددة</p>
                  </CardContent>
                </Card>
                <Card className="bg-green-50 border-green-200">
                  <CardContent className="p-3">
                    <p className="text-xs text-green-600">رصيد دائن سابق</p>
                    <p className="text-lg font-bold text-green-700">{formatCurrency(outstanding.creditBalance)}</p>
                  </CardContent>
                </Card>
                <Card className="bg-blue-50 border-blue-200">
                  <CardContent className="p-3">
                    <p className="text-xs text-blue-600">حد الائتمان</p>
                    <p className="text-lg font-bold text-blue-700">{formatCurrency(outstanding.creditLimit)}</p>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Payment Date */}
            <div>
              <Label className="text-sm">تاريخ السند</Label>
              <Input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} className="w-48" />
            </div>

            {/* Payment Lines (Multi-payment) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">طرق الدفع</Label>
                <Button type="button" variant="outline" size="sm" onClick={addPaymentLine} className="gap-1">
                  <Plus className="w-3 h-3" />
                  إضافة طريقة دفع
                </Button>
              </div>
              <div className="space-y-2">
                {paymentLines.map((line, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <Select value={line.method} onValueChange={v => updatePaymentLine(i, "method", v)}>
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">نقد</SelectItem>
                        <SelectItem value="bank">تحويل بنكي</SelectItem>
                        <SelectItem value="card">بطاقة</SelectItem>
                        <SelectItem value="cheque">شيك</SelectItem>
                        <SelectItem value="transfer">حوالة</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="المبلغ"
                      value={line.amount || ""}
                      onChange={e => updatePaymentLine(i, "amount", parseFloat(e.target.value) || 0)}
                      className="w-36"
                    />
                    <Input
                      placeholder="مرجع (اختياري)"
                      value={line.reference || ""}
                      onChange={e => updatePaymentLine(i, "reference", e.target.value)}
                      className="flex-1"
                    />
                    {paymentLines.length > 1 && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => removePaymentLine(i)}>
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-between items-center bg-muted/30 rounded p-2">
                <span className="text-sm font-medium">إجمالي المبلغ:</span>
                <span className="text-lg font-bold text-green-600">{formatCurrency(totalPayment)}</span>
              </div>
            </div>

            <Separator />

            {/* Allocation Mode */}
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                <div>
                  <p className="text-sm font-medium">توزيع تلقائي (FIFO)</p>
                  <p className="text-xs text-muted-foreground">يوزع المبلغ على أقدم الفواتير أولاً</p>
                </div>
                <Switch checked={autoAllocate} onCheckedChange={setAutoAllocate} />
              </div>

              {!autoAllocate && unpaidInvoices && unpaidInvoices.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold">توزيع يدوي على الفواتير</Label>
                    <Button type="button" variant="outline" size="sm" onClick={autoFillAllocations}>
                      تعبئة تلقائية (FIFO)
                    </Button>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="text-right">الفاتورة</TableHead>
                        <TableHead className="text-right">التاريخ</TableHead>
                        <TableHead className="text-right">المتبقي</TableHead>
                        <TableHead className="text-right">المخصص</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {manualAllocs.map(a => (
                        <TableRow key={a.invoiceId}>
                          <TableCell className="font-mono text-sm text-primary">{a.invoiceNumber}</TableCell>
                          <TableCell className="text-sm">{formatDate(a.invoiceDate)}</TableCell>
                          <TableCell className="text-sm font-medium text-orange-600">{formatCurrency(a.remainingAmount)}</TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              max={a.remainingAmount}
                              step="0.01"
                              value={a.allocatedAmount || ""}
                              onChange={e => updateAllocAmount(a.invoiceId, parseFloat(e.target.value) || 0)}
                              className="w-28 text-sm"
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <div className="flex justify-between text-sm p-2 bg-muted/30 rounded">
                    <span>إجمالي المخصص: <strong className="text-green-600">{formatCurrency(totalAllocated)}</strong></span>
                    <span>رصيد دائن متوقع: <strong className={cn(totalPayment - totalAllocated > 0 ? "text-green-600" : "text-muted-foreground")}>{formatCurrency(Math.max(0, totalPayment - totalAllocated))}</strong></span>
                  </div>
                  {totalAllocated > totalPayment + 0.001 && (
                    <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 border border-red-200 rounded p-2">
                      <AlertTriangle className="w-4 h-4" />
                      إجمالي التخصيص يتجاوز مبلغ السند!
                    </div>
                  )}
                </div>
              )}

              {autoAllocate && outstanding && outstanding.totalOutstanding > 0 && totalPayment > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded p-3 text-sm">
                  <div className="flex items-start gap-2">
                    <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-medium text-blue-700">توزيع FIFO التلقائي:</p>
                      <p className="text-blue-600">سيتم توزيع {formatCurrency(totalPayment)} على أقدم الفواتير أولاً.</p>
                      {totalPayment > outstanding.totalOutstanding && (
                        <p className="text-green-600 font-medium mt-1">
                          رصيد دائن متوقع: {formatCurrency(totalPayment - outstanding.totalOutstanding)} ريال
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <Label className="text-sm">ملاحظات</Label>
              <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="ملاحظات السند..." />
            </div>

            {/* Supervisor PIN (if needed) */}
            {showPinField && (
              <div className="bg-yellow-50 border border-yellow-200 rounded p-3">
                <Label className="text-sm text-yellow-700">رمز المشرف (مطلوب)</Label>
                <Input
                  type="password"
                  value={supervisorPin}
                  onChange={e => setSupervisorPin(e.target.value)}
                  placeholder="أدخل رمز المشرف"
                  className="mt-1"
                />
              </div>
            )}

            {/* Submit */}
            <div className="flex gap-2 pt-2 border-t">
              <Button
                onClick={handleSubmit}
                disabled={createMutation.isPending || !customerId || totalPayment <= 0}
                className="flex-1"
              >
                {createMutation.isPending ? "جاري الحفظ..." : `ترحيل سند القبض — ${formatCurrency(totalPayment)} ريال`}
              </Button>
              <Button variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>إلغاء</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {/* Reverse Dialog */}
      <AlertDialog open={showReverseDialog} onOpenChange={setShowReverseDialog}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600">
              <RotateCcw className="h-5 w-5" />
              عكس سند القبض
            </AlertDialogTitle>
            <AlertDialogDescription>
              سيتم عكس السند وإلغاء جميع التسويات المرتبطة به. هذا الإجراء لا يمكن التراجع عنه.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-2">
            <Label className="text-sm">سبب العكس *</Label>
            <Input
              value={reverseReason}
              onChange={e => setReverseReason(e.target.value)}
              placeholder="أدخل سبب العكس..."
              className="mt-1"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => {
                if (!reverseReason.trim()) { toast.error("سبب العكس مطلوب"); return; }
                if (reverseId) reverseMutation.mutate({ paymentId: reverseId, reason: reverseReason });
              }}
              disabled={reverseMutation.isPending}
            >
              {reverseMutation.isPending ? "جاري العكس..." : "تأكيد العكس"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ERPLayout>
  );
}
