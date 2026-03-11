import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Plus, Search, Edit, Truck, DollarSign, AlertTriangle, FileText, Ban } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useForm } from "react-hook-form";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

export default function Suppliers() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showStatement, setShowStatement] = useState<number | null>(null);
  const [stmtFrom, setStmtFrom] = useState("");
  const [stmtTo, setStmtTo] = useState("");

  const { data, isLoading, refetch } = trpc.suppliers.list.useQuery({ search: search || undefined, page, limit: 50 });

  const statementQuery = trpc.suppliers.getStatement.useQuery(
    { supplierId: showStatement!, fromDate: stmtFrom || undefined, toDate: stmtTo || undefined },
    { enabled: !!showStatement }
  );

  const createMutation = trpc.suppliers.create.useMutation({
    onSuccess: () => { toast.success("تم إضافة المورد بنجاح"); setShowForm(false); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const updateMutation = trpc.suppliers.update.useMutation({
    onSuccess: () => { toast.success("تم تحديث المورد"); setShowForm(false); setEditingId(null); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const { register, handleSubmit, reset, watch, setValue } = useForm({
    defaultValues: {
      code: "", nameAr: "", nameEn: "", phone: "", email: "", address: "", taxNumber: "",
      paymentTerms: 30, creditDays: 30, creditLimit: 0,
      allowCreditPurchases: true, blockSupplier: false,
    }
  });

  const watchBlock = watch("blockSupplier");
  const watchAllowCredit = watch("allowCreditPurchases");

  const openCreate = () => {
    reset({ paymentTerms: 30, creditDays: 30, creditLimit: 0, allowCreditPurchases: true, blockSupplier: false });
    setEditingId(null); setShowForm(true);
  };

  const openEdit = (s: any) => {
    reset({
      code: s.code, nameAr: s.nameAr, nameEn: s.nameEn || "", phone: s.phone || "",
      email: s.email || "", address: s.address || "", taxNumber: s.taxNumber || "",
      paymentTerms: Number(s.paymentTerms), creditDays: Number(s.creditDays || 30),
      creditLimit: Number(s.creditLimit || 0), allowCreditPurchases: Boolean(s.allowCreditPurchases),
      blockSupplier: Boolean(s.blockSupplier),
    });
    setEditingId(s.id); setShowForm(true);
  };

  const onSubmit = (formData: any) => {
    if (editingId) updateMutation.mutate({ id: editingId, ...formData });
    else createMutation.mutate(formData);
  };

  const totalBalance = data?.data.reduce((sum, s) => sum + Number(s.balance || 0), 0) || 0;
  const blockedCount = data?.data.filter(s => s.blockSupplier).length || 0;

  const selectedSupplier = showStatement ? data?.data.find(s => s.id === showStatement) : null;

  return (
    <ERPLayout title="إدارة الموردين">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="إدارة الموردين"
          subtitle={`${data?.total || 0} مورد`}
          onNew={openCreate}
          newLabel="مورد جديد"
          onPrint={() => window.print()}
          onSearch={() => {}}
        />

        {/* KPIs */}
        <div className="grid grid-cols-3 gap-4">
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">إجمالي المديونية</p>
            <p className="text-xl font-bold text-red-600">{formatCurrency(totalBalance)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">إجمالي الموردين</p>
            <p className="text-xl font-bold">{data?.total || 0}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">موردون محظورون</p>
            <p className="text-xl font-bold text-orange-600">{blockedCount}</p>
          </CardContent></Card>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="بحث بالاسم أو الكود..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pr-9" />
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
                  <TableHead className="text-right">الرصيد</TableHead>
                  <TableHead className="text-right">حد الائتمان</TableHead>
                  <TableHead className="text-right">أيام الائتمان</TableHead>
                  <TableHead className="text-right">الحالة</TableHead>
                  <TableHead className="text-right">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>{[...Array(8)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                  ))
                ) : data?.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                      <Truck className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا يوجد موردون</p>
                      <Button size="sm" className="mt-3" onClick={openCreate}>إضافة مورد</Button>
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.data.map(s => {
                    const balance = Number(s.balance || 0);
                    const creditLimit = Number(s.creditLimit || 0);
                    const creditUsage = creditLimit > 0 ? (balance / creditLimit) * 100 : 0;
                    return (
                      <TableRow key={s.id} className={cn("hover:bg-muted/30", s.blockSupplier && "bg-red-50/50")}>
                        <TableCell className="font-mono text-sm font-medium">{s.code}</TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">{s.nameAr}</p>
                            {s.nameEn && <p className="text-xs text-muted-foreground">{s.nameEn}</p>}
                            {s.taxNumber && <p className="text-xs text-muted-foreground">ضريبي: {s.taxNumber}</p>}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{s.phone || "-"}</TableCell>
                        <TableCell>
                          <span className={cn("font-medium text-sm", balance > 0 ? "text-red-600" : "text-green-600")}>
                            {formatCurrency(balance)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div>
                            <span className="text-sm">{formatCurrency(creditLimit)}</span>
                            {creditLimit > 0 && (
                              <div className="w-16 h-1.5 bg-muted rounded-full mt-1">
                                <div className={cn("h-full rounded-full", creditUsage > 90 ? "bg-red-500" : creditUsage > 70 ? "bg-orange-500" : "bg-green-500")}
                                  style={{ width: `${Math.min(creditUsage, 100)}%` }} />
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{s.creditDays || s.paymentTerms || 30} يوم</TableCell>
                        <TableCell>
                          {s.blockSupplier ? (
                            <Badge variant="destructive" className="gap-1 text-xs"><Ban className="w-3 h-3" />محظور</Badge>
                          ) : s.allowCreditPurchases ? (
                            <Badge variant="outline" className="text-xs text-green-700 border-green-300">آجل مسموح</Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs">نقدي فقط</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm" onClick={() => openEdit(s)} title="تعديل">
                              <Edit className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setShowStatement(s.id)} title="كشف الحساب">
                              <FileText className="w-4 h-4" />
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

      {/* Supplier Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent dir="rtl" className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "تعديل المورد" : "إضافة مورد جديد"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Tabs defaultValue="basic">
              <TabsList className="w-full">
                <TabsTrigger value="basic" className="flex-1">البيانات الأساسية</TabsTrigger>
                <TabsTrigger value="credit" className="flex-1">الائتمان والمالية</TabsTrigger>
              </TabsList>

              <TabsContent value="basic" className="space-y-4 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>كود المورد *</Label>
                    <Input {...register("code", { required: true })} placeholder="SUP-001" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>الرقم الضريبي</Label>
                    <Input {...register("taxNumber")} placeholder="3000000000" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>الاسم بالعربية *</Label>
                    <Input {...register("nameAr", { required: true })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>الاسم بالإنجليزية</Label>
                    <Input {...register("nameEn")} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>الهاتف</Label>
                    <Input {...register("phone")} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>البريد الإلكتروني</Label>
                    <Input type="email" {...register("email")} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>العنوان</Label>
                  <Input {...register("address")} />
                </div>
              </TabsContent>

              <TabsContent value="credit" className="space-y-4 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>حد الائتمان (ريال)</Label>
                    <Input type="number" step="0.01" {...register("creditLimit", { valueAsNumber: true })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>أيام الائتمان</Label>
                    <Input type="number" {...register("creditDays", { valueAsNumber: true })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>شروط الدفع (أيام)</Label>
                    <Input type="number" {...register("paymentTerms", { valueAsNumber: true })} />
                  </div>
                </div>
                <div className="flex items-center justify-between p-3 border rounded-lg">
                  <div>
                    <p className="font-medium text-sm">السماح بالشراء الآجل</p>
                    <p className="text-xs text-muted-foreground">تفعيل يسمح بإنشاء فواتير مشتريات آجلة</p>
                  </div>
                  <Switch checked={watchAllowCredit} onCheckedChange={v => setValue("allowCreditPurchases", v)} />
                </div>
                <div className={cn("flex items-center justify-between p-3 border rounded-lg", watchBlock && "border-red-300 bg-red-50")}>
                  <div>
                    <p className="font-medium text-sm text-red-700">حظر المورد</p>
                    <p className="text-xs text-muted-foreground">منع إنشاء أي معاملات مع هذا المورد</p>
                  </div>
                  <Switch checked={watchBlock} onCheckedChange={v => setValue("blockSupplier", v)} />
                </div>
                {watchBlock && (
                  <div className="flex items-center gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>تحذير: سيتم منع جميع المعاملات مع هذا المورد</span>
                  </div>
                )}
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>إلغاء</Button>
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                {editingId ? "حفظ التعديلات" : "إضافة المورد"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier Statement Dialog */}
      <Dialog open={!!showStatement} onOpenChange={() => setShowStatement(null)}>
        <DialogContent dir="rtl" className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>كشف حساب المورد — {selectedSupplier?.nameAr}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-3 items-end">
              <div className="space-y-1.5 flex-1">
                <Label>من تاريخ</Label>
                <Input type="date" value={stmtFrom} onChange={e => setStmtFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5 flex-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={stmtTo} onChange={e => setStmtTo(e.target.value)} />
              </div>
              <Button onClick={() => statementQuery.refetch()} variant="outline">تحديث</Button>
            </div>

            {statementQuery.isLoading ? (
              <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
            ) : statementQuery.data ? (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <Card><CardContent className="p-3">
                    <p className="text-xs text-muted-foreground">إجمالي المشتريات</p>
                    <p className="font-bold text-red-600">{formatCurrency(statementQuery.data.transactions.reduce((s: number, t: any) => s + (t.debit || 0), 0))}</p>
                  </CardContent></Card>
                  <Card><CardContent className="p-3">
                    <p className="text-xs text-muted-foreground">إجمالي المدفوعات</p>
                    <p className="font-bold text-green-600">{formatCurrency(statementQuery.data.transactions.reduce((s: number, t: any) => s + (t.credit || 0), 0))}</p>
                  </CardContent></Card>
                  <Card><CardContent className="p-3">
                    <p className="text-xs text-muted-foreground">الرصيد المستحق</p>
                    <p className={cn("font-bold", statementQuery.data.totalOutstanding > 0 ? "text-red-600" : "text-green-600")}>
                      {formatCurrency(statementQuery.data.totalOutstanding)}
                    </p>
                  </CardContent></Card>
                </div>
                <div className="overflow-x-auto">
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
                      {statementQuery.data.transactions.map((t: any, i: number) => (
                        <TableRow key={i}>
                          <TableCell className="text-sm">{new Date(t.date).toLocaleDateString("ar-SA")}</TableCell>
                          <TableCell><Badge variant="outline" className="text-xs">{t.type}</Badge></TableCell>
                          <TableCell className="font-mono text-sm">{t.reference}</TableCell>
                          <TableCell className="text-sm text-red-600">{t.debit > 0 ? formatCurrency(t.debit) : "-"}</TableCell>
                          <TableCell className="text-sm text-green-600">{t.credit > 0 ? formatCurrency(t.credit) : "-"}</TableCell>
                          <TableCell className={cn("font-medium text-sm", t.balance > 0 ? "text-red-600" : "text-green-600")}>
                            {formatCurrency(Math.abs(t.balance))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
