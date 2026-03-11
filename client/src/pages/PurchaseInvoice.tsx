/**
 * PurchaseInvoice.tsx — Enterprise Purchase Invoice Screen
 * Features: Draft/Post workflow, Moving Average, VAT per line,
 * Additional Expenses Allocation, Reversal + Repost, Supplier Details Panel,
 * F-Key shortcuts, Quick item search, Unit conversion
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useLocation, useParams } from "wouter";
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import {
  Plus, Trash2, Save, CheckCircle, ArrowRight, Search, Package,
  AlertTriangle, Info, ChevronDown, ChevronUp, DollarSign, X,
  FileText, Edit, Printer, RefreshCw, Building2
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────
type VatType = "STANDARD_15" | "ZERO_RATED" | "EXEMPT" | "OUT_OF_SCOPE";
type PaymentMethod = "cash" | "credit" | "bank" | "cheque" | "transfer" | "mixed";
type AllocationMethod = "by_value" | "by_qty";

interface InvoiceLine {
  id: string;
  productId: number;
  productCode: string;
  productName: string;
  itemType: string;
  unitId: number;
  unitName: string;
  unitConversionRatio: number;
  availableUnits: Array<{ id: number; name: string; conversionRatio: number }>;
  qty: number;
  unitCost: number;
  discountPercent: number;
  discountAmount: number;
  vatType: VatType;
  vatRate: number;
  vatAmount: number;
  lineTotal: number;
  netTotal: number;
  onHandQty: number;
}

interface ExpenseLine {
  id: string;
  expenseType: string;
  description: string;
  amount: number;
  vatRate: number;
  vatAmount: number;
  capitalize: boolean;       // ترسيم على المخزون
  accountId?: number | null; // حساب المصروف (non-capitalized)
}

interface ManualAllocationLine {
  lineId: string;
  productName: string;
  lineTotal: number;
  manualAllocatedAmount: number;
  manualAllocatedPercent: number;
}

const VAT_RATES: Record<VatType, number> = {
  STANDARD_15: 15,
  ZERO_RATED: 0,
  EXEMPT: 0,
  OUT_OF_SCOPE: 0,
};

const VAT_LABELS: Record<VatType, string> = {
  STANDARD_15: "15%",
  ZERO_RATED: "صفري",
  EXEMPT: "معفى",
  OUT_OF_SCOPE: "خارج النطاق",
};

const EXPENSE_TYPES = [
  { value: "freight", label: "شحن ونقل" },
  { value: "customs", label: "جمارك" },
  { value: "insurance", label: "تأمين" },
  { value: "handling", label: "مناولة" },
  { value: "other", label: "أخرى" },
];

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

function genId() {
  return Math.random().toString(36).slice(2);
}

function calcLine(line: Partial<InvoiceLine>): Partial<InvoiceLine> {
  const qty = line.qty || 0;
  const unitCost = line.unitCost || 0;
  const discountPercent = line.discountPercent || 0;
  const vatType = line.vatType || "STANDARD_15";
  const vatRate = VAT_RATES[vatType];
  const discountAmount = (unitCost * qty * discountPercent) / 100;
  const netBeforeVat = unitCost * qty - discountAmount;
  const vatAmount = (netBeforeVat * vatRate) / 100;
  const lineTotal = netBeforeVat;
  const netTotal = netBeforeVat + vatAmount;
  return { ...line, discountAmount, vatRate, vatAmount, lineTotal, netTotal };
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function PurchaseInvoice() {
  const [, navigate] = useLocation();
  const params = useParams<{ id?: string }>();
  const invoiceId = params.id ? Number(params.id) : null;
  const isEdit = !!invoiceId;

  // ── Header State ─────────────────────────────────────────────────────────────
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"draft" | "posted" | "reversed">("draft");
  const [allocationMethod, setAllocationMethod] = useState<AllocationMethod>("by_value");
  const [allocationMode, setAllocationMode] = useState<"auto" | "manual">("auto");
  const [manualAllocations, setManualAllocations] = useState<ManualAllocationLine[]>([]);
  const [showManualGrid, setShowManualGrid] = useState(false);

  // ── Lines State ───────────────────────────────────────────────────────────────
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [expenseLines, setExpenseLines] = useState<ExpenseLine[]>([]);

  // ── Search State ──────────────────────────────────────────────────────────────
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<any[]>([]);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // ── UI State ──────────────────────────────────────────────────────────────────
  const [showExpensesDrawer, setShowExpensesDrawer] = useState(false);
  const [showSupplierPanel, setShowSupplierPanel] = useState(false);
  const [showReverseDialog, setShowReverseDialog] = useState(false);
  const [showUnitDialog, setShowUnitDialog] = useState<{ lineId: string } | null>(null);
  const [showDiscountDialog, setShowDiscountDialog] = useState<{ lineId: string } | null>(null);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [showSupplierSearch, setShowSupplierSearch] = useState(false);
  const supplierSearchRef = useRef<HTMLInputElement>(null);

  // ── Queries ───────────────────────────────────────────────────────────────────
  const { data: warehousesData } = trpc.inventory.getWarehouses.useQuery();
  const { data: suppliersData } = trpc.suppliers.list.useQuery({ limit: 200, page: 1 });
  const searchProducts = trpc.products.list.useQuery(
    { search: productSearch, limit: 10 },
    { enabled: productSearch.length >= 1 }
  );
  const suppliersArr = (suppliersData as any)?.data || (suppliersData as any)?.items || [];
  const searchSuppliers = useMemo(
    () => suppliersArr.filter((s: any) =>
      supplierSearch.length < 1 || s.nameAr?.includes(supplierSearch) || s.nameEn?.includes(supplierSearch)
    ).slice(0, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [suppliersData, supplierSearch]
  );
  const { data: existingInvoice } = trpc.purchases.getById.useQuery(invoiceId!, { enabled: !!invoiceId });
  const { data: supplierDetails } = trpc.purchases.getSupplierDetails.useQuery(
    { supplierId: supplierId! },
    { enabled: !!supplierId && showSupplierPanel }
  );

  // ── Mutations ─────────────────────────────────────────────────────────────────
  const saveDraftMutation = trpc.purchases.saveDraft.useMutation({
    onSuccess: (data) => {
      toast.success(`تم حفظ المسودة ${data.invoiceNumber}`);
      navigate(`/purchases/${data.id}`);
    },
    onError: (err) => toast.error(err.message),
  });
  const updateDraftMutation = trpc.purchases.updateDraft.useMutation({
    onSuccess: () => toast.success("تم تحديث المسودة"),
    onError: (err) => toast.error(err.message),
  });
  const postMutation = trpc.purchases.postInvoice.useMutation({
    onSuccess: (data) => {
      toast.success(`تم ترحيل الفاتورة ${data.invoiceNumber} ✓`);
      setStatus("posted");
    },
    onError: (err) => toast.error(err.message),
  });
  const reverseAndRepostMutation = trpc.purchases.reverseAndRepost.useMutation({
    onSuccess: (data) => {
      toast.success(`تم العكس وإعادة الترحيل → ${data.invoiceNumber}`);
      navigate(`/purchases/${data.id}`);
    },
    onError: (err) => toast.error(err.message),
  });

  // ── Load existing invoice ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!existingInvoice) return;
    setSupplierId(existingInvoice.supplierId);
    setPaymentMethod((existingInvoice.paymentMethod as PaymentMethod) || "cash");
    setWarehouseId(existingInvoice.warehouseId);
    setInvoiceDate(existingInvoice.invoiceDate ? new Date(existingInvoice.invoiceDate).toISOString().split("T")[0] : "");
    setDueDate(existingInvoice.dueDate ? new Date(existingInvoice.dueDate).toISOString().split("T")[0] : "");
    setSupplierInvoiceNumber(existingInvoice.supplierInvoiceNumber || "");
    setNotes(existingInvoice.notes || "");
    setStatus(existingInvoice.status as any);
    setAllocationMethod((existingInvoice.expenseAllocationMethod as AllocationMethod) || "by_value");
    setLines((existingInvoice.lines || []).map((l: any) => ({
      id: genId(),
      productId: l.productId,
      productCode: l.productCode || "",
      productName: l.productName || "",
      itemType: l.itemType || "product",
      unitId: l.unitId || 0,
      unitName: l.unitName || "",
      unitConversionRatio: l.unitConversionRatio || 1,
      availableUnits: [],
      qty: l.quantity,
      unitCost: l.unitCost,
      discountPercent: l.discountPercent || 0,
      discountAmount: l.discountAmount || 0,
      vatType: (l.vatType as VatType) || "STANDARD_15",
      vatRate: VAT_RATES[(l.vatType as VatType) || "STANDARD_15"],
      vatAmount: l.taxAmount || 0,
      lineTotal: l.lineTotal,
      netTotal: l.lineTotal + (l.taxAmount || 0),
      onHandQty: 0,
    })));
    setExpenseLines((existingInvoice.expenseLines || []).map((e: any) => ({
      id: genId(),
      expenseType: e.expenseType,
      description: e.description || "",
      amount: e.amount,
      vatRate: e.vatRate || 0,
      vatAmount: e.vatAmount || 0,
      capitalize: e.capitalize !== false,
      accountId: e.accountId || null,
    })));
  }, [existingInvoice]);

  // ── Computed Totals ───────────────────────────────────────────────────────────
  const totals = useMemo(() => {
    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const vatTotal = lines.reduce((s, l) => s + l.vatAmount, 0);
    const expensesTotal = expenseLines.reduce((s, e) => s + e.amount, 0);
    const expensesVat = expenseLines.reduce((s, e) => s + e.vatAmount, 0);
    const netPayable = subtotal + vatTotal + expensesTotal + expensesVat;
    return { subtotal, vatTotal, expensesTotal, expensesVat, netPayable };
  }, [lines, expenseLines]);

  // ── Product Search ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (productSearch.length >= 1 && searchProducts.data) {
      setProductResults((searchProducts.data as any).items || (searchProducts.data as any).data || []);
    } else {
      setProductResults([]);
    }
  }, [productSearch, searchProducts.data]);

  const openProductSearch = useCallback((lineId: string) => {
    setActiveLineId(lineId);
    setShowProductSearch(true);
    setProductSearch("");
    setTimeout(() => searchRef.current?.focus(), 50);
  }, []);

  const selectProduct = useCallback((product: any) => {
    const vatType: VatType = (product.vatType as VatType) || "STANDARD_15";
    const newLine: InvoiceLine = {
      id: activeLineId || genId(),
      productId: product.id,
      productCode: product.code || product.sku || "",
      productName: product.nameAr || "",
      itemType: product.item_type || "product",
      unitId: product.baseUnitId || 0,
      unitName: product.baseUnitName || "",
      unitConversionRatio: 1,
      availableUnits: product.units || [],
      qty: 1,
      unitCost: Number(product.costPrice || 0),
      discountPercent: 0,
      discountAmount: 0,
      vatType,
      vatRate: VAT_RATES[vatType],
      vatAmount: 0,
      lineTotal: 0,
      netTotal: 0,
      onHandQty: 0,
    };
    const calculated = calcLine(newLine) as InvoiceLine;

    if (activeLineId) {
      setLines(prev => prev.map(l => l.id === activeLineId ? calculated : l));
    } else {
      setLines(prev => [...prev, calculated]);
    }
    setShowProductSearch(false);
    setProductSearch("");
    // Focus qty input
    setTimeout(() => {
      const qtyInput = qtyRefs.current[calculated.id];
      if (qtyInput) { qtyInput.focus(); qtyInput.select(); }
    }, 80);
  }, [activeLineId]);

  const addNewLine = useCallback(() => {
    const newLine: InvoiceLine = {
      id: genId(),
      productId: 0,
      productCode: "",
      productName: "",
      itemType: "product",
      unitId: 0,
      unitName: "",
      unitConversionRatio: 1,
      availableUnits: [],
      qty: 1,
      unitCost: 0,
      discountPercent: 0,
      discountAmount: 0,
      vatType: "STANDARD_15",
      vatRate: 15,
      vatAmount: 0,
      lineTotal: 0,
      netTotal: 0,
      onHandQty: 0,
    };
    setLines(prev => [...prev, newLine]);
    setTimeout(() => openProductSearch(newLine.id), 50);
  }, [openProductSearch]);

  const updateLine = useCallback((id: string, field: keyof InvoiceLine, value: any) => {
    setLines(prev => prev.map(l => {
      if (l.id !== id) return l;
      const updated = { ...l, [field]: value };
      if (field === "vatType") {
        updated.vatRate = VAT_RATES[value as VatType];
      }
      return calcLine(updated) as InvoiceLine;
    }));
  }, []);

  const deleteLine = useCallback((id: string) => {
    setLines(prev => prev.filter(l => l.id !== id));
  }, []);

  // ── Expense Lines ─────────────────────────────────────────────────────────────
  const addExpenseLine = () => {
    setExpenseLines(prev => [...prev, {
      id: genId(),
      expenseType: "freight",
      description: "",
      amount: 0,
      vatRate: 0,
      vatAmount: 0,
      capitalize: true,
      accountId: null,
    }]);
  };
  const updateExpenseLine = (id: string, field: keyof ExpenseLine, value: any) => {
    setExpenseLines(prev => prev.map(e => {
      if (e.id !== id) return e;
      const updated = { ...e, [field]: value };
      if (field === "amount" || field === "vatRate") {
        updated.vatAmount = (updated.amount * updated.vatRate) / 100;
      }
      return updated;
    }));
  };

  // ── Build payload ─────────────────────────────────────────────────────────────
  const buildPayload = useCallback(() => ({
    supplierId: supplierId!,
    warehouseId: warehouseId!,
    paymentMethod,
    invoiceDate: new Date(invoiceDate),
    dueDate: dueDate ? new Date(dueDate) : undefined,
    supplierInvoiceNumber: supplierInvoiceNumber || undefined,
    subtotal: totals.subtotal,
    discountAmount: 0,
    discountPercent: 0,
    taxAmount: totals.vatTotal,
    additionalExpenses: totals.expensesTotal,
    expenseAllocationMethod: allocationMethod,
    totalAmount: totals.netPayable,
    paidAmount: 0,
    notes: notes || undefined,
    lines: lines.map(l => ({
      productId: l.productId,
      quantity: l.qty,
      unitCost: l.unitCost,
      discountPercent: l.discountPercent,
      discountAmount: l.discountAmount,
      taxRate: l.vatRate,
      taxAmount: l.vatAmount,
      vatType: l.vatType,
      lineTotal: l.lineTotal,
      unitId: l.unitId || undefined,
      unitName: l.unitName || undefined,
      unitConversionRatio: l.unitConversionRatio,
      notes: undefined,
    })),
    expenseLines: expenseLines.map(e => ({
      expenseType: e.expenseType,
      description: e.description || undefined,
      amount: e.amount,
      vatRate: e.vatRate,
      vatAmount: e.vatAmount,
      capitalize: e.capitalize,
      accountId: e.accountId || undefined,
    })),
  }), [supplierId, warehouseId, paymentMethod, invoiceDate, dueDate, supplierInvoiceNumber, totals, allocationMethod, notes, lines, expenseLines]);

  const validateForm = () => {
    if (!supplierId) { toast.error("يرجى اختيار المورد"); return false; }
    if (!warehouseId) { toast.error("يرجى اختيار المستودع"); return false; }
    if (lines.length === 0) { toast.error("يرجى إضافة صنف واحد على الأقل"); return false; }
    if (lines.some(l => !l.productId)) { toast.error("يوجد سطر بدون صنف"); return false; }
    return true;
  };

  const handleSaveDraft = () => {
    if (!validateForm()) return;
    if (isEdit && invoiceId) {
      updateDraftMutation.mutate({ id: invoiceId, ...buildPayload() });
    } else {
      saveDraftMutation.mutate(buildPayload());
    }
  };

  const handlePost = () => {
    if (!validateForm()) return;
    if (status === "posted") {
      setShowReverseDialog(true);
      return;
    }
    if (isEdit && invoiceId && status === "draft") {
      postMutation.mutate({ id: invoiceId, allocationMode });
    } else if (!isEdit) {
      // Save draft then post
      saveDraftMutation.mutate(buildPayload(), {
        onSuccess: (data) => {
          postMutation.mutate({ id: data.id, allocationMode });
        },
      });
    }
  };

  const handleReverseAndRepost = () => {
    if (!invoiceId) return;
    reverseAndRepostMutation.mutate({ id: invoiceId, newData: buildPayload() });
    setShowReverseDialog(false);
  };

  // ── Keyboard Shortcuts ────────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "F1") { e.preventDefault(); navigate("/purchases/new"); }
      if (e.key === "F2") { e.preventDefault(); handleSaveDraft(); }
      if (e.key === "F5") { e.preventDefault(); setShowExpensesDrawer(v => !v); }
      if (e.key === "F10") { e.preventDefault(); handlePost(); }
      if (e.key === "Escape" && !isInput) { navigate("/purchases"); }
      if (e.ctrlKey && e.key === "s") { e.preventDefault(); handleSaveDraft(); }
      if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); handlePost(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [supplierId, warehouseId, lines, expenseLines, status, invoiceId]);

  const isPosted = status === "posted" || status === "reversed";
  const selectedSupplier = (suppliersData?.data || []).find((s: any) => s.id === supplierId);

  return (
    <ERPLayout>
      <TooltipProvider>
        <div className="flex flex-col h-full bg-background" dir="rtl">
          {/* ── Top Bar ─────────────────────────────────────────────────────── */}
          <div className="flex items-center justify-between px-4 py-2 border-b bg-card">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => navigate("/purchases")}>
                <ArrowRight className="h-4 w-4 ml-1" />
                المشتريات
              </Button>
              <Separator orientation="vertical" className="h-5" />
              <span className="font-semibold text-sm">
                {isEdit ? `فاتورة مشتريات ${existingInvoice?.invoiceNumber || ""}` : "فاتورة مشتريات جديدة"}
              </span>
              <Badge variant={status === "posted" ? "default" : status === "reversed" ? "destructive" : "secondary"} className="text-xs">
                {status === "posted" ? "مرحَّلة" : status === "reversed" ? "معكوسة" : "مسودة"}
              </Badge>
            </div>
            {/* F-Key Toolbar */}
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" onClick={() => navigate("/purchases/new")} className="text-xs">
                    <Plus className="h-3 w-3 ml-1" />F1 جديد
                  </Button>
                </TooltipTrigger>
                <TooltipContent>F1 - فاتورة جديدة</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" onClick={handleSaveDraft}
                    disabled={saveDraftMutation.isPending || updateDraftMutation.isPending || isPosted}
                    className="text-xs">
                    <Save className="h-3 w-3 ml-1" />F2 حفظ
                  </Button>
                </TooltipTrigger>
                <TooltipContent>F2 / Ctrl+S - حفظ مسودة</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" onClick={() => setShowExpensesDrawer(v => !v)} className="text-xs">
                    <DollarSign className="h-3 w-3 ml-1" />F5 مصاريف
                  </Button>
                </TooltipTrigger>
                <TooltipContent>F5 - درج المصاريف الإضافية</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    onClick={handlePost}
                    disabled={postMutation.isPending || reverseAndRepostMutation.isPending}
                    className={cn("text-xs", isPosted ? "bg-amber-600 hover:bg-amber-700" : "bg-green-600 hover:bg-green-700")}
                  >
                    {isPosted ? <RefreshCw className="h-3 w-3 ml-1" /> : <CheckCircle className="h-3 w-3 ml-1" />}
                    {isPosted ? "F10 عكس وإعادة ترحيل" : "F10 ترحيل"}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>F10 / Ctrl+Enter - ترحيل الفاتورة</TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* ── Header Fields ────────────────────────────────────────────────── */}
          <div className="px-4 py-3 border-b bg-card/50">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {/* Supplier */}
              <div className="col-span-2 relative">
                <Label className="text-xs text-muted-foreground mb-1 block">المورد (F6)</Label>
                <div className="flex gap-1">
                  <div className="relative flex-1">
                    <Input
                      ref={supplierSearchRef}
                      value={supplierId ? (selectedSupplier?.nameAr || "") : supplierSearch}
                      onChange={e => { setSupplierSearch(e.target.value); setSupplierId(null); setShowSupplierSearch(true); }}
                      onFocus={() => setShowSupplierSearch(true)}
                      placeholder="اختر المورد..."
                      className="text-sm h-8"
                      disabled={isPosted}
                    />
                    {showSupplierSearch && !supplierId && (
                      <div className="absolute top-full right-0 z-50 w-full bg-popover border rounded-md shadow-lg max-h-48 overflow-y-auto">
                        {searchSuppliers.map((s: any) => (
                          <button key={s.id} className="w-full text-right px-3 py-2 text-sm hover:bg-accent"
                            onClick={() => { setSupplierId(s.id); setShowSupplierSearch(false); setSupplierSearch(""); }}>
                            <div className="font-medium">{s.nameAr}</div>
                            {s.phone && <div className="text-xs text-muted-foreground">{s.phone}</div>}
                          </button>
                        ))}
                        {searchSuppliers.length === 0 && (
                          <div className="px-3 py-2 text-sm text-muted-foreground">لا توجد نتائج</div>
                        )}
                      </div>
                    )}
                  </div>
                  {supplierId && (
                    <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setShowSupplierPanel(v => !v)}>
                      <Building2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">طريقة الدفع</Label>
                <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)} disabled={isPosted}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">نقدي</SelectItem>
                    <SelectItem value="credit">آجل</SelectItem>
                    <SelectItem value="bank">بنك</SelectItem>
                    <SelectItem value="cheque">شيك</SelectItem>
                    <SelectItem value="transfer">تحويل</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Warehouse */}
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">المستودع</Label>
                <Select value={warehouseId?.toString() || ""} onValueChange={(v) => setWarehouseId(Number(v))} disabled={isPosted}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="اختر..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(warehousesData || []).map((w: any) => (
                      <SelectItem key={w.id} value={w.id.toString()}>{w.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Invoice Date */}
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">تاريخ الفاتورة</Label>
                <Input type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)}
                  className="h-8 text-sm" disabled={isPosted} />
              </div>

              {/* Due Date (credit only) */}
              {paymentMethod === "credit" && (
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">تاريخ الاستحقاق</Label>
                  <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
                    className="h-8 text-sm" disabled={isPosted} />
                </div>
              )}

              {/* Supplier Invoice # */}
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">رقم فاتورة المورد</Label>
                <Input value={supplierInvoiceNumber} onChange={e => setSupplierInvoiceNumber(e.target.value)}
                  placeholder="اختياري" className="h-8 text-sm" disabled={isPosted} />
              </div>
            </div>

            {/* Posted warning */}
            {isPosted && (
              <div className="mt-2 flex items-center gap-2 text-amber-600 text-xs bg-amber-50 dark:bg-amber-950/20 px-3 py-1.5 rounded">
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                الفاتورة مرحَّلة. لتعديلها اضغط F10 لعكسها وإعادة ترحيلها مع الحفاظ على سجل المراجعة.
              </div>
            )}
          </div>

          {/* ── Main Content ─────────────────────────────────────────────────── */}
          <div className="flex flex-1 overflow-hidden">
            {/* Item Grid */}
            <div className="flex-1 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow className="text-xs bg-muted/40">
                    <TableHead className="w-8 text-center">#</TableHead>
                    <TableHead className="w-32">كود الصنف</TableHead>
                    <TableHead className="min-w-[180px]">اسم الصنف</TableHead>
                    <TableHead className="w-24">الوحدة (F7)</TableHead>
                    <TableHead className="w-24">الكمية</TableHead>
                    <TableHead className="w-28">سعر الوحدة</TableHead>
                    <TableHead className="w-20">خصم% (F9)</TableHead>
                    <TableHead className="w-24">نوع VAT</TableHead>
                    <TableHead className="w-24">VAT</TableHead>
                    <TableHead className="w-28">الإجمالي</TableHead>
                    {!isPosted && <TableHead className="w-8"></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line, idx) => (
                    <TableRow key={line.id} className={cn("text-sm", !line.productId && "bg-amber-50/30 dark:bg-amber-950/10")}>
                      <TableCell className="text-center text-muted-foreground text-xs">{idx + 1}</TableCell>
                      {/* Item search */}
                      <TableCell>
                        <button
                          className={cn(
                            "w-full text-right text-xs px-2 py-1 rounded border",
                            "hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring",
                            isPosted && "pointer-events-none opacity-70"
                          )}
                          onClick={() => !isPosted && openProductSearch(line.id)}
                          disabled={isPosted}
                        >
                          {line.productCode || <span className="text-muted-foreground">F6 بحث</span>}
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{line.productName || "—"}</div>
                        {line.onHandQty > 0 && (
                          <div className="text-xs text-muted-foreground">رصيد: {line.onHandQty}</div>
                        )}
                      </TableCell>
                      {/* Unit */}
                      <TableCell>
                        <button
                          className={cn(
                            "w-full text-right text-xs px-2 py-1 rounded border",
                            "hover:bg-accent focus:outline-none",
                            isPosted && "pointer-events-none opacity-70"
                          )}
                          onClick={() => !isPosted && line.availableUnits.length > 1 && setShowUnitDialog({ lineId: line.id })}
                          disabled={isPosted}
                        >
                          {line.unitName || "—"}
                        </button>
                      </TableCell>
                      {/* Qty */}
                      <TableCell>
                        <Input
                          ref={el => { qtyRefs.current[line.id] = el; }}
                          type="number"
                          value={line.qty || ""}
                          onChange={e => updateLine(line.id, "qty", Number(e.target.value))}
                          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addNewLine(); } }}
                          className="h-7 text-sm text-center w-20"
                          min={0}
                          disabled={isPosted}
                        />
                      </TableCell>
                      {/* Unit Cost */}
                      <TableCell>
                        <Input
                          type="number"
                          value={line.unitCost || ""}
                          onChange={e => updateLine(line.id, "unitCost", Number(e.target.value))}
                          className="h-7 text-sm text-center w-24"
                          min={0}
                          step={0.01}
                          disabled={isPosted}
                        />
                      </TableCell>
                      {/* Discount */}
                      <TableCell>
                        <Input
                          type="number"
                          value={line.discountPercent || ""}
                          onChange={e => updateLine(line.id, "discountPercent", Number(e.target.value))}
                          className="h-7 text-sm text-center w-16"
                          min={0}
                          max={100}
                          disabled={isPosted}
                        />
                      </TableCell>
                      {/* VAT Type */}
                      <TableCell>
                        <Select
                          value={line.vatType}
                          onValueChange={v => updateLine(line.id, "vatType", v as VatType)}
                          disabled={isPosted}
                        >
                          <SelectTrigger className="h-7 text-xs w-24">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(VAT_LABELS).map(([k, v]) => (
                              <SelectItem key={k} value={k}>{v}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      {/* VAT Amount */}
                      <TableCell className="text-left text-xs text-muted-foreground">
                        {formatCurrency(line.vatAmount)}
                      </TableCell>
                      {/* Line Total */}
                      <TableCell className="text-left font-medium text-sm">
                        {formatCurrency(line.netTotal)}
                      </TableCell>
                      {/* Delete */}
                      {!isPosted && (
                        <TableCell>
                          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                            onClick={() => deleteLine(line.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                  {/* Add line row */}
                  {!isPosted && (
                    <TableRow>
                      <TableCell colSpan={11}>
                        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground w-full justify-start"
                          onClick={addNewLine}>
                          <Plus className="h-3.5 w-3.5 ml-1" />
                          إضافة صنف جديد (أو اضغط Enter في حقل الكمية)
                        </Button>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Supplier Details Panel */}
            {showSupplierPanel && supplierDetails && (
              <div className="w-64 border-r bg-card/80 overflow-y-auto p-3 text-sm flex-shrink-0">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-semibold text-sm">تفاصيل المورد</span>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setShowSupplierPanel(false)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground text-xs">رصيد AP</span>
                    <span className="font-medium text-xs">{formatCurrency(supplierDetails.apBalance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground text-xs">حد الائتمان</span>
                    <span className="text-xs">{formatCurrency(supplierDetails.creditLimit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground text-xs">أيام الائتمان</span>
                    <span className="text-xs">{supplierDetails.creditDays} يوم</span>
                  </div>
                  <Separator className="my-2" />
                  <div className="text-xs font-medium mb-1">تقادم الديون</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between"><span className="text-muted-foreground">0-30 يوم</span><span>{formatCurrency(supplierDetails.aging.current30)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">31-60 يوم</span><span>{formatCurrency(supplierDetails.aging.days3160)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">61-90 يوم</span><span>{formatCurrency(supplierDetails.aging.days6190)}</span></div>
                    <div className="flex justify-between text-destructive"><span>+90 يوم</span><span>{formatCurrency(supplierDetails.aging.over90)}</span></div>
                  </div>
                  {supplierDetails.recentPrices.length > 0 && (
                    <>
                      <Separator className="my-2" />
                      <div className="text-xs font-medium mb-1">آخر أسعار شراء</div>
                      <div className="space-y-1">
                        {supplierDetails.recentPrices.slice(0, 5).map((p: any, i: number) => (
                          <div key={i} className="text-xs">
                            <div className="font-medium truncate">{p.productName}</div>
                            <div className="flex justify-between text-muted-foreground">
                              <span>{formatCurrency(p.unitCost)}</span>
                              <span>{p.invoiceNumber}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ── Expenses Drawer (Landing Cost Engine) ─────────────────────── */}
          {showExpensesDrawer && (
            <div className="border-t bg-card/80 px-4 py-3 space-y-3">
              {/* Header row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-sm">تكاليف الإنزال (Landing Cost)</span>
                  {/* Allocation Mode Toggle */}
                  <div className="flex items-center gap-1 bg-muted rounded p-0.5">
                    <button
                      className={cn("px-2 py-0.5 rounded text-xs font-medium transition-colors",
                        allocationMode === "auto" ? "bg-background shadow text-foreground" : "text-muted-foreground")}
                      onClick={() => { setAllocationMode("auto"); setShowManualGrid(false); }}
                      disabled={isPosted}>
                      تلقائي
                    </button>
                    <button
                      className={cn("px-2 py-0.5 rounded text-xs font-medium transition-colors",
                        allocationMode === "manual" ? "bg-background shadow text-foreground" : "text-muted-foreground")}
                      onClick={() => {
                        setAllocationMode("manual");
                        // Initialize manual allocations from current auto allocation
                        const totalCap = expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0);
                        const totalVal = lines.reduce((s, l) => s + l.lineTotal, 0);
                        setManualAllocations(lines.map(l => ({
                          lineId: l.id,
                          productName: l.productName,
                          lineTotal: l.lineTotal,
                          manualAllocatedAmount: totalVal > 0 ? (l.lineTotal / totalVal) * totalCap : totalCap / Math.max(lines.length, 1),
                          manualAllocatedPercent: totalVal > 0 ? (l.lineTotal / totalVal) * 100 : 100 / Math.max(lines.length, 1),
                        })));
                        setShowManualGrid(true);
                      }}
                      disabled={isPosted}>
                      يدوي
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!isPosted && (
                    <Button variant="outline" size="sm" className="text-xs h-7" onClick={addExpenseLine}>
                      <Plus className="h-3 w-3 ml-1" />إضافة مصروف
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setShowExpensesDrawer(false)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Expense Lines Table */}
              <div className="space-y-1.5">
                {/* Column headers */}
                <div className="grid grid-cols-[120px_1fr_100px_60px_80px_80px_32px] gap-1.5 text-xs text-muted-foreground px-1">
                  <span>نوع المصروف</span>
                  <span>وصف</span>
                  <span>المبلغ</span>
                  <span>VAT%</span>
                  <span>مبلغ VAT</span>
                  <span>ترسيم؟;</span>
                  <span></span>
                </div>
                {expenseLines.map(exp => (
                  <div key={exp.id} className="grid grid-cols-[120px_1fr_100px_60px_80px_80px_32px] gap-1.5 items-center">
                    <Select value={exp.expenseType} onValueChange={v => updateExpenseLine(exp.id, "expenseType", v)} disabled={isPosted}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {EXPENSE_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input placeholder="وصف اختياري" value={exp.description}
                      onChange={e => updateExpenseLine(exp.id, "description", e.target.value)}
                      className="h-7 text-xs" disabled={isPosted} />
                    <Input type="number" placeholder="0.00" value={exp.amount || ""}
                      onChange={e => updateExpenseLine(exp.id, "amount", Number(e.target.value))}
                      className="h-7 text-xs" disabled={isPosted} />
                    <Input type="number" placeholder="0" value={exp.vatRate || ""}
                      onChange={e => updateExpenseLine(exp.id, "vatRate", Number(e.target.value))}
                      className="h-7 text-xs" disabled={isPosted} />
                    <span className="text-xs text-center text-muted-foreground">{formatCurrency(exp.vatAmount)}</span>
                    {/* Capitalize Toggle */}
                    <div className="flex justify-center">
                      <button
                        className={cn("px-2 py-0.5 rounded text-xs font-medium border transition-colors",
                          exp.capitalize
                            ? "bg-green-100 border-green-400 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                            : "bg-muted border-border text-muted-foreground")}
                        onClick={() => !isPosted && updateExpenseLine(exp.id, "capitalize", !exp.capitalize)}
                        title={exp.capitalize ? "مرسمل على المخزون" : "غير مرسمل - يذهب للمصروفات"}>
                        {exp.capitalize ? "مخزون" : "مصروف"}
                      </button>
                    </div>
                    {!isPosted && (
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive"
                        onClick={() => setExpenseLines(prev => prev.filter(e => e.id !== exp.id))}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                ))}
                {expenseLines.length === 0 && (
                  <div className="text-xs text-muted-foreground text-center py-3 border border-dashed rounded">
                    لا توجد مصاريف إضافية. اضغط "إضافة مصروف" لإضافة شحن أو جمارك أو تأمين...
                  </div>
                )}
              </div>

              {/* Expense Summary */}
              {expenseLines.length > 0 && (
                <div className="flex items-center justify-between text-xs border-t pt-2">
                  <div className="flex gap-4">
                    <span>مرسمل على المخزون: <strong className="text-green-600">{formatCurrency(expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0))}</strong></span>
                    <span>غير مرسمل: <strong className="text-orange-600">{formatCurrency(expenseLines.filter(e => !e.capitalize).reduce((s, e) => s + e.amount, 0))}</strong></span>
                    <span>VAT المصاريف: <strong>{formatCurrency(expenseLines.reduce((s, e) => s + e.vatAmount, 0))}</strong></span>
                  </div>
                  <Badge variant={allocationMode === "manual" ? "default" : "secondary"} className="text-xs">
                    {allocationMode === "manual" ? "تخصيص يدوي" : "تخصيص تلقائي (Value-Based)"}
                  </Badge>
                </div>
              )}

              {/* Manual Allocation Grid */}
              {allocationMode === "manual" && showManualGrid && manualAllocations.length > 0 && (
                <div className="border rounded bg-background p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">شبكة التخصيص اليدوي</span>
                    <div className="flex items-center gap-2">
                      {/* Balance indicator */}
                      {(() => {
                        const totalCap = expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0);
                        const allocSum = manualAllocations.reduce((s, a) => s + a.manualAllocatedAmount, 0);
                        const diff = Math.abs(allocSum - totalCap);
                        return diff < 0.01 ? (
                          <Badge variant="default" className="text-xs bg-green-600">متوازن ✓</Badge>
                        ) : (
                          <Badge variant="destructive" className="text-xs">فرق: {formatCurrency(diff)}</Badge>
                        );
                      })()}
                      <Button variant="outline" size="sm" className="text-xs h-6"
                        onClick={() => {
                          const totalCap = expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0);
                          const totalVal = lines.reduce((s, l) => s + l.lineTotal, 0);
                          setManualAllocations(lines.map(l => ({
                            lineId: l.id,
                            productName: l.productName,
                            lineTotal: l.lineTotal,
                            manualAllocatedAmount: totalVal > 0 ? (l.lineTotal / totalVal) * totalCap : totalCap / Math.max(lines.length, 1),
                            manualAllocatedPercent: totalVal > 0 ? (l.lineTotal / totalVal) * 100 : 100 / Math.max(lines.length, 1),
                          })));
                        }}>
                        <RefreshCw className="h-3 w-3 ml-1" />إعادة حساب تلقائي
                      </Button>
                    </div>
                  </div>
                  {/* Grid header */}
                  <div className="grid grid-cols-[1fr_80px_110px_80px] gap-2 text-xs text-muted-foreground px-1">
                    <span>الصنف</span>
                    <span>إجمالي السطر</span>
                    <span>المبلغ المخصص</span>
                    <span>النسبة %</span>
                  </div>
                  {manualAllocations.map(alloc => (
                    <div key={alloc.lineId} className="grid grid-cols-[1fr_80px_110px_80px] gap-2 items-center">
                      <span className="text-xs truncate">{alloc.productName}</span>
                      <span className="text-xs text-muted-foreground">{formatCurrency(alloc.lineTotal)}</span>
                      <Input
                        type="number"
                        value={alloc.manualAllocatedAmount || ""}
                        onChange={e => {
                          const totalCap = expenseLines.filter(ex => ex.capitalize).reduce((s, ex) => s + ex.amount, 0);
                          const newAmt = Number(e.target.value);
                          setManualAllocations(prev => prev.map(a =>
                            a.lineId === alloc.lineId
                              ? { ...a, manualAllocatedAmount: newAmt, manualAllocatedPercent: totalCap > 0 ? (newAmt / totalCap) * 100 : 0 }
                              : a
                          ));
                        }}
                        className="h-7 text-xs"
                        disabled={isPosted}
                      />
                      <Input
                        type="number"
                        value={alloc.manualAllocatedPercent ? alloc.manualAllocatedPercent.toFixed(2) : ""}
                        onChange={e => {
                          const totalCap = expenseLines.filter(ex => ex.capitalize).reduce((s, ex) => s + ex.amount, 0);
                          const newPct = Number(e.target.value);
                          setManualAllocations(prev => prev.map(a =>
                            a.lineId === alloc.lineId
                              ? { ...a, manualAllocatedPercent: newPct, manualAllocatedAmount: (newPct / 100) * totalCap }
                              : a
                          ));
                        }}
                        className="h-7 text-xs"
                        disabled={isPosted}
                      />
                    </div>
                  ))}
                  {/* Total row */}
                  <div className="grid grid-cols-[1fr_80px_110px_80px] gap-2 items-center border-t pt-1">
                    <span className="text-xs font-semibold">المجموع</span>
                    <span className="text-xs font-semibold">{formatCurrency(lines.reduce((s, l) => s + l.lineTotal, 0))}</span>
                    <span className={cn("text-xs font-semibold",
                      Math.abs(manualAllocations.reduce((s, a) => s + a.manualAllocatedAmount, 0) - expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0)) < 0.01
                        ? "text-green-600" : "text-destructive")}>
                      {formatCurrency(manualAllocations.reduce((s, a) => s + a.manualAllocatedAmount, 0))}
                      {" / "}
                      {formatCurrency(expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0))}
                    </span>
                    <span className="text-xs font-semibold">
                      {manualAllocations.reduce((s, a) => s + a.manualAllocatedPercent, 0).toFixed(1)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Bottom Summary Bar ───────────────────────────────────────────── */}
          <div className="border-t bg-card px-4 py-2 flex items-center justify-between text-sm">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>F1 جديد</span><span>·</span>
              <span>F2 حفظ</span><span>·</span>
              <span>F5 مصاريف</span><span>·</span>
              <span>F10 ترحيل</span><span>·</span>
              <span>Esc إغلاق</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="text-center">
                <div className="text-xs text-muted-foreground">الإجمالي قبل VAT</div>
                <div className="font-medium">{formatCurrency(totals.subtotal)}</div>
              </div>
              <div className="text-center">
                <div className="text-xs text-muted-foreground">VAT المدخلات</div>
                <div className="font-medium text-blue-600">{formatCurrency(totals.vatTotal)}</div>
              </div>
              {totals.expensesTotal > 0 && (
                <div className="text-center">
                  <div className="text-xs text-muted-foreground">مصاريف إضافية</div>
                  <div className="font-medium text-orange-600">{formatCurrency(totals.expensesTotal + totals.expensesVat)}</div>
                </div>
              )}
              <div className="text-center bg-primary/10 px-4 py-1 rounded">
                <div className="text-xs text-muted-foreground">صافي المستحق</div>
                <div className="font-bold text-lg text-primary">{formatCurrency(totals.netPayable)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Product Search Dialog ──────────────────────────────────────────── */}
        <Dialog open={showProductSearch} onOpenChange={setShowProductSearch}>
          <DialogContent className="max-w-lg" dir="rtl">
            <DialogHeader>
              <DialogTitle className="text-sm">بحث عن صنف (F6)</DialogTitle>
            </DialogHeader>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={productSearch}
                onChange={e => setProductSearch(e.target.value)}
                placeholder="اسم الصنف أو الكود أو الباركود..."
                className="pr-9 text-sm"
              />
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1 mt-2">
              {productResults.map((p: any) => (
                <button key={p.id}
                  className="w-full text-right px-3 py-2 rounded hover:bg-accent text-sm flex items-center justify-between"
                  onClick={() => selectProduct(p)}>
                  <div>
                    <div className="font-medium">{p.nameAr}</div>
                    <div className="text-xs text-muted-foreground">{p.code || p.sku} · {p.baseUnitName}</div>
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-medium">{formatCurrency(Number(p.costPrice || 0))}</div>
                    <Badge variant="outline" className="text-xs">{p.item_type === "service" ? "خدمة" : "صنف"}</Badge>
                  </div>
                </button>
              ))}
              {productSearch.length >= 1 && productResults.length === 0 && (
                <div className="text-center py-4 text-sm text-muted-foreground">
                  <Package className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  لا توجد نتائج. <button className="text-primary underline text-xs" onClick={() => { setShowProductSearch(false); navigate("/products/new"); }}>إضافة صنف جديد</button>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* ── Reverse & Repost Dialog ────────────────────────────────────────── */}
        <Dialog open={showReverseDialog} onOpenChange={setShowReverseDialog}>
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
                عكس وإعادة ترحيل الفاتورة
              </DialogTitle>
            </DialogHeader>
            <div className="text-sm space-y-2">
              <p>الفاتورة مرحَّلة. لتعديلها سيتم:</p>
              <ul className="list-disc list-inside space-y-1 text-muted-foreground text-xs">
                <li>عكس قيد المخزون (تخفيض الكميات)</li>
                <li>عكس القيد المحاسبي (Dr AP / Cr Inventory)</li>
                <li>إنشاء فاتورة جديدة بالبيانات المعدَّلة</li>
                <li>الحفاظ على سجل المراجعة الكامل</li>
              </ul>
              <p className="text-amber-600 text-xs font-medium">هذا الإجراء لا يمكن التراجع عنه.</p>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowReverseDialog(false)}>إلغاء</Button>
              <Button className="bg-amber-600 hover:bg-amber-700" onClick={handleReverseAndRepost}
                disabled={reverseAndRepostMutation.isPending}>
                {reverseAndRepostMutation.isPending ? "جاري المعالجة..." : "تأكيد العكس وإعادة الترحيل"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </TooltipProvider>
    </ERPLayout>
  );
}
