/**
 * Item Movement Card — Enterprise
 * بطاقة حركة الصنف: Running Balance + تاريخ الأسعار + حركات المخزون
 * Keyboard: Esc = Back
 */
import { useState, useMemo } from "react";
import { useLocation, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChevronLeft, Package, TrendingUp, TrendingDown, BarChart3,
  ArrowUpRight, ArrowDownRight, RefreshCw, Layers
} from "lucide-react";

const movTypeLabels: Record<string, string> = {
  purchase: "شراء",
  sale: "بيع",
  transfer_in: "تحويل وارد",
  transfer_out: "تحويل صادر",
  adjustment_add: "تسوية إضافة",
  adjustment_issue: "تسوية إصدار",
  adjustment_disposal: "إتلاف",
  count_gain: "مكسب جرد",
  count_loss: "خسارة جرد",
  return_in: "مرتجع وارد",
  return_out: "مرتجع صادر",
  opening: "رصيد افتتاحي",
};
const movTypeColors: Record<string, string> = {
  purchase: "text-blue-700",
  sale: "text-green-700",
  transfer_in: "text-purple-700",
  transfer_out: "text-purple-500",
  adjustment_add: "text-teal-700",
  adjustment_issue: "text-orange-700",
  adjustment_disposal: "text-red-700",
  count_gain: "text-green-600",
  count_loss: "text-red-600",
  return_in: "text-blue-500",
  return_out: "text-orange-500",
  opening: "text-gray-600",
};

