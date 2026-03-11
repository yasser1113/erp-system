import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportToExcel, printReport, buildTableHtml } from "@/lib/exportUtils";
import { FileSpreadsheet, Printer, Search, TrendingUp, TrendingDown, ArrowUpDown } from "lucide-react";

const movementTypeLabel: Record<string, { label: string; color: string; dir: "in" | "out" }> = {
  purchase:       { label: "شراء",       color: "bg-green-100 text-green-800",  dir: "in" },
  sale:           { label: "بيع",         color: "bg-red-100 text-red-800",      dir: "out" },
  return_in:      { label: "مرتجع وارد", color: "bg-blue-100 text-blue-800",   dir: "in" },
  return_out:     { label: "مرتجع صادر", color: "bg-orange-100 text-orange-800", dir: "out" },
  adjustment_in:  { label: "تسوية +",    color: "bg-teal-100 text-teal-800",    dir: "in" },
  adjustment_out: { label: "تسوية -",    color: "bg-yellow-100 text-yellow-800", dir: "out" },
  disposal:       { label: "إتلاف",       color: "bg-gray-100 text-gray-800",    dir: "out" },
  transfer_in:    { label: "تحويل وارد", color: "bg-purple-100 text-purple-800", dir: "in" },
  transfer_out:   { label: "تحويل صادر", color: "bg-pink-100 text-pink-800",    dir: "out" },
};

