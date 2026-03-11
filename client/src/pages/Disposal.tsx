import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Trash2, Plus, AlertTriangle, CheckCircle, X, Eye } from "lucide-react";

interface DisposalLine { productId: number; productName: string; quantity: number; notes: string; }

export default function Disposal() {
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [lines, setLines] = useState<DisposalLine[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>("");
  const [reason, setReason] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { data: disposalData, refetch } = trpc.disposal.list.useQuery({ page: 1, limit: 20, status: statusFilter || undefined });
  const { data: detail } = trpc.disposal.getById.useQuery({ id: selectedId! }, { enabled: !!selectedId });
  const { data: warehouses } = trpc.inventory.getWarehouses.useQuery();
  const { data: productsData } = trpc.products.list.useQuery({ search: productSearch, limit: 20 });

  const createMutation = trpc.disposal.create.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إنشاء مذكرة الإتلاف ${data.noteNumber}`);
      setShowCreate(false);
      setLines([]);
      setWarehouseId("");
      setReason("");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const postMutation = trpc.disposal.post.useMutation({
    onSuccess: () => { toast.success("تم ترحيل مذكرة الإتلاف وخصم المخزون"); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const cancelMutation = trpc.disposal.cancel.useMutation({
    onSuccess: () => { toast.success("تم إلغاء المذكرة"); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const addLine = (product: any) => {
    if (lines.find(l => l.productId === product.id)) return;
    setLines(prev => [...prev, { productId: product.id, productName: product.nameAr, quantity: 1, notes: "" }]);
    setProductSearch("");
  };

  const updateLine = (idx: number, field: keyof DisposalLine, value: any) => {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: value } : l));
  };

  const removeLine = (idx: number) => setLines(prev => prev.filter((_, i) => i !== idx));

  const handleCreate = () => {
    if (!warehouseId) return toast.error("يرجى اختيار المستودع");
    if (lines.length === 0) return toast.error("يرجى إضافة صنف واحد على الأقل");
    createMutation.mutate({
      warehouseId: Number(warehouseId),
      reason,
      lines: lines.map(l => ({ productId: l.productId, quantity: l.quantity, notes: l.notes })),
    });
  };

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; variant: any }> = {
      draft: { label: "مسودة", variant: "secondary" },
      posted: { label: "مرحّلة", variant: "default" },
      cancelled: { label: "ملغاة", variant: "destructive" },
    };
    const s = map[status] ?? { label: status, variant: "outline" };
    return <Badge variant={s.variant}>{s.label}</Badge>;
  };

  const notes = disposalData?.data ?? [];

  return (
    <ERPLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">مذكرات الإتلاف</h1>
            <p className="text-muted-foreground text-sm mt-1">إدارة إتلاف المخزون التالف أو المنتهي الصلاحية</p>
          </div>
          <Button onClick={() => setShowCreate(true)} className="gap-2">
            <Plus className="h-4 w-4" /> مذكرة إتلاف جديدة
          </Button>
        </div>

        {/* فلتر الحالة */}
        <div className="flex gap-2">
          {["", "draft", "posted", "cancelled"].map(s => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
            >
              {s === "" ? "الكل" : s === "draft" ? "مسودة" : s === "posted" ? "مرحّلة" : "ملغاة"}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* قائمة المذكرات */}
          <div className="lg:col-span-1 space-y-2">
            {notes.map((note: any) => (
              <Card
                key={note.id}
                className={`cursor-pointer transition-all hover:shadow-md ${selectedId === note.id ? "ring-2 ring-primary" : ""}`}
                onClick={() => setSelectedId(note.id)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-sm font-semibold">{note.noteNumber}</span>
                    {statusBadge(note.status)}
                  </div>
                  <p className="text-sm text-muted-foreground">{note.warehouseName}</p>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-xs text-muted-foreground">
                      {new Date(note.createdAt).toLocaleDateString("ar-SA")}
                    </span>
                    <span className="text-sm font-medium text-red-600">
                      {Number(note.totalCost).toLocaleString("ar-SA")} ر.س
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
            {notes.length === 0 && (
              <div className="text-center py-12 text-muted-foreground">
                <Trash2 className="h-10 w-10 mx-auto mb-2 opacity-30" />
                <p>لا توجد مذكرات إتلاف</p>
              </div>
            )}
          </div>

          {/* تفاصيل المذكرة */}
          <div className="lg:col-span-2">
            {selectedId && detail ? (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      {detail.noteNumber}
                    </CardTitle>
                    <div className="flex gap-2">
                      {detail.status === "draft" && (
                        <>
                          <Button
                            size="sm"
                            variant="default"
                            className="gap-1"
                            onClick={() => postMutation.mutate({ id: detail.id })}
                            disabled={postMutation.isPending}
                          >
                            <CheckCircle className="h-4 w-4" /> ترحيل
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="gap-1"
                            onClick={() => cancelMutation.mutate({ id: detail.id })}
                          >
                            <X className="h-4 w-4" /> إلغاء
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">المستودع</p>
                      <p className="font-medium">{detail.warehouseName}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">الحالة</p>
                      {statusBadge(detail.status)}
                    </div>
                    <div>
                      <p className="text-muted-foreground">إجمالي التكلفة</p>
                      <p className="font-bold text-red-600">{Number(detail.totalCost).toLocaleString("ar-SA")} ر.س</p>
                    </div>
                  </div>
                  {detail.reason && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
                      <p className="text-sm text-amber-800 dark:text-amber-200"><strong>السبب:</strong> {detail.reason}</p>
                    </div>
                  )}
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="text-right py-2">الصنف</th>
                        <th className="text-right py-2">الكمية</th>
                        <th className="text-right py-2">تكلفة الوحدة</th>
                        <th className="text-right py-2">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.lines ?? []).map((line: any) => (
                        <tr key={line.id} className="border-b">
                          <td className="py-2">{line.nameAr}</td>
                          <td className="py-2">{line.quantity}</td>
                          <td className="py-2">{Number(line.costSnapshot).toLocaleString("ar-SA")}</td>
                          <td className="py-2 font-medium text-red-600">{Number(line.lineTotal).toLocaleString("ar-SA")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            ) : (
              <div className="flex items-center justify-center h-64 text-muted-foreground">
                <div className="text-center">
                  <Eye className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>اختر مذكرة لعرض تفاصيلها</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* نافذة إنشاء مذكرة */}
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogContent className="max-w-2xl" dir="rtl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                إنشاء مذكرة إتلاف جديدة
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>المستودع *</Label>
                  <Select value={warehouseId} onValueChange={setWarehouseId}>
                    <SelectTrigger><SelectValue placeholder="اختر المستودع" /></SelectTrigger>
                    <SelectContent>
                      {(warehouses ?? []).map((w: any) => (
                        <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>سبب الإتلاف</Label>
                  <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="مثال: منتهي الصلاحية، تالف..." className="text-right" />
                </div>
              </div>

              {/* بحث الأصناف */}
              <div>
                <Label>إضافة صنف</Label>
                <Input
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  placeholder="ابحث عن صنف..."
                  className="text-right"
                />
                {productSearch && (
                  <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto">
                    {(productsData?.items ?? []).map((p: any) => (
                      <button
                        key={p.id}
                        className="w-full text-right px-3 py-2 hover:bg-muted text-sm flex justify-between"
                        onClick={() => addLine(p)}
                      >
                        <span>{p.nameAr}</span>
                        <span className="text-muted-foreground">{p.sku}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* بنود الإتلاف */}
              {lines.length > 0 && (
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-right p-2">الصنف</th>
                        <th className="text-right p-2 w-24">الكمية</th>
                        <th className="text-right p-2">ملاحظات</th>
                        <th className="p-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line, idx) => (
                        <tr key={idx} className="border-t">
                          <td className="p-2">{line.productName}</td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min="0.001"
                              step="0.001"
                              value={line.quantity}
                              onChange={e => updateLine(idx, "quantity", Number(e.target.value))}
                              className="h-7 w-20 text-sm"
                            />
                          </td>
                          <td className="p-2">
                            <Input
                              value={line.notes}
                              onChange={e => updateLine(idx, "notes", e.target.value)}
                              placeholder="ملاحظة..."
                              className="h-7 text-sm"
                            />
                          </td>
                          <td className="p-2">
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => removeLine(idx)}>
                              <X className="h-3 w-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}>إلغاء</Button>
              <Button onClick={handleCreate} disabled={createMutation.isPending} className="gap-2">
                <Trash2 className="h-4 w-4" />
                {createMutation.isPending ? "جاري الإنشاء..." : "إنشاء المذكرة"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </ERPLayout>
  );
}
