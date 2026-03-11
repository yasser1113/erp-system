import { useState } from "react";
import { useLocation } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Search, Warehouse, TrendingUp, TrendingDown, AlertTriangle, ArrowLeftRight } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useForm } from "react-hook-form";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

export default function Inventory() {
  const [, setLocation] = useLocation();
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [showAdjust, setShowAdjust] = useState(false);
  const [activeTab, setActiveTab] = useState("stock");

  const { data: warehouses } = trpc.inventory.getWarehouses.useQuery();
  // Multi-warehouse mode: show Transfer button only if enabled or >1 warehouse
  const { data: warehouseMode } = trpc.inventoryControl.getWarehouseMode.useQuery();
  const showTransferUI = warehouseMode?.showMultiWarehouseUI ?? false;
  const { data: stockData, isLoading, refetch } = trpc.inventory.getStock.useQuery({
    warehouseId: warehouseFilter !== "all" ? Number(warehouseFilter) : undefined,
  });
  const { data: movements, isLoading: movLoading } = trpc.inventory.getMovements.useQuery({
    warehouseId: warehouseFilter !== "all" ? Number(warehouseFilter) : undefined,
    page: 1,
    limit: 100,
  });

  const adjustMutation = trpc.inventory.adjust.useMutation({
    onSuccess: () => {
      toast.success("تم تعديل المخزون بنجاح");
      setShowAdjust(false);
      refetch();
    },
    onError: (e) => toast.error(`خطأ: ${e.message}`),
  });

  const { register, handleSubmit, reset, setValue, watch } = useForm({
    defaultValues: { productId: 0, warehouseId: 1, quantity: 0, type: "adjustment" as const, notes: "" }
  });

  const filteredStock = stockData?.filter(s =>
    !search || s.nameAr.toLowerCase().includes(search.toLowerCase()) ||
    s.code.toLowerCase().includes(search.toLowerCase())
  ) || [];

  const totalValue = filteredStock.reduce((sum, s) => sum + (s.quantity * s.avgCost), 0);
  const lowStockItems = filteredStock.filter(s => s.quantity <= s.minStock && s.minStock > 0);

  const movementTypeLabel: Record<string, { label: string; color: string }> = {
    in: { label: "وارد", color: "text-green-600" },
    out: { label: "صادر", color: "text-red-600" },
    return: { label: "مرتجع", color: "text-blue-600" },
    adjustment: { label: "تسوية", color: "text-orange-600" },
    transfer: { label: "تحويل", color: "text-purple-600" },
    disposal: { label: "إتلاف", color: "text-gray-600" },
  };

  return (
    <ERPLayout title="إدارة المخزون">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="إدارة المخزون"
          subtitle={`قيمة المخزون: ${formatCurrency(totalValue)} ريال`}
          onPrint={() => window.print()}
          onSearch={() => {}}
          extraActions={[
            ...(showTransferUI ? [{ label: 'تحويل مستودعات', icon: ArrowLeftRight, onClick: () => setLocation('/warehouse-transfer/new'), variant: 'outline' as const }] : []),
            { label: 'جلسة جرد', icon: ArrowLeftRight, onClick: () => setLocation('/stock-count/new'), variant: 'outline' as const },
            { label: 'تسوية مخزون', icon: ArrowLeftRight, onClick: () => setLocation('/inventory-adjustment/new'), variant: 'outline' as const },
            { label: 'بطاقة صنف', icon: ArrowLeftRight, onClick: () => setLocation('/item-movement-card'), variant: 'outline' as const },
          ]}
        />

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">إجمالي الأصناف</p>
            <p className="text-2xl font-bold">{filteredStock.length}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">قيمة المخزون</p>
            <p className="text-2xl font-bold text-blue-600">{formatCurrency(totalValue)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">أصناف منخفضة</p>
            <p className={cn("text-2xl font-bold", lowStockItems.length > 0 ? "text-orange-600" : "text-green-600")}>
              {lowStockItems.length}
            </p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-muted-foreground text-xs mb-1">المستودعات</p>
            <p className="text-2xl font-bold">{warehouses?.length || 0}</p>
          </CardContent></Card>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="بحث بالاسم أو الكود..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" />
          </div>
          <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue placeholder="جميع المستودعات" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">جميع المستودعات</SelectItem>
              {warehouses?.map(w => <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="stock">أرصدة المخزون</TabsTrigger>
            <TabsTrigger value="movements">حركة المخزون</TabsTrigger>
            <TabsTrigger value="lowstock">أصناف منخفضة ({lowStockItems.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="stock">
            <Card>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الكود</TableHead>
                      <TableHead className="text-right">الصنف</TableHead>
                      <TableHead className="text-right">المستودع</TableHead>
                      <TableHead className="text-right">الكمية</TableHead>
                      <TableHead className="text-right">متوسط التكلفة</TableHead>
                      <TableHead className="text-right">قيمة المخزون</TableHead>
                      <TableHead className="text-right">سعر البيع</TableHead>
                      <TableHead className="text-right">الحد الأدنى</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      [...Array(6)].map((_, i) => (
                        <TableRow key={i}>
                          {[...Array(9)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}
                        </TableRow>
                      ))
                    ) : filteredStock.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                          <Warehouse className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>لا توجد بيانات مخزون</p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredStock.map((item, i) => {
                        const isLow = item.quantity <= item.minStock && item.minStock > 0;
                        const isOut = item.quantity <= 0;
                        return (
                          <TableRow key={i} className={cn("hover:bg-muted/30", isLow && "bg-orange-50/50")}>
                            <TableCell className="font-mono text-sm">{item.code}</TableCell>
                            <TableCell>
                              <div>
                                <p className="font-medium text-sm">{item.nameAr}</p>
                                {item.barcode && <p className="text-xs text-muted-foreground font-mono">{item.barcode}</p>}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm">{item.warehouseName}</TableCell>
                            <TableCell>
                              <span className={cn("font-bold text-sm", isOut ? "text-red-600" : isLow ? "text-orange-600" : "text-green-600")}>
                                {item.quantity}
                              </span>
                            </TableCell>
                            <TableCell className="text-sm">{formatCurrency(item.avgCost)}</TableCell>
                            <TableCell className="text-sm font-medium">{formatCurrency(item.quantity * item.avgCost)}</TableCell>
                            <TableCell className="text-sm text-blue-600">{formatCurrency(item.retailPrice)}</TableCell>
                            <TableCell className="text-sm">{item.minStock}</TableCell>
                            <TableCell>
                              {isOut ? (
                                <Badge variant="destructive" className="text-xs">نفذ</Badge>
                              ) : isLow ? (
                                <Badge className="text-xs bg-orange-100 text-orange-800 hover:bg-orange-100">منخفض</Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs text-green-700 border-green-300">متوفر</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="movements">
            <Card>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">الصنف</TableHead>
                      <TableHead className="text-right">المستودع</TableHead>
                      <TableHead className="text-right">النوع</TableHead>
                      <TableHead className="text-right">الكمية</TableHead>
                      <TableHead className="text-right">التكلفة</TableHead>
                      <TableHead className="text-right">المرجع</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movLoading ? (
                      [...Array(5)].map((_, i) => (
                        <TableRow key={i}>
                          {[...Array(7)].map((_, j) => <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse" /></TableCell>)}
                        </TableRow>
                      ))
                    ) : movements?.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">لا توجد حركات مخزون</TableCell>
                      </TableRow>
                    ) : (
                      movements?.map((m, i) => {
                        const typeInfo = movementTypeLabel[m.type] || { label: m.type, color: "text-foreground" };
                        return (
                          <TableRow key={i} className="hover:bg-muted/30">
                            <TableCell className="text-sm">{new Date(m.createdAt).toLocaleDateString("ar-SA")}</TableCell>
                            <TableCell className="text-sm font-medium">{m.productName}</TableCell>
                            <TableCell className="text-sm">{m.warehouseName}</TableCell>
                            <TableCell>
                              <span className={cn("text-sm font-medium", typeInfo.color)}>{typeInfo.label}</span>
                            </TableCell>
                            <TableCell>
                              <span className={cn("font-bold text-sm", m.type === "out" || m.type === "disposal" ? "text-red-600" : "text-green-600")}>
                                {m.type === "out" || m.type === "disposal" ? "-" : "+"}{m.quantity}
                              </span>
                            </TableCell>
                            <TableCell className="text-sm">{formatCurrency(m.unitCost)}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{m.referenceType || "-"}</TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="lowstock">
            <Card>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الصنف</TableHead>
                      <TableHead className="text-right">المستودع</TableHead>
                      <TableHead className="text-right">الكمية الحالية</TableHead>
                      <TableHead className="text-right">الحد الأدنى</TableHead>
                      <TableHead className="text-right">النقص</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                          <div className="text-green-600">✓ جميع الأصناف فوق الحد الأدنى</div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      lowStockItems.map((item, i) => (
                        <TableRow key={i} className="bg-orange-50/50">
                          <TableCell>
                            <div>
                              <p className="font-medium text-sm">{item.nameAr}</p>
                              <p className="text-xs text-muted-foreground">{item.code}</p>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{item.warehouseName}</TableCell>
                          <TableCell>
                            <span className={cn("font-bold text-sm", item.quantity <= 0 ? "text-red-600" : "text-orange-600")}>
                              {item.quantity}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm">{item.minStock}</TableCell>
                          <TableCell className="text-sm font-medium text-red-600">
                            {Math.max(0, item.minStock - item.quantity)}
                          </TableCell>
                          <TableCell>
                            {item.quantity <= 0 ? (
                              <Badge variant="destructive" className="text-xs">نفذ المخزون</Badge>
                            ) : (
                              <Badge className="text-xs bg-orange-100 text-orange-800 hover:bg-orange-100">
                                <AlertTriangle className="w-3 h-3 ml-1" />منخفض
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Adjustment Dialog */}
      <Dialog open={showAdjust} onOpenChange={setShowAdjust}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تسوية المخزون</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(data => adjustMutation.mutate(data))} className="space-y-4">
            <div className="space-y-1.5">
              <Label>المستودع</Label>
              <Select onValueChange={v => setValue("warehouseId", Number(v))}>
                <SelectTrigger><SelectValue placeholder="اختر المستودع" /></SelectTrigger>
                <SelectContent>
                  {warehouses?.map(w => <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>الصنف</Label>
              <Select onValueChange={v => setValue("productId", Number(v))}>
                <SelectTrigger><SelectValue placeholder="اختر الصنف" /></SelectTrigger>
                <SelectContent>
                  {filteredStock.map(s => (
                    <SelectItem key={s.productId} value={String(s.productId)}>
                      {s.nameAr} (الكمية: {s.quantity})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>نوع التسوية</Label>
              <Select onValueChange={v => setValue("type", v as any)}>
                <SelectTrigger><SelectValue placeholder="اختر النوع" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="adjustment">تسوية مخزون</SelectItem>
                  <SelectItem value="disposal">إتلاف</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>الكمية (موجبة للإضافة، سالبة للخصم)</Label>
              <Input type="number" {...register("quantity", { required: true, valueAsNumber: true })} />
            </div>
            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Textarea {...register("notes")} rows={2} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowAdjust(false)}>إلغاء</Button>
              <Button type="submit" disabled={adjustMutation.isPending}>حفظ التسوية</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
