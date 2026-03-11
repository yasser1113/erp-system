import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { ArrowRight, CreditCard, CheckCircle, AlertTriangle, Info } from "lucide-react";

function formatCurrency(v: number | string) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(Number(v));
}

export default function SupplierPayment() {
  const [, navigate] = useLocation();
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank" | "transfer">("cash");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [amount, setAmount] = useState(0);
  const [bankAccountId, setBankAccountId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [allocationMode, setAllocationMode] = useState<"auto" | "manual">("auto");
  const [manualAllocations, setManualAllocations] = useState<Record<number, number>>({});
  const [referenceNumber, setReferenceNumber] = useState("");

  const { data: suppliersData } = trpc.suppliers.list.useQuery({ limit: 200 });
  const { data: unpaidData, refetch: refetchUnpaid } = trpc.payments.getUnpaidInvoices.useQuery(
    { partyId: supplierId!, partyType: "supplier" },
    { enabled: !!supplierId }
  );
  const { data: supplierOutstanding } = trpc.payments.getSupplierOutstanding.useQuery(
    supplierId!,
    { enabled: !!supplierId }
  );

  const createMutation = trpc.payments.create.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إنشاء سند الصرف ${data.paymentNumber}`);
      navigate("/suppliers");
    },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const selectedSupplier = suppliersData?.data.find(s => s.id === supplierId);
  const unpaidInvoices = (unpaidData as any) || [];
  const totalOutstanding = supplierOutstanding?.totalOutstanding || 0;
  const creditBalance = supplierOutstanding?.creditBalance || 0;

  // Auto-fill amount with total outstanding
  useEffect(() => {
    if (totalOutstanding > 0 && amount === 0) {
      setAmount(Number(totalOutstanding));
    }
  }, [totalOutstanding]);

  // Calculate manual allocation total
  const manualTotal = Object.values(manualAllocations).reduce((s, v) => s + v, 0);
  const remainingToAllocate = amount - manualTotal;

  const handleSubmit = () => {
    if (!supplierId) { toast.error("يرجى اختيار المورد"); return; }
    if (amount <= 0) { toast.error("يرجى إدخال مبلغ صحيح"); return; }

    const allocations = allocationMode === "manual"
      ? Object.entries(manualAllocations)
          .filter(([, v]) => v > 0)
          .map(([invoiceId, allocatedAmount]) => ({ invoiceId: Number(invoiceId), allocatedAmount, invoiceType: "purchase" as const }))
      : undefined;

    createMutation.mutate({
      type: "supplier_payment",
      partyId: supplierId,
      partyType: "supplier",
      paymentMethod,
      amount,
      paymentDate: new Date(paymentDate),
      notes: notes || undefined,
      referenceNumber: referenceNumber || undefined,
      autoAllocate: allocationMode === "auto",
      allocations,
    });
  };

  return (
    <ERPLayout title="سند صرف مورد">
      <div className="p-4 lg:p-6 space-y-5" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => navigate("/suppliers")}>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-xl font-bold">سند صرف مورد</h1>
              <p className="text-muted-foreground text-sm">سداد مستحقات الموردين</p>
            </div>
          </div>
          <Button onClick={handleSubmit} disabled={createMutation.isPending} className="gap-2">
            <CheckCircle className="w-4 h-4" />
            ترحيل سند الصرف
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Payment Details */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <CreditCard className="w-4 h-4" />
                  بيانات السداد
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {/* Supplier */}
                  <div className="col-span-2 space-y-1.5">
                    <Label>المورد *</Label>
                    <Select value={supplierId?.toString() || ""} onValueChange={v => { setSupplierId(Number(v)); setAmount(0); setManualAllocations({}); }}>
                      <SelectTrigger>
                        <SelectValue placeholder="اختر المورد..." />
                      </SelectTrigger>
                      <SelectContent>
                        {suppliersData?.data.map(s => (
                          <SelectItem key={s.id} value={s.id.toString()}>
                            {s.code} — {s.nameAr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedSupplier && (
                      <div className="flex gap-2 mt-1">
                        <Badge variant="outline" className="text-xs">رصيد مستحق: {formatCurrency(totalOutstanding)}</Badge>
                        {creditBalance > 0 && <Badge className="text-xs bg-green-100 text-green-700">رصيد دائن: {formatCurrency(creditBalance)}</Badge>}
                      </div>
                    )}
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-1.5">
                    <Label>طريقة الدفع</Label>
                    <Select value={paymentMethod} onValueChange={(v: any) => setPaymentMethod(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">نقدي</SelectItem>
                        <SelectItem value="bank">بنك</SelectItem>
                        <SelectItem value="transfer">تحويل</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Payment Date */}
                  <div className="space-y-1.5">
                    <Label>تاريخ الدفع</Label>
                    <Input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} />
                  </div>

                  {/* Amount */}
                  <div className="space-y-1.5">
                    <Label>المبلغ المدفوع *</Label>
                    <Input
                      type="number" min="0" step="0.01"
                      value={amount}
                      onChange={e => setAmount(Number(e.target.value))}
                      className="text-lg font-bold"
                    />
                  </div>

                  {/* Reference */}
                  <div className="space-y-1.5">
                    <Label>رقم المرجع</Label>
                    <Input value={referenceNumber} onChange={e => setReferenceNumber(e.target.value)} placeholder="رقم الشيك أو التحويل..." />
                  </div>

                  {/* Notes */}
                  <div className="col-span-2 space-y-1.5">
                    <Label>ملاحظات</Label>
                    <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="ملاحظات اختيارية..." />
                  </div>
                </div>

                {/* Allocation Mode */}
                <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                  <div>
                    <p className="font-medium text-sm">التوزيع اليدوي</p>
                    <p className="text-xs text-muted-foreground">افتراضياً: FIFO تلقائي (الأقدم أولاً)</p>
                  </div>
                  <Switch
                    checked={allocationMode === "manual"}
                    onCheckedChange={v => setAllocationMode(v ? "manual" : "auto")}
                  />
                </div>

                {allocationMode === "auto" && (
                  <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 text-sm">
                    <Info className="w-4 h-4 flex-shrink-0" />
                    <span>سيتم توزيع المبلغ تلقائياً على الفواتير الأقدم أولاً (FIFO)</span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Manual Allocation Table */}
            {allocationMode === "manual" && unpaidInvoices.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">توزيع يدوي على الفواتير</CardTitle>
                    <div className="text-sm text-muted-foreground">
                      متبقي للتوزيع: <span className={remainingToAllocate < 0 ? "text-red-600 font-bold" : "text-green-600 font-bold"}>{formatCurrency(remainingToAllocate)}</span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="text-right">رقم الفاتورة</TableHead>
                        <TableHead className="text-right">التاريخ</TableHead>
                        <TableHead className="text-right">المبلغ الأصلي</TableHead>
                        <TableHead className="text-right">المتبقي</TableHead>
                        <TableHead className="text-right">المبلغ المخصص</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {unpaidInvoices.map((inv: any) => (
                        <TableRow key={inv.id}>
                          <TableCell className="font-medium text-sm">{inv.invoiceNumber}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{new Date(inv.invoiceDate).toLocaleDateString("ar-SA")}</TableCell>
                          <TableCell className="text-sm">{formatCurrency(inv.totalAmount)}</TableCell>
                          <TableCell className="text-sm font-medium text-red-600">{formatCurrency(inv.remainingAmount || inv.totalAmount)}</TableCell>
                          <TableCell>
                            <Input
                              type="number" min="0" step="0.01"
                              max={inv.remainingAmount || inv.totalAmount}
                              value={manualAllocations[inv.id] || ""}
                              onChange={e => setManualAllocations(prev => ({ ...prev, [inv.id]: Number(e.target.value) }))}
                              className="w-32 h-8 text-sm"
                              placeholder="0.00"
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {remainingToAllocate < 0 && (
                    <div className="p-3 bg-red-50 border-t border-red-200 text-red-700 text-sm flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      <span>إجمالي التوزيع يتجاوز المبلغ المدفوع. يرجى التصحيح.</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right: Summary */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">ملخص الحساب</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">إجمالي المستحق</span>
                  <span className="font-bold text-red-600">{formatCurrency(totalOutstanding)}</span>
                </div>
                {creditBalance > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">رصيد دائن</span>
                    <span className="font-bold text-green-600">{formatCurrency(creditBalance)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">عدد الفواتير المفتوحة</span>
                  <span className="font-medium">{unpaidInvoices.length}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-bold">
                  <span>المبلغ المدفوع</span>
                  <span className="text-primary text-lg">{formatCurrency(amount)}</span>
                </div>
                {amount > Number(totalOutstanding) && (
                  <div className="p-2 bg-amber-50 border border-amber-200 rounded text-amber-700 text-xs">
                    <strong>دفع زائد:</strong> {formatCurrency(amount - Number(totalOutstanding))} سيُضاف كرصيد دائن للمورد
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Unpaid Invoices Summary */}
            {unpaidInvoices.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-muted-foreground">الفواتير المفتوحة</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-60 overflow-y-auto">
                    {unpaidInvoices.map((inv: any) => (
                      <div key={inv.id} className="flex justify-between items-center p-3 border-b last:border-0 hover:bg-muted/30">
                        <div>
                          <p className="text-sm font-medium">{inv.invoiceNumber}</p>
                          <p className="text-xs text-muted-foreground">{new Date(inv.invoiceDate).toLocaleDateString("ar-SA")}</p>
                        </div>
                        <span className="text-sm font-bold text-red-600">{formatCurrency(inv.remainingAmount || inv.totalAmount)}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </ERPLayout>
  );
}
