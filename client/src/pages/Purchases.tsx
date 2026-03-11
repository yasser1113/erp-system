import { useState } from "react";
import { useLocation } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Plus, Search, ShoppingBag, Trash2, Package, UserPlus } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useForm, useFieldArray } from "react-hook-form";
import { cn } from "@/lib/utils";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import SmartSearch, { type SmartSearchResult } from "@/components/SmartSearch";
import QuickAddModal from "@/components/QuickAddModal";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

const statusLabels: Record<string, string> = {
  draft: "مسودة", confirmed: "مؤكد", received: "مستلم", cancelled: "ملغي", partial: "جزئي"
};
const statusColors: Record<string, string> = {
  draft: "secondary", confirmed: "default", received: "default", cancelled: "destructive", partial: "outline"
};

export default function Purchases() {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(1);
  const [quickAddType, setQuickAddType] = useState<"supplier" | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | null>(null);
  const utils = trpc.useUtils();

  useKeyboardShortcuts({
    onF3: () => { if (!showForm) { reset(); setShowForm(true); } }, // F3: فتح النموذج
    onSave: () => { if (showForm) handleSubmit(onSubmit)(); },    // Ctrl+S
    onPost: () => { if (showForm) handleSubmit(onSubmit)(); },    // Ctrl+Enter
    onPrint: () => window.print(),                               // Ctrl+P
    onCancel: () => { if (showForm) setShowForm(false); },       // Esc
    // Legacy aliases
    onF4: () => { if (showForm) handleSubmit(onSubmit)(); },
    onCtrlEnter: () => { if (showForm) handleSubmit(onSubmit)(); },
    onEsc: () => { if (showForm) setShowForm(false); },
    enabled: true,
  });

  const { data: purchasesData, isLoading, refetch } = trpc.purchases.list.useQuery({ page, limit: 20, search });
  const { data: suppliers } = trpc.suppliers.list.useQuery({ limit: 200 });
  const { data: products } = trpc.products.list.useQuery({ limit: 500 });

  const createMutation = trpc.purchases.create.useMutation({
    onSuccess: () => { toast.success("تم إنشاء أمر الشراء"); setShowForm(false); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const { register, handleSubmit, control, watch, setValue, reset } = useForm({
    defaultValues: {
      supplierId: 0,
      invoiceDate: new Date().toISOString().split("T")[0],
      dueDate: "",
      notes: "",
      paymentType: "cash",
      lines: [{ productId: 0, quantity: 1, unitPrice: 0, discount: 0 }],
    }
  });

  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = watch("lines");

  const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) * Number(l.unitPrice) * (1 - Number(l.discount) / 100)), 0);
  const tax = subtotal * 0.15;
  const total = subtotal + tax;

  const onSubmit = (data: any) => {
    createMutation.mutate({
      ...data,
      supplierId: Number(data.supplierId),
      invoiceDate: new Date(data.invoiceDate),
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      lines: data.lines.filter((l: any) => l.productId > 0 && l.quantity > 0).map((l: any) => ({
        productId: Number(l.productId),
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
        discount: Number(l.discount) || 0,
      })),
    });
  };

  return (
    <ERPLayout title="المشتريات">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="فواتير المشتريات"
          subtitle={`${purchasesData?.data?.length ?? 0} فاتورة`}
          onNew={() => navigate('/purchases/new')}
          newLabel="فاتورة جديدة"
          onPrint={() => window.print()}
          onSearch={() => {}}
          extraActions={[{ label: 'أمر شراء', icon: Plus, onClick: () => { reset(); setShowForm(true); }, variant: 'outline' }]}
        />

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="بحث في المشتريات..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="pr-9"
                />
              </div>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-right">رقم الأمر</TableHead>
                  <TableHead className="text-right">المورد</TableHead>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">الإجمالي</TableHead>
                  <TableHead className="text-right">المدفوع</TableHead>
                  <TableHead className="text-right">المتبقي</TableHead>
                  <TableHead className="text-right">الحالة</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>{[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}</TableRow>
                  ))
                ) : purchasesData?.data?.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <ShoppingBag className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا توجد أوامر شراء</p>
                      <Button size="sm" className="mt-3" onClick={() => setShowForm(true)}>إنشاء أمر شراء</Button>
                    </TableCell>
                  </TableRow>
                ) : (
                  purchasesData?.data?.map((p: any) => (
                    <TableRow key={p.id} className="hover:bg-muted/30">
                      <TableCell className="font-mono text-sm font-medium text-primary">{p.invoiceNumber}</TableCell>
                      <TableCell className="text-sm font-medium">{p.supplierName}</TableCell>
                      <TableCell className="text-sm">{new Date(p.invoiceDate).toLocaleDateString("ar-SA")}</TableCell>
                      <TableCell className="text-sm font-medium">{formatCurrency(Number(p.totalAmount))}</TableCell>
                      <TableCell className="text-sm text-green-600">{formatCurrency(Number(p.paidAmount))}</TableCell>
                      <TableCell className={cn("text-sm font-medium", Number(p.remainingAmount) > 0 ? "text-orange-600" : "text-green-600")}>
                        {formatCurrency(Number(p.remainingAmount))}
                      </TableCell>
                      <TableCell>
                        <Badge variant={(statusColors[p.status] || "secondary") as any} className="text-xs">
                          {statusLabels[p.status] || p.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {purchasesData && purchasesData.total > 20 && (
            <div className="flex justify-center gap-2 p-4">
              <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>السابق</Button>
              <span className="text-sm text-muted-foreground py-1.5">صفحة {page}</span>
              <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page * 20 >= purchasesData.total}>التالي</Button>
            </div>
          )}
        </Card>
      </div>

      {/* Quick Add Supplier Modal */}
      {quickAddType && (
        <QuickAddModal
          type={quickAddType}
          open={true}
          onClose={() => setQuickAddType(null)}
          onCreated={(id, name) => {
            setValue("supplierId", id);
            setSelectedSupplierId(id);
            setQuickAddType(null);
            utils.suppliers.list.invalidate();
            toast.success(`تم إضافة المورد: ${name}`);
          }}
        />
      )}

      {/* Purchase Form */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent dir="rtl" className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>أمر شراء جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1.5 col-span-2">
                <div className="flex items-center justify-between">
                  <Label>المورد * (F3)</Label>
                  <button type="button" onClick={() => setQuickAddType("supplier")} className="text-xs text-primary flex items-center gap-1 hover:underline">
                    <UserPlus className="w-3 h-3" /> إضافة مورد
                  </button>
                </div>
                <SmartSearch
                  mode="suppliers"
                  placeholder={selectedSupplierId ? (suppliers?.data?.find((s: any) => s.id === selectedSupplierId)?.nameAr || "اختر المورد...") : "بحث عن مورد..."}
                  onSelect={(r: SmartSearchResult) => { setValue("supplierId", r.id); setSelectedSupplierId(r.id); }}
                  onAddNew={() => setQuickAddType("supplier")}
                  clearOnSelect={false}
                />
              </div>
              <div className="space-y-1.5">
                <Label>التاريخ</Label>
                <Input type="date" {...register("invoiceDate")} />
              </div>
              <div className="space-y-1.5">
                <Label>تاريخ الاستحقاق</Label>
                <Input type="date" {...register("dueDate")} />
              </div>
            </div>

            {/* Lines */}
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-right p-2 font-medium">الصنف</th>
                    <th className="text-right p-2 font-medium w-24">الكمية</th>
                    <th className="text-right p-2 font-medium w-28">السعر</th>
                    <th className="text-right p-2 font-medium w-20">خصم%</th>
                    <th className="text-right p-2 font-medium w-28">الإجمالي</th>
                    <th className="p-2 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((field, index) => {
                    const line = lines[index];
                    const lineTotal = Number(line?.quantity || 0) * Number(line?.unitPrice || 0) * (1 - Number(line?.discount || 0) / 100);
                    return (
                      <tr key={field.id} className="border-t">
                        <td className="p-1.5 min-w-[180px]">
                          <SmartSearch
                            mode="products"
                            placeholder="بحث (F2)"
                            onSelect={(r: SmartSearchResult) => {
                              setValue(`lines.${index}.productId`, r.id);
                              if (r.meta?.costPrice) setValue(`lines.${index}.unitPrice`, Number(r.meta.costPrice));
                            }}
                            className="[&_input]:h-8 [&_input]:text-xs"
                          />
                        </td>
                        <td className="p-1.5"><Input type="number" step="0.01" min="0.01" {...register(`lines.${index}.quantity`)} className="h-8 text-xs" /></td>
                        <td className="p-1.5"><MoneyInput value={Number(watch(`lines.${index}.unitPrice`) ?? 0)} onChange={v => setValue(`lines.${index}.unitPrice`, v)} className="h-8 text-xs" /></td>
                        <td className="p-1.5"><Input type="number" step="0.01" min="0" max="100" {...register(`lines.${index}.discount`)} className="h-8 text-xs" /></td>
                        <td className="p-1.5 text-left font-medium text-sm">{formatCurrency(lineTotal)}</td>
                        <td className="p-1.5">
                          {fields.length > 1 && (
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => remove(index)}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="p-2">
                <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => append({ productId: 0, quantity: 1, unitPrice: 0, discount: 0 })}>
                  <Plus className="w-3 h-3" />
                  إضافة صنف
                </Button>
              </div>
            </div>

            {/* Totals */}
            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">المجموع:</span><span>{formatCurrency(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">الضريبة (15%):</span><span>{formatCurrency(tax)}</span></div>
                <div className="flex justify-between font-bold text-base border-t pt-1.5"><span>الإجمالي:</span><span className="text-primary">{formatCurrency(total)}</span></div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Textarea {...register("notes")} rows={2} />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>إلغاء</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "جاري الحفظ..." : "حفظ أمر الشراء"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