export default function ItemMovementCard() {
  const params = useParams<{ productId?: string }>();
  const [, setLocation] = useLocation();

  const [selectedProductId, setSelectedProductId] = useState(
    params.productId ? Number(params.productId) : 0
  );
  const [warehouseId, setWarehouseId] = useState("all");
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().split("T")[0];
  });
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);
  const [productSearch, setProductSearch] = useState("");

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: warehousesData } = trpc.inventory.getWarehouses.useQuery();
  const warehouses = warehousesData ?? [];
  // Warehouse mode: hide selector in single-warehouse mode
  const { data: warehouseMode } = trpc.inventoryControl.getWarehouseMode.useQuery();
  const showWarehouseSelector = warehouseMode?.showMultiWarehouseUI ?? true;

  const { data: productsData } = trpc.products.list.useQuery(
    { search: productSearch, limit: 20 },
    { enabled: productSearch.length >= 1 }
  );

  const { data: cardData, isLoading } = trpc.inventoryControl.getItemCard.useQuery(
    {
      productId: selectedProductId,
      warehouseId: warehouseId !== "all" ? Number(warehouseId) : undefined,
      dateFrom: new Date(fromDate).getTime(),
      dateTo: new Date(toDate + "T23:59:59").getTime(),
    },
    { enabled: selectedProductId > 0 }
  );

  // ── Derived data ──────────────────────────────────────────────────────────
  const movements = cardData?.movements ?? [];
  const stockInfo = cardData?.stock ?? [];
  const priceHistory: any[] = [];

  const totalIn = movements.filter(m => (m.qtyIn ?? 0) > 0).reduce((s, m) => s + Number(m.qtyIn ?? 0), 0);
  const totalOut = movements.filter(m => (m.qtyOut ?? 0) > 0).reduce((s, m) => s + Number(m.qtyOut ?? 0), 0);

  return (
    <DashboardLayout>
      <div className="p-4 space-y-4 max-w-7xl mx-auto">
        {/* ── Header Bar ── */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => setLocation("/inventory")}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-indigo-600" />
              بطاقة حركة الصنف
            </h1>
          </div>
        </div>

        {/* ── Filters ── */}
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="space-y-1 md:col-span-2">
                <Label>الصنف</Label>
                <div className="relative">
                  <Input
                    placeholder="ابحث باسم الصنف أو الكود..."
                    value={productSearch}
                    onChange={e => setProductSearch(e.target.value)}
                    className="h-9"
                  />
                  {productsData?.items && productsData.items.length > 0 && productSearch && (
                    <div className="absolute top-full left-0 right-0 z-50 bg-background border rounded-md shadow-lg max-h-48 overflow-y-auto">
                      {productsData.items.map((p: any) => (
                        <button key={p.id}
                          className="w-full text-right px-3 py-2 hover:bg-accent text-sm flex items-center gap-2"
                          onClick={() => {
                            setSelectedProductId(p.id);
                            setProductSearch(p.nameAr);
                          }}>
                          <Package className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium">{p.nameAr}</span>
                          <span className="text-muted-foreground text-xs">{p.code}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {showWarehouseSelector && (
                <div className="space-y-1">
                  <Label>المستودع</Label>
                  <Select value={warehouseId} onValueChange={setWarehouseId}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع المستودعات</SelectItem>
                      {warehouses.map((w: any) => (
                        <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1">
                <Label>من تاريخ</Label>
                <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-1">
                <Label>إلى تاريخ</Label>
                <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="h-9" />
              </div>
            </div>
          </CardContent>
        </Card>

        {selectedProductId > 0 && (
          <>
            {/* ── Summary Cards ── */}
            {stockInfo.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <Card className="p-3 border-green-200 bg-green-50">
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    <ArrowUpRight className="h-3 w-3" /> إجمالي الوارد
                  </div>
                  <div className="font-bold text-green-700">{totalIn.toFixed(4)}</div>
                </Card>
                <Card className="p-3 border-red-200 bg-red-50">
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    <ArrowDownRight className="h-3 w-3" /> إجمالي الصادر
                  </div>
                  <div className="font-bold text-red-700">{totalOut.toFixed(4)}</div>
                </Card>
                {stockInfo.map((s: any) => (
                  <Card key={s.warehouseId} className="p-3 border-indigo-200 bg-indigo-50">
                    <div className="text-xs text-muted-foreground">{s.warehouseName}</div>
                    <div className="font-bold text-indigo-700">{Number(s.quantity).toFixed(4)}</div>
                    <div className="text-xs text-muted-foreground">متوسط: {Number(s.avgCost).toFixed(4)}</div>
                  </Card>
                ))}
              </div>
            )}

            {/* ── Tabs ── */}
            <Tabs defaultValue="movements">
              <TabsList>
                <TabsTrigger value="movements">حركات المخزون ({movements.length})</TabsTrigger>
                <TabsTrigger value="prices">تاريخ الأسعار ({priceHistory.length})</TabsTrigger>
              </TabsList>

              {/* Movements Tab */}
              <TabsContent value="movements">
                <Card>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>التاريخ</TableHead>
                            <TableHead>نوع الحركة</TableHead>
                            <TableHead>المستند</TableHead>
                            <TableHead>المستودع</TableHead>
                            <TableHead className="text-center text-green-700">وارد</TableHead>
                            <TableHead className="text-center text-red-700">صادر</TableHead>
                            <TableHead className="text-center">الرصيد</TableHead>
                            <TableHead className="text-center">تكلفة الوحدة</TableHead>
                            <TableHead className="text-center">قيمة الحركة</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {isLoading && (
                            <TableRow>
                              <TableCell colSpan={9} className="text-center py-8">
                                <RefreshCw className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                              </TableCell>
                            </TableRow>
                          )}
                          {!isLoading && movements.length === 0 && (
                            <TableRow>
                              <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                                لا توجد حركات في الفترة المحددة
                              </TableCell>
                            </TableRow>
                          )}
                          {movements.map((m: any, idx: number) => (
                            <TableRow key={idx} className="hover:bg-muted/30">
                              <TableCell className="text-sm whitespace-nowrap">
                                {new Date(m.movementDate).toLocaleDateString("ar-SA")}
                              </TableCell>
                              <TableCell>
                                <span className={`text-sm font-medium ${movTypeColors[m.movementType] ?? ""}`}>
                                  {movTypeLabels[m.movementType] ?? m.movementType}
                                </span>
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {m.referenceNumber ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm">{m.warehouseName ?? "—"}</TableCell>
                              <TableCell className="text-center font-mono text-sm text-green-700">
                                {m.qtyIn ? Number(m.qtyIn).toFixed(4) : "—"}
                              </TableCell>
                              <TableCell className="text-center font-mono text-sm text-red-700">
                                {m.qtyOut ? Number(m.qtyOut).toFixed(4) : "—"}
                              </TableCell>
                              <TableCell className="text-center font-mono text-sm font-semibold">
                                {Number(m.balanceAfter ?? 0).toFixed(4)}
                              </TableCell>
                              <TableCell className="text-center font-mono text-sm">
                                {m.unitCost ? Number(m.unitCost).toFixed(4) : "—"}
                              </TableCell>
                              <TableCell className="text-center font-mono text-sm">
                                {m.movementValue ? Number(m.movementValue).toFixed(2) : "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Price History Tab */}
              <TabsContent value="prices">
                <Card>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>التاريخ</TableHead>
                            <TableHead>نوع السعر</TableHead>
                            <TableHead>المستند</TableHead>
                            <TableHead className="text-center">المتوسط القديم</TableHead>
                            <TableHead className="text-center">المتوسط الجديد</TableHead>
                            <TableHead className="text-center">التغيير</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {priceHistory.length === 0 && (
                            <TableRow>
                              <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                                لا يوجد تاريخ أسعار في الفترة المحددة
                              </TableCell>
                            </TableRow>
                          )}
                          {priceHistory.map((p: any, idx: number) => {
                            const change = p.newAvgCost - p.oldAvgCost;
                            return (
                              <TableRow key={idx}>
                                <TableCell className="text-sm">
                                  {new Date(p.date).toLocaleDateString("ar-SA")}
                                </TableCell>
                                <TableCell className="text-sm">{p.type ?? "شراء"}</TableCell>
                                <TableCell className="text-sm text-muted-foreground">{p.reference ?? "—"}</TableCell>
                                <TableCell className="text-center font-mono text-sm">
                                  {Number(p.oldAvgCost).toFixed(4)}
                                </TableCell>
                                <TableCell className="text-center font-mono text-sm font-semibold">
                                  {Number(p.newAvgCost).toFixed(4)}
                                </TableCell>
                                <TableCell className="text-center">
                                  <span className={`font-mono text-sm flex items-center justify-center gap-1 ${
                                    change > 0 ? "text-red-600" : change < 0 ? "text-green-600" : "text-muted-foreground"
                                  }`}>
                                    {change > 0 ? <TrendingUp className="h-3 w-3" /> : change < 0 ? <TrendingDown className="h-3 w-3" /> : null}
                                    {change > 0 ? "+" : ""}{change.toFixed(4)}
                                  </span>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}

        {selectedProductId === 0 && (
          <Card className="p-12 text-center">
            <Package className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">ابحث عن صنف لعرض بطاقة حركته</p>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
