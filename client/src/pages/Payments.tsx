import { useState, useRef, useCallback } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Search, DollarSign, TrendingUp, TrendingDown, CreditCard, Keyboard } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { cn } from "@/lib/utils";
import SmartSearch, { type SmartSearchResult } from "@/components/SmartSearch";
import PaymentAllocator, { type AllocationLine } from "@/components/PaymentAllocator";
import QuickAddModal, { type QuickAddType } from "@/components/QuickAddModal";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}
const methodLabels: Record<string, string> = {
  cash: "نقدي", bank_transfer: "تحويل بنكي", check: "شيك", credit_card: "بطاقة ائتمان", other: "أخرى"
};
const typeLabels: Record<string, string> = {
  customer_receipt: "قبض", supplier_payment: "صرف", expense: "مصروف"
};

export default function Payments() {
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(1);

  // Form state
  const [formType, setFormType] = useState<"customer_receipt" | "supplier_payment" | "expense">("customer_receipt");
  const [formPartyType, setFormPartyType] = useState<"customer" | "supplier">("customer");
  const [formPartyId, setFormPartyId] = useState(0);
  const [formPartyName, setFormPartyName] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formMethod, setFormMethod] = useState("cash");
  const [formDate, setFormDate] = useState(new Date().toISOString().split("T")[0]);
  const [formReference, setFormReference] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formAllocations, setFormAllocations] = useState<AllocationLine[]>([]);
  const [quickAddType, setQuickAddType] = useState<QuickAddType | null>(null);

  const partySearchRef = useRef<HTMLInputElement>(null as any);
  const amountRef = useRef<HTMLInputElement>(null as any);

  const { data: paymentsData, isLoading, refetch } = trpc.payments.list.useQuery({ page, limit: 20 });

  const createMutation = trpc.payments.create.useMutation({
    onSuccess: () => {
      toast.success("تم تسجيل الدفعة بنجاح");
      setShowForm(false);
      resetForm();
      refetch();
    },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const resetForm = () => {
    setFormType("customer_receipt");
    setFormPartyType("customer");
    setFormPartyId(0);
    setFormPartyName("");
    setFormAmount("");
    setFormMethod("cash");
    setFormDate(new Date().toISOString().split("T")[0]);
    setFormReference("");
    setFormNotes("");
    setFormAllocations([]);
  };

  const openReceipt = () => {
    resetForm();
    setFormType("customer_receipt");
    setFormPartyType("customer");
    setShowForm(true);
    setTimeout(() => partySearchRef.current?.focus(), 100);
  };

  const openPayment = () => {
    resetForm();
    setFormType("supplier_payment");
    setFormPartyType("supplier");
    setShowForm(true);
    setTimeout(() => partySearchRef.current?.focus(), 100);
  };

  const handleFormSubmit = useCallback(() => {
    if (!showForm) return;
    if (!formPartyId) { toast.error("يجب اختيار العميل أو المورد"); return; }
    const amount = parseFloat(formAmount);
    if (!amount || amount <= 0) { toast.error("يجب إدخال مبلغ صحيح"); return; }
    createMutation.mutate({
      type: formType,
      partyType: formPartyType,
      partyId: formPartyId,
      amount,
      paymentMethod: formMethod as any,
      paymentDate: new Date(formDate),
      referenceNumber: formReference || undefined,
      notes: formNotes || undefined,
      autoAllocate: formAllocations.length === 0,
      allocations: formAllocations.length > 0 ? formAllocations.map(a => ({
        invoiceId: a.invoiceId,
        invoiceType: formPartyType === "customer" ? "sales" as const : "purchase" as const,
        allocatedAmount: a.allocatedAmount,
      })) : undefined,
    });
  }, [showForm, formPartyId, formAmount, formType, formPartyType, formMethod, formDate, formReference, formNotes, formAllocations, createMutation]);

  useKeyboardShortcuts({
    onF3: () => {
      if (showForm) partySearchRef.current?.focus();
      else openReceipt();
    },
    onF6: handleFormSubmit,
    onCtrlEnter: handleFormSubmit,
    onEsc: () => { if (showForm) { setShowForm(false); resetForm(); } },
    enabled: true,
  });

  const handlePartySelect = useCallback((result: SmartSearchResult) => {
    setFormPartyId(result.id);
    setFormPartyName(result.label);
    setTimeout(() => amountRef.current?.focus(), 50);
  }, []);

  const filteredPayments = paymentsData?.data?.filter((p: any) => {
    const matchSearch = !search || p.partyName?.toLowerCase().includes(search.toLowerCase()) || p.paymentNumber?.includes(search);
    if (activeTab === "receipts") return p.type === "customer_receipt" && matchSearch;
    if (activeTab === "payments") return p.type === "supplier_payment" && matchSearch;
    return matchSearch;
  });

  const totalReceipts = paymentsData?.data?.filter((p: any) => p.type === "customer_receipt").reduce((s: number, p: any) => s + Number(p.amount), 0) || 0;
  const totalPayments = paymentsData?.data?.filter((p: any) => p.type === "supplier_payment").reduce((s: number, p: any) => s + Number(p.amount), 0) || 0;

  return (
    <ERPLayout title="المدفوعات">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="إدارة المدفوعات"
          subtitle="تسجيل وتتبع المقبوضات والمدفوعات"
          onNew={openReceipt}
          newLabel="سند قبض"
          onPrint={() => window.print()}
          extraActions={[{ label: 'سند صرف', icon: TrendingDown, onClick: openPayment, variant: 'outline', className: 'border-red-200 text-red-700 hover:bg-red-50' }]}
        />

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <Card><CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg"><TrendingUp className="w-5 h-5 text-green-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">إجمالي المقبوضات</p>
              <p className="text-lg font-bold text-green-600">{formatCurrency(totalReceipts)}</p>
            </div>
          </CardContent></Card>
          <Card><CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-lg"><TrendingDown className="w-5 h-5 text-red-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">إجمالي المدفوعات</p>
              <p className="text-lg font-bold text-red-600">{formatCurrency(totalPayments)}</p>
            </div>
          </CardContent></Card>
          <Card><CardContent className="p-4 flex items-center gap-3">
            <div className={cn("p-2 rounded-lg", totalReceipts - totalPayments >= 0 ? "bg-blue-100" : "bg-orange-100")}>
              <DollarSign className={cn("w-5 h-5", totalReceipts - totalPayments >= 0 ? "text-blue-600" : "text-orange-600")} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">الصافي</p>
              <p className={cn("text-lg font-bold", totalReceipts - totalPayments >= 0 ? "text-blue-600" : "text-orange-600")}>
                {formatCurrency(totalReceipts - totalPayments)}
              </p>
            </div>
          </CardContent></Card>
        </div>

        {/* Search + Tabs + Table */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1">
                <TabsList>
                  <TabsTrigger value="all">الكل</TabsTrigger>
                  <TabsTrigger value="receipts">المقبوضات</TabsTrigger>
                  <TabsTrigger value="payments">المدفوعات</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="relative w-48">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input placeholder="بحث..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" dir="rtl" />
              </div>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table dir="rtl">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-right">رقم الدفعة</TableHead>
                  <TableHead className="text-right">النوع</TableHead>
                  <TableHead className="text-right">الطرف</TableHead>
                  <TableHead className="text-right">المبلغ</TableHead>
                  <TableHead className="text-right">الطريقة</TableHead>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">المرجع</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>{[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                  ))
                ) : !filteredPayments?.length ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا توجد مدفوعات</p>
                    </TableCell>
                  </TableRow>
                ) : filteredPayments.map((p: any) => (
                  <TableRow key={p.id} className="hover:bg-muted/30">
                    <TableCell className="font-mono text-sm font-medium text-primary">{p.paymentNumber}</TableCell>
                    <TableCell>
                      <Badge variant={p.type === "customer_receipt" ? "default" : "destructive"} className="text-xs">
                        {typeLabels[p.type] || p.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm font-medium">{p.partyName || "-"}</TableCell>
                    <TableCell className={cn("text-sm font-bold", p.type === "customer_receipt" ? "text-green-600" : "text-red-600")}>
                      {formatCurrency(Number(p.amount))}
                    </TableCell>
                    <TableCell className="text-sm">{methodLabels[p.method] || p.method}</TableCell>
                    <TableCell className="text-sm">{new Date(p.paymentDate).toLocaleDateString("ar-SA")}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{p.reference || "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>

      {/* Payment Form Dialog */}
      <Dialog open={showForm} onOpenChange={v => { if (!v) { setShowForm(false); resetForm(); } }}>
        <DialogContent dir="rtl" className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {formType === "customer_receipt" ? <TrendingUp className="w-5 h-5 text-green-600" /> : <TrendingDown className="w-5 h-5 text-red-600" />}
              {formType === "customer_receipt" ? "تسجيل قبض" : formType === "supplier_payment" ? "تسجيل صرف" : "تسجيل مصروف"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>نوع العملية</Label>
                <Select value={formType} onValueChange={v => setFormType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="customer_receipt">قبض</SelectItem>
                    <SelectItem value="supplier_payment">صرف</SelectItem>
                    <SelectItem value="expense">مصروف</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>نوع الطرف</Label>
                <Select value={formPartyType} onValueChange={v => { setFormPartyType(v as any); setFormPartyId(0); setFormPartyName(""); setFormAllocations([]); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="customer">عميل</SelectItem>
                    <SelectItem value="supplier">مورد</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>{formPartyType === "customer" ? "العميل" : "المورد"} * (F3)</Label>
                {formPartyName && <span className="text-xs text-primary font-medium">{formPartyName}</span>}
              </div>
              <SmartSearch
                mode={formPartyType === "customer" ? "customers" : "suppliers"}
                inputRef={partySearchRef}
                onSelect={handlePartySelect}
                onAddNew={() => setQuickAddType(formPartyType === "customer" ? "customer" : "supplier")}
                clearOnSelect={true}
                shortcutHint="F3"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>المبلغ *</Label>
                <Input
                  ref={amountRef}
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formAmount}
                  onChange={e => setFormAmount(e.target.value)}
                  placeholder="0.00"
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label>طريقة الدفع</Label>
                <Select value={formMethod} onValueChange={setFormMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">نقدي</SelectItem>
                    <SelectItem value="bank_transfer">تحويل بنكي</SelectItem>
                    <SelectItem value="check">شيك</SelectItem>
                    <SelectItem value="credit_card">بطاقة ائتمان</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>التاريخ</Label>
                <Input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>رقم المرجع</Label>
                <Input value={formReference} onChange={e => setFormReference(e.target.value)} placeholder="رقم الشيك / التحويل" />
              </div>
            </div>

            {formPartyId > 0 && parseFloat(formAmount) > 0 && (
              <PaymentAllocator
                partyType={formPartyType}
                partyId={formPartyId}
                paymentAmount={parseFloat(formAmount) || 0}
                onAllocationsChange={setFormAllocations}
              />
            )}

            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Textarea value={formNotes} onChange={e => setFormNotes(e.target.value)} rows={2} />
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Keyboard className="w-3.5 h-3.5" />
              <span>Ctrl+Enter أو F6 للحفظ · Esc للإلغاء · F3 للبحث</span>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>إلغاء</Button>
            <Button onClick={handleFormSubmit} disabled={createMutation.isPending}>
              {createMutation.isPending ? "جاري الحفظ..." : "حفظ الدفعة (F6)"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {quickAddType && (
        <QuickAddModal
          type={quickAddType}
          open={!!quickAddType}
          onClose={() => setQuickAddType(null)}
          onCreated={(id, name) => {
            setFormPartyId(id);
            setFormPartyName(name);
            setQuickAddType(null);
            setTimeout(() => amountRef.current?.focus(), 100);
          }}
        />
      )}
    </ERPLayout>
  );
}