export default function StockCard() {
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const { data: products } = trpc.inventory.getStock.useQuery({});
  const { data: stockCard, isLoading } = trpc.reports.getStockCard.useQuery(
    {
      productId: selectedProductId!,
      fromDate: fromDate ? new Date(fromDate) : undefined,
      toDate: toDate ? new Date(toDate) : undefined,
    },
    { enabled: !!selectedProductId }
  );

  const filteredProducts = ((products as any[]) ?? [])?.filter((p: any) =>
    p.nameAr?.includes(searchTerm) || p.code?.includes(searchTerm) || p.barcode?.includes(searchTerm)
  ) ?? [];

  const selectedProduct = (products as any[])?.find((p: any) => p.id === selectedProductId);

  const handleExport = () => {
    if (!stockCard) return;
    const rows = stockCard.rows.map((r: any) => ({
      "التاريخ": new Date(r.createdAt).toLocaleDateString("ar-SA"),
      "نوع الحركة": movementTypeLabel[r.movementType]?.label ?? r.movementType,
      "المرجع": r.referenceNumber ?? "",
      "وارد": movementTypeLabel[r.movementType]?.dir === "in" ? r.quantity : "",
      "صادر": movementTypeLabel[r.movementType]?.dir === "out" ? r.quantity : "",
      "الرصيد": r.balanceAfter,
      "سعر الوحدة": r.unitCost,
      "الإجمالي": r.totalCost,
      "المستودع": r.warehouseName ?? "",
    }));
    const columns = Object.keys(rows[0] || {}).map(k => ({ key: k, header: k }));
    exportToExcel(rows, columns, `كارت_صنف_${selectedProduct?.nameAr ?? selectedProductId}`);
  };

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">كارت الصنف</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!stockCard}>
            <FileSpreadsheet className="h-4 w-4 ml-1" /> تصدير Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => { if (stockCard) { const el = document.getElementById('stock-card-table'); printReport(`كارت صنف: ${selectedProduct?.nameAr ?? ""}`, el?.outerHTML ?? ''); } }} disabled={!stockCard}>
            <Printer className="h-4 w-4 ml-1" /> طباعة
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="relative">
              <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="بحث عن صنف..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="pr-9"
              />
            </div>
            <Select
              value={selectedProductId ? String(selectedProductId) : ""}
              onValueChange={v => setSelectedProductId(Number(v))}
            >
              <SelectTrigger>
                <SelectValue placeholder="اختر الصنف" />
              </SelectTrigger>
              <SelectContent>
                {filteredProducts.map((p: any) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.code} - {p.nameAr}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} placeholder="من تاريخ" />
            <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} placeholder="إلى تاريخ" />
          </div>
        </CardContent>
      </Card>

      {/* Product Summary */}
      {selectedProduct && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">الصنف</p>
              <p className="font-bold text-lg">{selectedProduct.nameAr}</p>
              <p className="text-sm text-muted-foreground">{selectedProduct.code}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">الرصيد الحالي</p>
              <p className="font-bold text-2xl text-blue-600">{Number(selectedProduct.currentStock ?? 0).toLocaleString()}</p>
              <p className="text-sm text-muted-foreground">{selectedProduct.unit}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">متوسط التكلفة</p>
              <p className="font-bold text-2xl text-green-600">{Number(selectedProduct.avgCost ?? 0).toLocaleString("ar-SA", { minimumFractionDigits: 2 })}</p>
              <p className="text-sm text-muted-foreground">ريال / وحدة</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">عدد الحركات</p>
              <p className="font-bold text-2xl text-purple-600">{stockCard?.rows?.length ?? 0}</p>
              <p className="text-sm text-muted-foreground">حركة</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Stock Card Table */}
      {selectedProductId && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowUpDown className="h-5 w-5" />
              حركات المخزون {selectedProduct ? `- ${selectedProduct.nameAr}` : ""}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
            ) : !stockCard?.rows?.length ? (
              <div className="text-center py-8 text-muted-foreground">لا توجد حركات مخزون مسجلة لهذا الصنف</div>
            ) : (
              <div className="overflow-x-auto">
                <table id="stock-card-table" className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-muted">
                      <th className="border px-3 py-2 text-right">التاريخ</th>
                      <th className="border px-3 py-2 text-right">نوع الحركة</th>
                      <th className="border px-3 py-2 text-right">المرجع</th>
                      <th className="border px-3 py-2 text-center text-green-700">وارد</th>
                      <th className="border px-3 py-2 text-center text-red-700">صادر</th>
                      <th className="border px-3 py-2 text-center font-bold">الرصيد</th>
                      <th className="border px-3 py-2 text-right">سعر الوحدة</th>
                      <th className="border px-3 py-2 text-right">الإجمالي</th>
                      <th className="border px-3 py-2 text-right">المستودع</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Opening balance row */}
                    <tr className="bg-yellow-50 font-semibold">
                      <td className="border px-3 py-2" colSpan={5}>رصيد أول المدة</td>
                      <td className="border px-3 py-2 text-center font-bold">{stockCard.openingBalance.toLocaleString()}</td>
                      <td className="border px-3 py-2" colSpan={3}></td>
                    </tr>
                    {stockCard.rows.map((row: any) => {
                      const mt = movementTypeLabel[row.movementType];
                      const isIn = mt?.dir === "in";
                      return (
                        <tr key={row.id} className="hover:bg-muted/50">
                          <td className="border px-3 py-2">{new Date(row.createdAt).toLocaleDateString("ar-SA")}</td>
                          <td className="border px-3 py-2">
                            <Badge className={mt?.color ?? ""}>{mt?.label ?? row.movementType}</Badge>
                          </td>
                          <td className="border px-3 py-2 text-muted-foreground">{row.referenceNumber ?? "-"}</td>
                          <td className="border px-3 py-2 text-center text-green-700 font-medium">
                            {isIn ? row.quantity.toLocaleString() : ""}
                          </td>
                          <td className="border px-3 py-2 text-center text-red-700 font-medium">
                            {!isIn ? row.quantity.toLocaleString() : ""}
                          </td>
                          <td className="border px-3 py-2 text-center font-bold text-blue-700">
                            {row.balanceAfter.toLocaleString()}
                          </td>
                          <td className="border px-3 py-2 text-left">{row.unitCost.toLocaleString("ar-SA", { minimumFractionDigits: 2 })}</td>
                          <td className="border px-3 py-2 text-left">{row.totalCost.toLocaleString("ar-SA", { minimumFractionDigits: 2 })}</td>
                          <td className="border px-3 py-2 text-muted-foreground">{row.warehouseName ?? "-"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {!selectedProductId && (
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground">
            <ArrowUpDown className="h-12 w-12 mx-auto mb-4 opacity-30" />
            <p className="text-lg">اختر صنفاً لعرض كارت الحركات</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
