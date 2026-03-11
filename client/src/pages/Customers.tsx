import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  Plus, Search, Edit, Users, DollarSign, AlertTriangle,
  FileText, TrendingDown, Ban, CheckCircle2, Receipt, Clock
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useForm } from "react-hook-form";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

function formatDate(d: any) {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("ar-SA");
}

const statusLabels: Record<string, { label: string; color: string }> = {
  draft: { label: "مسودة", color: "bg-gray-100 text-gray-600" },
  posted: { label: "مرحَّلة", color: "bg-blue-100 text-blue-700" },
  partial: { label: "جزئي", color: "bg-yellow-100 text-yellow-700" },
  paid: { label: "مدفوعة", color: "bg-green-100 text-green-700" },
  cancelled: { label: "ملغاة", color: "bg-red-100 text-red-600" },
};

interface CustomerFormData {
  code: string;
  nameAr: string;
  nameEn?: string;
  phone?: string;
  phone2?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  creditLimit: number;
  creditDays: number;
  allowCreditSales: boolean;
  blockCustomer: boolean;
  showLastPrice: boolean;
  paymentTerms: number;
  customerType: 'retail' | 'wholesale';
  notes?: string;
  supervisorPin?: string;
}

export default function Customers() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [showStatement, setShowStatement] = useState(false);
  const [statementFrom, setStatementFrom] = useState("");
  const [statementTo, setStatementTo] = useState("");
  const [showPinField, setShowPinField] = useState(false);

  const { data, isLoading, refetch } = trpc.customers.list.useQuery({
    search: search || undefined, page, limit: 50
  });
  const { data: customerDetails } = trpc.customers.getById.useQuery(
    selectedCustomer?.id ?? 0,
    { enabled: !!selectedCustomer?.id }
  );
  const { data: statementData, refetch: refetchStatement } = trpc.customers.getStatement.useQuery(
    {
      customerId: selectedCustomer?.id ?? 0,
      fromDate: statementFrom ? new Date(statementFrom) : undefined,
      toDate: statementTo ? new Date(statementTo) : undefined,
    },
    { enabled: showStatement && !!selectedCustomer?.id }
  );

  const createMutation = trpc.customers.create.useMutation({
    onSuccess: () => { toast.success("تم إضافة العميل بنجاح"); setShowForm(false); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const updateMutation = trpc.customers.update.useMutation({
    onSuccess: () => { toast.success("تم تحديث بيانات العميل"); setShowForm(false); setEditingId(null); refetch(); },
    onError: (e: any) => {
      if (e.message?.includes("رمز المشرف")) setShowPinField(true);
      toast.error(`خطأ: ${e.message}`);
    },
  });
  const deleteMutation = trpc.customers.delete.useMutation({
    onSuccess: () => { toast.success("تم تعطيل العميل"); refetch(); },
    onError: (e: any) => toast.error(e.message),
  });

  const { register, handleSubmit, reset, watch, setValue } = useForm<CustomerFormData>({
    defaultValues: {
      creditLimit: 0, creditDays: 30, paymentTerms: 30,
      allowCreditSales: true, blockCustomer: false, showLastPrice: true, customerType: 'retail' as const
    }
  });

  const watchBlock = watch("blockCustomer");
  const watchAllowCredit = watch("allowCreditSales");

  const openCreate = async () => {
    const nextCode = await trpc.useUtils().customers.getNextCode.fetch();
    reset({
      code: nextCode || "", creditLimit: 0, creditDays: 30, paymentTerms: 30,
      allowCreditSales: true, blockCustomer: false, showLastPrice: true, customerType: 'retail' as const
    });
    setEditingId(null);
    setShowPinField(false);
    setShowForm(true);
  };

  const openEdit = (c: any) => {
    reset({
      code: c.code, nameAr: c.nameAr, nameEn: c.nameEn || "",
      phone: c.phone || "", phone2: c.phone2 || "", email: c.email || "",
      address: c.address || "", taxNumber: c.taxNumber || "",
      creditLimit: Number(c.creditLimit), creditDays: Number(c.creditDays) || 30,
      allowCreditSales: c.allowCreditSales ?? true,
      blockCustomer: c.blockCustomer ?? false,
      showLastPrice: c.showLastPrice ?? true,
      paymentTerms: Number(c.paymentTerms) || 30,
      customerType: (c.customerType ?? 'retail') as 'retail' | 'wholesale',
      notes: c.notes || "",
    });
    setEditingId(c.id);
    setShowPinField(false);
    setShowForm(true);
  };

  const onSubmit = (data: CustomerFormData) => {
    if (editingId) updateMutation.mutate({ id: editingId, ...data });
    else createMutation.mutate(data);
  };

  const totalBalance = data?.data.reduce((sum, c) => sum + Number(c.balance || 0), 0) || 0;
  const totalCreditBalance = data?.data.reduce((sum, c) => sum + Number(c.creditBalance || 0), 0) || 0;
  const blockedCount = data?.data.filter(c => c.blockCustomer).length || 0;
  const overdueCount = data?.data.filter(c => Number(c.balance || 0) > Number(c.creditLimit || 0) && Number(c.creditLimit || 0) > 0).length || 0;

  return (
    <ERPLayout title="إدارة العملاء">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="إدارة العملاء"
          subtitle={`${data?.total || 0} عميل مسجَّل`}
          onNew={openCreate}
          newLabel="عميل جديد"
          onPrint={() => window.print()}
          onSearch={() => {}}
        />

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><TrendingDown className="w-3 h-3" />إجمالي المديونية</p>
            <p className="text-xl font-bold text-orange-600">{formatCurrency(totalBalance)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><DollarSign className="w-3 h-3" />رصيد دائن</p>
            <p className="text-xl font-bold text-green-600">{formatCurrency(totalCreditBalance)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />تجاوزوا حد الائتمان</p>
            <p className={cn("text-xl font-bold", overdueCount > 0 ? "text-red-600" : "text-green-600")}>{overdueCount}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1 flex items-center gap-1"><Ban className="w-3 h-3" />عملاء محظورون</p>
            <p className={cn("text-xl font-bold", blockedCount > 0 ? "text-red-600" : "text-green-600")}>{blockedCount}</p>
          </CardContent></Card>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="بحث بالاسم أو الكود أو الهاتف أو الرقم الضريبي..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="pr-9"
          />
        </div>

        {/* Table */}
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-right">الكود</TableHead>
                  <TableHead className="text-right">الاسم</TableHead>
                  <TableHead className="text-right">الهاتف</TableHead>
                  <TableHead className="text-right">الرصيد المستحق</TableHead>
                  <TableHead className="text-right">رصيد دائن</TableHead>
                  <TableHead className="text-right">حد الائتمان</TableHead>
                  <TableHead className="text-right">أيام الائتمان</TableHead>
                  <TableHead className="text-right">الحالة</TableHead>
                  <TableHead className="text-right">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(6)].map((_, i) => (
                    <TableRow key={i}>{[...Array(9)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                  ))
                ) : data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                      <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا يوجد عملاء</p>
                      <Button size="sm" className="mt-3" onClick={openCreate}>إضافة عميل</Button>
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map(c => {
                    const balance = Number(c.balance || 0);
                    const creditLimit = Number(c.creditLimit || 0);
                    const creditBalance = Number(c.creditBalance || 0);
                    const isOverLimit = balance > creditLimit && creditLimit > 0;
                    return (
                      <TableRow key={c.id} className={cn(
                        "hover:bg-muted/30",
                        c.blockCustomer && "bg-red-50/40",
                        isOverLimit && !c.blockCustomer && "bg-orange-50/30"
                      )}>
                        <TableCell className="font-mono text-sm font-medium">{c.code}</TableCell>
                        <TableCell>
                          <button className="text-right hover:text-primary" onClick={() => setSelectedCustomer(c)}>
                            <p className="font-medium text-sm">{c.nameAr}</p>
                            {c.nameEn && <p className="text-xs text-muted-foreground">{c.nameEn}</p>}
                          </button>
                        </TableCell>
                        <TableCell className="text-sm">{c.phone || "-"}</TableCell>
                        <TableCell>
                          <span className={cn("font-medium text-sm", balance > 0 ? "text-orange-600" : "text-green-600")}>
                            {formatCurrency(balance)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {creditBalance > 0 ? (
                            <span className="font-medium text-sm text-green-600">{formatCurrency(creditBalance)}</span>
                          ) : <span className="text-muted-foreground text-sm">-</span>}
                        </TableCell>
                        <TableCell className="text-sm">{creditLimit > 0 ? formatCurrency(creditLimit) : "غير محدد"}</TableCell>
                        <TableCell className="text-sm">{c.creditDays || 30} يوم</TableCell>
                        <TableCell>
                          {c.blockCustomer ? (
                            <Badge className="bg-red-100 text-red-700 text-xs"><Ban className="w-3 h-3 mr-1" />محظور</Badge>
                          ) : isOverLimit ? (
                            <Badge className="bg-orange-100 text-orange-700 text-xs"><AlertTriangle className="w-3 h-3 mr-1" />تجاوز</Badge>
                          ) : (
                            <Badge className="bg-green-100 text-green-700 text-xs"><CheckCircle2 className="w-3 h-3 mr-1" />نشط</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm" title="كشف الحساب" onClick={() => { setSelectedCustomer(c); setShowStatement(true); }}>
                              <FileText className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="sm" title="تفاصيل" onClick={() => { setSelectedCustomer(c); setShowStatement(false); }}>
                              <DollarSign className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                              <Edit className="w-4 h-4" />
                            </Button>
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
      </div>

      {/* Customer Details / Statement Dialog */}
      <Dialog open={!!selectedCustomer} onOpenChange={() => { setSelectedCustomer(null); setShowStatement(false); }}>
        <DialogContent dir="rtl" className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedCustomer?.blockCustomer && <Ban className="w-4 h-4 text-red-500" />}
              {selectedCustomer?.nameAr}
              <span className="text-sm font-normal text-muted-foreground">({selectedCustomer?.code})</span>
            </DialogTitle>
          </DialogHeader>
          {customerDetails && (
            <Tabs defaultValue={showStatement ? "statement" : "info"}>
              <TabsList className="w-full">
                <TabsTrigger value="info">البيانات</TabsTrigger>
                <TabsTrigger value="invoices">الفواتير</TabsTrigger>
                <TabsTrigger value="payments">المدفوعات</TabsTrigger>
                <TabsTrigger value="statement">كشف الحساب</TabsTrigger>
              </TabsList>

              {/* Info Tab */}
              <TabsContent value="info" className="space-y-4 mt-4">
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                  <div><span className="text-muted-foreground">الكود: </span><span className="font-mono font-medium">{customerDetails.code}</span></div>
                  <div><span className="text-muted-foreground">الاسم بالعربي: </span><span className="font-medium">{customerDetails.nameAr}</span></div>
                  <div><span className="text-muted-foreground">الاسم بالإنجليزي: </span><span>{customerDetails.nameEn || "-"}</span></div>
                  <div><span className="text-muted-foreground">الهاتف: </span><span>{customerDetails.phone || "-"}</span></div>
                  <div><span className="text-muted-foreground">الجوال: </span><span>{customerDetails.phone2 || "-"}</span></div>
                  <div><span className="text-muted-foreground">البريد: </span><span>{customerDetails.email || "-"}</span></div>
                  <div><span className="text-muted-foreground">الرقم الضريبي: </span><span>{customerDetails.taxNumber || "-"}</span></div>
                  <div><span className="text-muted-foreground">حد الائتمان: </span><span className="font-medium">{formatCurrency(Number(customerDetails.creditLimit))}</span></div>
                  <div><span className="text-muted-foreground">أيام الائتمان: </span><span>{customerDetails.creditDays} يوم</span></div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">السماح بالآجل: </span>
                    {customerDetails.allowCreditSales ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <Ban className="w-4 h-4 text-red-500" />}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">محظور: </span>
                    {customerDetails.blockCustomer ? <Ban className="w-4 h-4 text-red-500" /> : <CheckCircle2 className="w-4 h-4 text-green-500" />}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">آخر سعر بيع: </span>
                    {customerDetails.showLastPrice ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <span className="text-muted-foreground">مخفي</span>}
                  </div>
                </div>
                <Separator />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Card className="bg-orange-50 border-orange-200">
                    <CardContent className="p-3">
                      <p className="text-xs text-orange-600">الرصيد المستحق</p>
                      <p className="text-lg font-bold text-orange-700">{formatCurrency(Number(customerDetails.balance))}</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-green-50 border-green-200">
                    <CardContent className="p-3">
                      <p className="text-xs text-green-600">رصيد دائن</p>
                      <p className="text-lg font-bold text-green-700">{formatCurrency(Number(customerDetails.creditBalance))}</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-blue-50 border-blue-200">
                    <CardContent className="p-3">
                      <p className="text-xs text-blue-600">إجمالي المبيعات</p>
                      <p className="text-lg font-bold text-blue-700">{formatCurrency(Number(customerDetails.totalSales || 0))}</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-purple-50 border-purple-200">
                    <CardContent className="p-3">
                      <p className="text-xs text-purple-600">إجمالي المستحق</p>
                      <p className="text-lg font-bold text-purple-700">{formatCurrency(Number(customerDetails.totalOutstanding || 0))}</p>
                    </CardContent>
                  </Card>
                </div>
                {customerDetails.notes && (
                  <div className="bg-muted/30 rounded p-3 text-sm">
                    <p className="text-muted-foreground text-xs mb-1">ملاحظات</p>
                    <p>{customerDetails.notes}</p>
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => openEdit(selectedCustomer)}>
                    <Edit className="w-4 h-4 mr-1" />تعديل
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => deleteMutation.mutate(selectedCustomer.id)}>
                    تعطيل
                  </Button>
                </div>
              </TabsContent>

              {/* Invoices Tab */}
              <TabsContent value="invoices" className="mt-4">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">رقم الفاتورة</TableHead>
                      <TableHead className="text-right">الإجمالي</TableHead>
                      <TableHead className="text-right">المدفوع</TableHead>
                      <TableHead className="text-right">المتبقي</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customerDetails.invoices?.length === 0 ? (
                      <TableRow><TableCell colSpan={6} className="text-center py-6 text-muted-foreground">لا توجد فواتير</TableCell></TableRow>
                    ) : (
                      customerDetails.invoices?.map((inv: any) => {
                        const st = statusLabels[inv.status] || { label: inv.status, color: "bg-gray-100 text-gray-600" };
                        return (
                          <TableRow key={inv.id}>
                            <TableCell className="text-sm">{formatDate(inv.invoiceDate)}</TableCell>
                            <TableCell className="font-mono text-sm text-primary font-medium">{inv.invoiceNumber}</TableCell>
                            <TableCell className="text-sm font-medium">{formatCurrency(Number(inv.totalAmount))}</TableCell>
                            <TableCell className="text-sm text-green-600">{formatCurrency(Number(inv.paidAmount))}</TableCell>
                            <TableCell className="text-sm text-orange-600 font-medium">{formatCurrency(Number(inv.remainingAmount))}</TableCell>
                            <TableCell><span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", st.color)}>{st.label}</span></TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TabsContent>

              {/* Payments Tab */}
              <TabsContent value="payments" className="mt-4">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">المبلغ</TableHead>
                      <TableHead className="text-right">طريقة الدفع</TableHead>
                      <TableHead className="text-right">رصيد دائن</TableHead>
                      <TableHead className="text-right">ملاحظات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customerDetails.payments?.length === 0 ? (
                      <TableRow><TableCell colSpan={5} className="text-center py-6 text-muted-foreground">لا توجد مدفوعات</TableCell></TableRow>
                    ) : (
                      customerDetails.payments?.map((p: any) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-sm">{formatDate(p.paymentDate)}</TableCell>
                          <TableCell className="text-sm font-medium text-green-600">{formatCurrency(Number(p.amount))}</TableCell>
                          <TableCell className="text-sm">{p.paymentMethod}</TableCell>
                          <TableCell className="text-sm">{Number(p.creditBalance) > 0 ? <span className="text-green-600">{formatCurrency(Number(p.creditBalance))}</span> : "-"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{p.notes || "-"}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TabsContent>

              {/* Statement Tab */}
              <TabsContent value="statement" className="mt-4 space-y-3">
                <div className="flex gap-3 items-end flex-wrap">
                  <div>
                    <Label className="text-xs text-muted-foreground">من تاريخ</Label>
                    <Input type="date" value={statementFrom} onChange={e => setStatementFrom(e.target.value)} className="w-36 text-sm" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">إلى تاريخ</Label>
                    <Input type="date" value={statementTo} onChange={e => setStatementTo(e.target.value)} className="w-36 text-sm" />
                  </div>
                  <Button size="sm" onClick={() => refetchStatement()}>تحديث</Button>
                  <Button size="sm" variant="outline" onClick={() => window.print()}>طباعة</Button>
                </div>

                {statementData && (
                  <>
                    {/* Opening Balance */}
                    {statementFrom && (
                      <div className="bg-blue-50 border border-blue-200 rounded p-3 text-sm flex justify-between">
                        <span className="font-medium text-blue-700">رصيد أول المدة</span>
                        <span className={cn("font-bold", statementData.openingBalance > 0 ? "text-orange-600" : "text-green-600")}>
                          {formatCurrency(statementData.openingBalance)}
                        </span>
                      </div>
                    )}

                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead className="text-right">التاريخ</TableHead>
                          <TableHead className="text-right">النوع</TableHead>
                          <TableHead className="text-right">المرجع</TableHead>
                          <TableHead className="text-right">مدين</TableHead>
                          <TableHead className="text-right">دائن</TableHead>
                          <TableHead className="text-right">الرصيد</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {statementData.rows.length === 0 ? (
                          <TableRow><TableCell colSpan={6} className="text-center py-6 text-muted-foreground">لا توجد حركات في هذه الفترة</TableCell></TableRow>
                        ) : (
                          statementData.rows.map((r: any, i: number) => (
                            <TableRow key={i} className={r.txType === "payment" ? "bg-green-50/30" : ""}>
                              <TableCell className="text-sm">{formatDate(r.txDate)}</TableCell>
                              <TableCell>
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium",
                                  r.txType === "invoice" ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"
                                )}>
                                  {r.txType === "invoice" ? "فاتورة" : "سند قبض"}
                                </span>
                              </TableCell>
                              <TableCell className="font-mono text-sm text-primary">{r.ref}</TableCell>
                              <TableCell className="text-sm font-medium">{r.debit > 0 ? formatCurrency(r.debit) : "-"}</TableCell>
                              <TableCell className="text-sm font-medium text-green-600">{r.credit > 0 ? formatCurrency(r.credit) : "-"}</TableCell>
                              <TableCell className={cn("text-sm font-bold", r.runningBalance > 0 ? "text-orange-600" : "text-green-600")}>
                                {formatCurrency(r.runningBalance)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>

                    {/* Summary */}
                    <div className="grid grid-cols-3 gap-3 mt-2">
                      <div className="bg-muted/30 rounded p-3 text-center">
                        <p className="text-xs text-muted-foreground">إجمالي المديونية</p>
                        <p className="font-bold text-orange-600">{formatCurrency(statementData.totalDebit)}</p>
                      </div>
                      <div className="bg-muted/30 rounded p-3 text-center">
                        <p className="text-xs text-muted-foreground">إجمالي المدفوع</p>
                        <p className="font-bold text-green-600">{formatCurrency(statementData.totalCredit)}</p>
                      </div>
                      <div className="bg-muted/30 rounded p-3 text-center">
                        <p className="text-xs text-muted-foreground">الرصيد الختامي</p>
                        <p className={cn("font-bold", statementData.closingBalance > 0 ? "text-orange-600" : "text-green-600")}>
                          {formatCurrency(statementData.closingBalance)}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      {/* Customer Form Dialog */}
      <Dialog open={showForm} onOpenChange={v => { if (!v) { setShowForm(false); setEditingId(null); } }}>
        <DialogContent dir="rtl" className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "تعديل بيانات العميل" : "إضافة عميل جديد"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Tabs defaultValue="basic">
              <TabsList className="w-full">
                <TabsTrigger value="basic">البيانات الأساسية</TabsTrigger>
                <TabsTrigger value="credit">الائتمان</TabsTrigger>
                <TabsTrigger value="settings">الإعدادات</TabsTrigger>
              </TabsList>

              {/* Basic Info */}
              <TabsContent value="basic" className="space-y-3 mt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-sm">كود العميل *</Label>
                    <Input {...register("code", { required: true })} className="font-mono" placeholder="C-001" />
                  </div>
                  <div>
                    <Label className="text-sm">الاسم بالعربي *</Label>
                    <Input {...register("nameAr", { required: true })} placeholder="اسم العميل" />
                  </div>
                  <div>
                    <Label className="text-sm">الاسم بالإنجليزي</Label>
                    <Input {...register("nameEn")} placeholder="Customer Name" dir="ltr" />
                  </div>
                  <div>
                    <Label className="text-sm">الرقم الضريبي</Label>
                    <Input {...register("taxNumber")} placeholder="300XXXXXXXXX" dir="ltr" />
                  </div>
                  <div>
                    <Label className="text-sm">الهاتف</Label>
                    <Input {...register("phone")} placeholder="05XXXXXXXX" dir="ltr" />
                  </div>
                  <div>
                    <Label className="text-sm">الجوال</Label>
                    <Input {...register("phone2")} placeholder="05XXXXXXXX" dir="ltr" />
                  </div>
                  <div>
                    <Label className="text-sm">البريد الإلكتروني</Label>
                    <Input {...register("email")} placeholder="email@example.com" dir="ltr" type="email" />
                  </div>
                </div>
                <div>
                  <Label className="text-sm">العنوان</Label>
                  <Input {...register("address")} placeholder="العنوان التفصيلي" />
                </div>
                <div>
                  <Label className="text-sm">ملاحظات</Label>
                  <Input {...register("notes")} placeholder="ملاحظات إضافية" />
                </div>
              </TabsContent>

              {/* Credit Settings */}
              <TabsContent value="credit" className="space-y-4 mt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-sm">حد الائتمان (ريال)</Label>
                    <Input {...register("creditLimit", { valueAsNumber: true })} type="number" min="0" placeholder="0" />
                  </div>
                  <div>
                    <Label className="text-sm">أيام الائتمان</Label>
                    <Input {...register("creditDays", { valueAsNumber: true })} type="number" min="0" placeholder="30" />
                  </div>
                  <div>
                    <Label className="text-sm">شروط الدفع (أيام)</Label>
                    <Input {...register("paymentTerms", { valueAsNumber: true })} type="number" min="0" placeholder="30" />
                  </div>
                </div>
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                    <div>
                      <p className="text-sm font-medium">السماح بالبيع الآجل</p>
                      <p className="text-xs text-muted-foreground">يسمح بإنشاء فواتير آجلة لهذا العميل</p>
                    </div>
                    <Switch
                      checked={watchAllowCredit}
                      onCheckedChange={v => setValue("allowCreditSales", v)}
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded">
                    <div>
                      <p className="text-sm font-medium text-red-700">حظر العميل</p>
                      <p className="text-xs text-red-500">يمنع إنشاء أي معاملات جديدة لهذا العميل</p>
                    </div>
                    <Switch
                      checked={watchBlock}
                      onCheckedChange={v => setValue("blockCustomer", v)}
                    />
                  </div>
                </div>
                {showPinField && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded p-3">
                    <Label className="text-sm text-yellow-700">رمز المشرف (لتغيير حد الائتمان)</Label>
                    <Input {...register("supervisorPin")} type="password" placeholder="أدخل رمز المشرف" className="mt-1" />
                  </div>
                )}
              </TabsContent>

              {/* Settings */}
              <TabsContent value="settings" className="space-y-3 mt-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">نوع العميل</label>
                  <select
                    className="w-full border rounded px-3 py-2 text-sm bg-background"
                    value={watch("customerType")}
                    onChange={e => setValue("customerType", e.target.value as 'retail' | 'wholesale')}
                  >
                    <option value="retail">تجزئة (Retail)</option>
                    <option value="wholesale">جملة (Wholesale)</option>
                  </select>
                  <p className="text-xs text-muted-foreground">يحدد نوع التسعير الافتراضي للعميل</p>
                </div>
                <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                  <div>
                    <p className="text-sm font-medium">عرض آخر سعر بيع</p>
                    <p className="text-xs text-muted-foreground">يعرض آخر سعر بيع عند إنشاء الفاتورة</p>
                  </div>
                  <Switch
                    checked={watch("showLastPrice")}
                    onCheckedChange={v => setValue("showLastPrice", v)}
                  />
                </div>
              </TabsContent>
            </Tabs>

            <div className="flex gap-2 pt-2 border-t">
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending} className="flex-1">
                {createMutation.isPending || updateMutation.isPending ? "جاري الحفظ..." : editingId ? "حفظ التعديلات" : "إضافة العميل"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>إلغاء</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
