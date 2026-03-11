import { useState, useEffect, useRef, useCallback } from "react";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Plus, Trash2, Save, CheckCircle, ArrowRight, Search, Package, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";

type ScreenMode = "create" | "view" | "edit";

function ModeBadge({ mode }: { mode: ScreenMode }) {
  if (mode === "view") {
    return (
      <Badge className="text-xs px-2 py-0.5 bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 border-0">
        🔵 عرض
      </Badge>
    );
  }
  if (mode === "edit") {
    return (
      <Badge className="text-xs px-2 py-0.5 bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border-0">
        🟢 تعديل
      </Badge>
    );
  }
  return (
    <Badge className="text-xs px-2 py-0.5 bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200 border-0">
      🟠 جديد
    </Badge>
  );
}

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

interface InvoiceLine {
  id: string;
  productId: number;
  productCode: string;
  productName: string;
  itemType: string;
  unitId: number;
  unitName: string;
  unitConversionRatio: number;
  qty: number;
  unitCost: number;
  discountPercent: number;
  vatPercent: number;
  lineTotal: number;
  vatAmount: number;
  netTotal: number;
}

export default function PurchaseCreate() {
  const [, navigate] = useLocation();

  // ── Screen Mode (Blueprint v1) ────────────────────────────────────────────
  const [screenMode] = useState<ScreenMode>("create");

  // ── Dirty State (Blueprint v1) ────────────────────────────────────────────
  const [isDirty, setIsDirty] = useState(false);
  const [showDirtyDialog, setShowDirtyDialog] = useState(false);
  const [dirtyConfirmCallback, setDirtyConfirmCallback] = useState<(() => void) | null>(null);

  const markDirty = useCallback(() => setIsDirty(true), []);

  const confirmDiscardChanges = useCallback((onConfirm: () => void) => {
    if (!isDirty) { onConfirm(); return; }
    setDirtyConfirmCallback(() => onConfirm);
    setShowDirtyDialog(true);
  }, [isDirty]);

  // Header state
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [paymentType, setPaymentType] = useState<"cash" | "credit">("cash");
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState("");
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [additionalExpenses, setAdditionalExpenses] = useState(0);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [invoiceType, setInvoiceType] = useState<"purchase" | "return">("purchase");

  // Search state
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<any[]>([]);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // PIN dialog
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pin, setPin] = useState("");
  const [pendingAction, setPendingAction] = useState<"post" | null>(null);

  // Queries
  const { data: suppliersData } = trpc.suppliers.list.useQuery({ limit: 200 });
  const { data: warehousesData } = trpc.inventory.getWarehouses.useQuery();
  const { data: settingsData } = trpc.settings.getAll.useQuery();

  const searchProducts = trpc.products.list.useQuery(
    { search: productSearch, limit: 10 },
    { enabled: productSearch.length >= 1 }
  );

  const createMutation = trpc.purchases.create.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إنشاء فاتورة المشتريات ${data.invoiceNumber}`);
      navigate("/purchases");
    },
    onError: (e: any) => {
      if (e.message?.includes("PIN") || e.message?.includes("مشرف")) {
        setShowPinDialog(true);
      } else {
        toast.error(`خطأ: ${e.message}`);
      }
    },
  });

  // Auto-set due date when payment type or supplier changes
  useEffect(() => {
    if (paymentType === "credit" && supplierId) {
      const supplier = suppliersData?.data.find(s => s.id === supplierId);
      const days = Number(supplier?.creditDays || supplier?.paymentTerms || 30);
      const due = new Date(invoiceDate);
      due.setDate(due.getDate() + days);
      setDueDate(due.toISOString().split("T")[0]);
    } else {
      setDueDate("");
    }
  }, [paymentType, supplierId, invoiceDate, suppliersData]);

  // Product search
  useEffect(() => {
    if (searchProducts.data) {
      setProductResults((searchProducts.data as any).items || []);
    }
  }, [searchProducts.data]);

  const addLine = (product: any, unit?: any) => {
    const selectedUnit = unit || product.units?.[0] || { id: product.baseUnitId, name: product.baseUnitName, conversionRatio: 1 };
    const newLine: InvoiceLine = {
      id: crypto.randomUUID(),
      productId: product.id,
      productCode: product.code,
      productName: product.nameAr,
      itemType: product.itemType || "stock",
      unitId: selectedUnit.id,
      unitName: selectedUnit.name,
      unitConversionRatio: Number(selectedUnit.conversionRatio || 1),
      qty: 1,
      unitCost: Number(product.costPrice || 0),
      discountPercent: 0,
      vatPercent: 15,
      lineTotal: Number(product.costPrice || 0),
      vatAmount: Number(product.costPrice || 0) * 0.15,
      netTotal: Number(product.costPrice || 0) * 1.15,
    };
    setLines(prev => [...prev, newLine]);
    markDirty();
    setProductSearch("");
    setShowProductSearch(false);
    setProductResults([]);
  };

  const updateLine = (id: string, field: keyof InvoiceLine, value: any) => {
    setLines(prev => prev.map(line => {
      if (line.id !== id) return line;
      const updated = { ...line, [field]: value };
      // Recalculate totals
      const lineTotal = updated.qty * updated.unitCost * (1 - updated.discountPercent / 100);
      const vatAmount = lineTotal * (updated.vatPercent / 100);
      return { ...updated, lineTotal, vatAmount, netTotal: lineTotal + vatAmount };
    }));
    markDirty();
  };

  const removeLine = (id: string) => { setLines(prev => prev.filter(l => l.id !== id)); markDirty(); };

  // Totals
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const totalVat = lines.reduce((s, l) => s + l.vatAmount, 0);
  const grandTotal = subtotal + totalVat + additionalExpenses;

  const selectedSupplier = suppliersData?.data.find(s => s.id === supplierId);

  const handleSave = (post: boolean, supervisorPin?: string) => {
    if (!supplierId) { toast.error("يرجى اختيار المورد"); return; }
    if (lines.length === 0) { toast.error("يرجى إضافة صنف واحد على الأقل"); return; }
    if (paymentType === "credit" && !selectedSupplier?.allowCreditPurchases) {
      toast.error("هذا المورد لا يسمح بالشراء الآجل");
      return;
    }

    createMutation.mutate({
      supplierId,
      warehouseId: warehouseId !== null && warehouseId !== undefined ? warehouseId : 1,
      paymentMethod: paymentType as any,
      invoiceDate: new Date(invoiceDate),
      dueDate: dueDate ? new Date(dueDate) : undefined,
      notes: notes || undefined,
      additionalExpenses,
      subtotal,
      taxAmount: totalVat,
      totalAmount: grandTotal,
      lines: lines.map(l => ({
        productId: l.productId,
        unitId: l.unitId,
        unitName: l.unitName,
        unitConversionRatio: l.unitConversionRatio,
        quantity: l.qty,
        unitCost: l.unitCost,
        discountPercent: l.discountPercent,
        taxRate: l.vatPercent,
        taxAmount: l.vatAmount,
        lineTotal: l.lineTotal,
        netTotal: l.netTotal,
      })),
    });
  };

  // ── Navigation handlers (Blueprint v1) ────────────────────────────────────
  const handleNew = useCallback(() => navigate("/purchases/new"), [navigate]);
  const handleBack = useCallback(() => navigate("/purchases"), [navigate]);

  // ── Keyboard shortcuts (Blueprint v1) ─────────────────────────────────────
  useKeyboardShortcuts({
    scope: "ITEM_FORM",
    mode: screenMode,
    isDirty,
    confirmDiscardChanges,
    toast: (msg: string) => toast(msg),
    onNew: () => confirmDiscardChanges(handleNew),
    onEdit: () => toast("الفاتورة في وضع الإنشاء"),
    onSave: () => handleSave(false),
    onBack: handleBack,
    enabled: !showPinDialog && !showDirtyDialog,
  });


  return (
    <ERPLayout title="فاتورة مشتريات جديدة">
      <div className="p-4 lg:p-6 space-y-5" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => confirmDiscardChanges(handleBack)} className="h-8 w-8 p-0">
              <ArrowRight className="w-4 h-4" />
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">فاتورة مشتريات جديدة</h1>
                <ModeBadge mode={screenMode} />
                {isDirty && <span className="text-xs text-orange-500 font-medium">• تغييرات غير محفوظة</span>}
              </div>
              <p className="text-muted-foreground text-sm">أدخل بيانات الفاتورة</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => handleSave(false)} disabled={createMutation.isPending}>
              <Save className="w-4 h-4 ml-1" />
              حفظ مسودة
            </Button>
            <Button onClick={() => handleSave(true)} disabled={createMutation.isPending} className="gap-2">
              <CheckCircle className="w-4 h-4" />
              ترحيل الفاتورة
            </Button>
          </div>
        </div>

        {/* Supplier blocked warning */}
        {selectedSupplier?.blockSupplier && (
          <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <span className="font-medium">تحذير: هذا المورد محظور. لا يمكن إنشاء معاملات معه.</span>
          </div>
        )}

        {/* Invoice Header */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">بيانات الفاتورة</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Supplier */}
              <div className="col-span-2 space-y-1.5">
                <Label>المورد *</Label>
                <Select value={supplierId?.toString() || ""} onValueChange={v => { setSupplierId(Number(v)); markDirty(); }}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر المورد..." />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliersData?.data.map(s => (
                      <SelectItem key={s.id} value={s.id.toString()}>
                        <span className={cn(s.blockSupplier && "text-red-500")}>
                          {s.code} — {s.nameAr}
                          {s.blockSupplier && " 🚫"}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedSupplier && (
                  <div className="flex gap-2 mt-1">
                    <Badge variant="outline" className="text-xs">رصيد: {formatCurrency(Number(selectedSupplier.balance || 0))}</Badge>
                    {selectedSupplier.taxNumber && <Badge variant="outline" className="text-xs">ضريبي: {selectedSupplier.taxNumber}</Badge>}
                  </div>
                )}
              </div>

              {/* Invoice Type */}
              <div className="space-y-1.5">
                <Label>نوع الفاتورة</Label>
                <Select value={invoiceType} onValueChange={(v: any) => { setInvoiceType(v); markDirty(); }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="purchase">فاتورة مشتريات</SelectItem>
                    <SelectItem value="return">مرتجع مشتريات</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Payment Type */}
              <div className="space-y-1.5">
                <Label>طريقة الدفع</Label>
                <Select value={paymentType} onValueChange={(v: any) => { setPaymentType(v); markDirty(); }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">نقدي</SelectItem>
                    <SelectItem value="credit">آجل</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Invoice Date */}
              <div className="space-y-1.5">
                <Label>تاريخ الفاتورة</Label>
                <Input type="date" value={invoiceDate} onChange={e => { setInvoiceDate(e.target.value); markDirty(); }} />
              </div>

              {/* Due Date */}
              <div className="space-y-1.5">
                <Label>تاريخ الاستحقاق</Label>
                <Input type="date" value={dueDate} onChange={e => { setDueDate(e.target.value); markDirty(); }}
                  disabled={paymentType === "cash"} />
              </div>

              {/* Supplier Invoice Number */}
              <div className="space-y-1.5">
                <Label>رقم فاتورة المورد</Label>
                <Input value={supplierInvoiceNumber} onChange={e => { setSupplierInvoiceNumber(e.target.value); markDirty(); }} placeholder="INV-001" />
              </div>

              {/* Warehouse */}
              <div className="space-y-1.5">
                <Label>المستودع</Label>
                <Select value={warehouseId?.toString() || ""} onValueChange={v => { setWarehouseId(Number(v)); markDirty(); }}>
                  <SelectTrigger>
                    <SelectValue placeholder="المستودع الافتراضي" />
                  </SelectTrigger>
                  <SelectContent>
                    {(warehousesData as any)?.map((w: any) => (
                      <SelectItem key={w.id} value={w.id.toString()}>{w.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Input value={notes} onChange={e => { setNotes(e.target.value); markDirty(); }} placeholder="ملاحظات اختيارية..." />
            </div>
          </CardContent>
        </Card>

        {/* Invoice Lines */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">أصناف الفاتورة</CardTitle>
              <Button size="sm" variant="outline" onClick={() => { setShowProductSearch(true); setTimeout(() => searchRef.current?.focus(), 100); }}>
                <Plus className="w-4 h-4 ml-1" />
                إضافة صنف
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Product Search Bar */}
            {showProductSearch && (
              <div className="p-4 border-b bg-muted/30">
                <div className="relative">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    ref={searchRef}
                    placeholder="بحث بالاسم أو الكود أو الباركود..."
                    value={productSearch}
                    onChange={e => setProductSearch(e.target.value)}
                    className="pr-9"
                    onKeyDown={e => e.key === "Escape" && setShowProductSearch(false)}
                  />
                </div>
                {productResults.length > 0 && (
                  <div className="mt-2 border rounded-lg bg-background shadow-lg max-h-60 overflow-y-auto">
                    {productResults.map(p => (
                      <button
                        key={p.id}
                        className="w-full flex items-center gap-3 p-3 hover:bg-muted/50 text-right border-b last:border-0"
                        onClick={() => addLine(p)}
                      >
                        <Package className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{p.nameAr}</p>
                          <p className="text-xs text-muted-foreground">{p.code} • {p.itemType === "bundle" ? "باقة" : p.itemType === "service" ? "خدمة" : "مخزون"}</p>
                        </div>
                        <div className="text-left">
                          <p className="text-sm font-medium">{formatCurrency(Number(p.costPrice || 0))}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Lines Table */}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-right w-8">#</TableHead>
                    <TableHead className="text-right">الصنف</TableHead>
                    <TableHead className="text-right w-24">الوحدة</TableHead>
                    <TableHead className="text-right w-20">الكمية</TableHead>
                    <TableHead className="text-right w-28">سعر الوحدة</TableHead>
                    <TableHead className="text-right w-20">خصم %</TableHead>
                    <TableHead className="text-right w-20">ضريبة %</TableHead>
                    <TableHead className="text-right w-28">الإجمالي</TableHead>
                    <TableHead className="text-right w-28">الإجمالي + ض</TableHead>
                    <TableHead className="w-8"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                        <Package className="w-10 h-10 mx-auto mb-2 opacity-30" />
                        <p>لا توجد أصناف. اضغط "إضافة صنف" للبدء.</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    lines.map((line, idx) => (
                      <TableRow key={line.id} className="hover:bg-muted/20">
                        <TableCell className="text-center text-sm text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">{line.productName}</p>
                            <p className="text-xs text-muted-foreground">{line.productCode}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm">{line.unitName}</span>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number" min="0.001" step="0.001"
                            value={line.qty}
                            onChange={e => updateLine(line.id, "qty", Number(e.target.value))}
                            className="w-20 h-8 text-sm"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number" min="0" step="0.01"
                            value={line.unitCost}
                            onChange={e => updateLine(line.id, "unitCost", Number(e.target.value))}
                            className="w-28 h-8 text-sm"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number" min="0" max="100" step="0.01"
                            value={line.discountPercent}
                            onChange={e => updateLine(line.id, "discountPercent", Number(e.target.value))}
                            className="w-20 h-8 text-sm"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number" min="0" max="100" step="0.01"
                            value={line.vatPercent}
                            onChange={e => updateLine(line.id, "vatPercent", Number(e.target.value))}
                            className="w-20 h-8 text-sm"
                          />
                        </TableCell>
                        <TableCell className="text-sm font-medium">{formatCurrency(line.lineTotal)}</TableCell>
                        <TableCell className="text-sm font-bold">{formatCurrency(line.netTotal)}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => removeLine(line.id)} className="text-red-500 hover:text-red-700 h-7 w-7 p-0">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Totals */}
        <div className="flex justify-end">
          <Card className="w-80">
            <CardContent className="p-4 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">المجموع قبل الضريبة</span>
                <span className="font-medium">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">ضريبة القيمة المضافة</span>
                <span className="font-medium">{formatCurrency(totalVat)}</span>
              </div>
              {additionalExpenses > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">مصاريف إضافية</span>
                  <span className="font-medium">{formatCurrency(additionalExpenses)}</span>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">مصاريف إضافية (موزَّعة على الأصناف)</Label>
                <Input
                  type="number" min="0" step="0.01"
                  value={additionalExpenses}
                  onChange={e => { setAdditionalExpenses(Number(e.target.value)); markDirty(); }}
                  className="h-8 text-sm"
                />
              </div>
              <Separator />
              <div className="flex justify-between font-bold text-base">
                <span>الإجمالي النهائي</span>
                <span className="text-primary">{formatCurrency(grandTotal)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Supervisor PIN Dialog */}
      <Dialog open={showPinDialog} onOpenChange={setShowPinDialog}>
        <DialogContent dir="rtl" className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="w-5 h-5" />
              رمز المشرف مطلوب
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">هذا المورد محظور. أدخل رمز المشرف للمتابعة.</p>
            <Input
              type="password"
              placeholder="رمز المشرف"
              value={pin}
              onChange={e => setPin(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSave(true, pin)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowPinDialog(false); setPin(""); }}>إلغاء</Button>
            <Button onClick={() => { handleSave(true, pin); setShowPinDialog(false); setPin(""); }}>تأكيد</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* ── Dirty Protection Dialog (Blueprint v1) ─────────────────────────── */}
      <Dialog open={showDirtyDialog} onOpenChange={setShowDirtyDialog}>
        <DialogContent dir="rtl" className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="w-5 h-5" />
              تغييرات غير محفوظة
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            سيتم فقدان التغييرات، هل تريد المتابعة؟
          </p>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => { setShowDirtyDialog(false); setDirtyConfirmCallback(null); }}
            >
              البقاء
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowDirtyDialog(false);
                setIsDirty(false);
                dirtyConfirmCallback?.();
                setDirtyConfirmCallback(null);
              }}
            >
              تجاهل التغييرات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}