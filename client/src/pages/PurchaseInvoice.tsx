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
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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

  // ── Fast Entry state ──────────────────────────────────────────────────────
  const [fastEntry, setFastEntry] = useState("");
  const [fastQty, setFastQty] = useState(1);
  const [fastLoading, setFastLoading] = useState(false);
  const fastEntryRef = useRef<HTMLInputElement | null>(null);

  // ── Fast Entry handler ────────────────────────────────────────────────────
  const handleFastEntry = useCallback(async (raw: string, qty: number) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    let term = trimmed;
    let resolvedQty = qty;
    const starIdx = trimmed.lastIndexOf("*");
    if (starIdx > 0) {
      const qtyPart = Number(trimmed.slice(starIdx + 1));
      if (!isNaN(qtyPart) && qtyPart > 0) {
        term = trimmed.slice(0, starIdx).trim();
        resolvedQty = qtyPart;
      }
    }
    setFastLoading(true);
    try {
      // Search via existing product list query
      setProductSearch(term);
      setActiveLineId(null);
      setShowProductSearch(true);
      setFastEntry("");
      setFastQty(1);
    } catch {
      toast.error("خطأ في البحث السريع");
    } finally {
      setFastLoading(false);
    }
  }, []);

  const isPosted = status === "posted" || status === "reversed";
  const selectedSupplier = (suppliersData?.data || []).find((s: any) => s.id === supplierId);

  return (
    <ERPLayout>
      <div className="flex flex-col h-full" dir="rtl" style={{ overflow: "hidden", background: "#f8fafc" }}>

        {/* ══ §1 STICKY NAVY ACTION BAR ══════════════════════════════════════ */}
        <div style={{
          background: "linear-gradient(135deg,#1e3a5f 0%,#0d2240 100%)",
          borderBottom: "2px solid #0d2240",
          height: 44, display: "flex", alignItems: "center", gap: 10,
          padding: "0 14px", position: "sticky", top: 0, zIndex: 100, flexShrink: 0,
        }}>
          {/* Breadcrumb */}
          <button onClick={() => navigate("/purchases")}
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 4 }}>
            <ArrowRight size={13} style={{ transform: "rotate(180deg)" }} />المشتريات
          </button>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

          {/* Title + Invoice# */}
          <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>فاتورة مشتريات</span>
          {existingInvoice?.invoiceNumber && (
            <span style={{ fontSize: 11, fontFamily: "monospace", color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 7px" }}>
              {existingInvoice.invoiceNumber}
            </span>
          )}

          {/* Status badge */}
          {status === "posted" ? (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#4ade80", background: "rgba(74,222,128,0.12)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 10, padding: "2px 9px", fontWeight: 600 }}>
              <CheckCircle size={11} />مرحَّلة
            </span>
          ) : status === "reversed" ? (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#f87171", background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.3)", borderRadius: 10, padding: "2px 9px", fontWeight: 600 }}>
              <RefreshCw size={11} />معكوسة
            </span>
          ) : (
            <span style={{ fontSize: 11, color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 10, padding: "2px 9px" }}>مسودة</span>
          )}

          <div style={{ flex: 1 }} />

          {/* F-key hints */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#6b9bc8", fontSize: 11 }}>
            {([["F1","جديد"],["F2","حفظ"],["F5","مصاريف"],["F10","ترحيل"],["Esc","رجوع"]] as [string,string][]).map(([k,l]) => (
              <span key={k} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <kbd style={{ background: "#162d4a", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 5px", fontFamily: "monospace", fontSize: 10 }}>{k}</kbd>
                <span>{l}</span>
              </span>
            ))}
          </div>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

          {/* Action buttons */}
          <button onClick={() => navigate("/purchases/new")} title="F1"
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <Plus size={12} />جديد
          </button>
          <button onClick={handleSaveDraft} title="F2"
            disabled={saveDraftMutation.isPending || updateDraftMutation.isPending || isPosted}
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: isPosted ? "default" : "pointer", padding: "5px 10px", borderRadius: 4, opacity: isPosted ? 0.4 : 1 }}>
            <Save size={12} />حفظ F2
          </button>
          <button onClick={() => setShowExpensesDrawer(v => !v)} title="F5"
            style={{ display: "flex", alignItems: "center", gap: 5, color: showExpensesDrawer ? "#93c5fd" : "#a8c4e0", fontSize: 12, background: showExpensesDrawer ? "rgba(147,197,253,0.1)" : "none", border: `1px solid ${showExpensesDrawer ? "#3b82f6" : "#2d5a8e"}`, cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <DollarSign size={12} />مصاريف F5
            {expenseLines.length > 0 && <span style={{ background: "#f59e0b", color: "#000", borderRadius: "50%", width: 16, height: 16, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700 }}>{expenseLines.length}</span>}
          </button>
          <button onClick={handlePost} title="F10"
            disabled={postMutation.isPending || reverseAndRepostMutation.isPending}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              color: "#fff", fontSize: 12, fontWeight: 700,
              background: isPosted ? "#b45309" : "#16a34a",
              border: "none", cursor: "pointer", padding: "6px 16px", borderRadius: 4,
              opacity: (postMutation.isPending || reverseAndRepostMutation.isPending) ? 0.7 : 1
            }}>
            {isPosted ? <RefreshCw size={13} /> : <CheckCircle size={13} />}
            {isPosted ? "عكس وإعادة ترحيل F10" : "ترحيل F10"}
          </button>
        </div>

        {/* ══ §2 SUPPLIER / HEADER PANEL ═════════════════════════════════════ */}
        <div style={{ background: "#f0f6ff", borderBottom: "1px solid #dde6f0", flexShrink: 0 }}>

          {/* Posted warning banner */}
          {isPosted && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 14px", background: "rgba(180,83,9,0.08)", borderBottom: "1px solid rgba(180,83,9,0.15)" }}>
              <AlertTriangle size={13} color="#b45309" />
              <span style={{ fontSize: 11, color: "#b45309", fontWeight: 600 }}>الفاتورة مرحَّلة — لتعديلها اضغط F10 لعكسها مع الحفاظ على سجل المراجعة</span>
            </div>
          )}

          {/* Header fields row */}
          <div style={{ display: "flex", alignItems: "stretch", minHeight: 44 }}>

            {/* Supplier block */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 14px", borderLeft: "1px solid #dde6f0", minWidth: 280, position: "relative" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1, flex: 1 }}>
                <span className="erp-label">المورد</span>
                {isPosted ? (
                  <span className="erp-value" style={{ fontWeight: 700, color: "#1e3a5f" }}>{selectedSupplier?.nameAr || "—"}</span>
                ) : (
                  <div style={{ position: "relative" }}>
                    <input
                      ref={supplierSearchRef}
                      value={supplierId ? (selectedSupplier?.nameAr || "") : supplierSearch}
                      onChange={e => { setSupplierSearch(e.target.value); setSupplierId(null); setShowSupplierSearch(true); }}
                      onFocus={() => setShowSupplierSearch(true)}
                      placeholder="اختر المورد..."
                      className="erp-input"
                      style={{ width: 200 }}
                    />
                    {showSupplierSearch && !supplierId && (
                      <div style={{ position: "absolute", top: "100%", right: 0, zIndex: 200, width: 260, background: "#fff", border: "1px solid #dde6f0", borderRadius: 4, boxShadow: "0 8px 24px rgba(0,0,0,0.12)", maxHeight: 200, overflowY: "auto" }}>
                        {searchSuppliers.map((s: any) => (
                          <button key={s.id} style={{ width: "100%", textAlign: "right", padding: "8px 12px", fontSize: 13, background: "none", border: "none", cursor: "pointer", borderBottom: "1px solid #f1f5f9" }}
                            onMouseDown={() => { setSupplierId(s.id); setShowSupplierSearch(false); setSupplierSearch(""); }}>
                            <div style={{ fontWeight: 600, color: "#1e293b" }}>{s.nameAr}</div>
                            {s.phone && <div style={{ fontSize: 11, color: "#94a3b8" }}>{s.phone}</div>}
                          </button>
                        ))}
                        {searchSuppliers.length === 0 && <div style={{ padding: "10px 12px", fontSize: 12, color: "#94a3b8" }}>لا توجد نتائج</div>}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {supplierId && (
                <button onClick={() => setShowSupplierPanel(v => !v)} title="تفاصيل المورد"
                  style={{ height: 26, padding: "0 8px", fontSize: 11, color: showSupplierPanel ? "#3b82f6" : "#6b9bc8", background: showSupplierPanel ? "rgba(59,130,246,0.1)" : "none", border: `1px solid ${showSupplierPanel ? "#3b82f6" : "#dde6f0"}`, borderRadius: 4, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {showSupplierPanel ? "▲ تفاصيل" : "▼ تفاصيل"}
                </button>
              )}
            </div>

            {/* Date block */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 12px", borderLeft: "1px solid #dde6f0" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span className="erp-label">تاريخ الفاتورة</span>
                <input type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)}
                  disabled={isPosted} className="erp-input" style={{ width: 130 }} />
              </div>
              {paymentMethod === "credit" && (
                <>
                  <div style={{ width: 1, height: 24, background: "#dde6f0" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    <span className="erp-label">تاريخ الاستحقاق</span>
                    <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
                      disabled={isPosted} className="erp-input" style={{ width: 130 }} />
                  </div>
                </>
              )}
            </div>

            {/* Warehouse block */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 12px", borderLeft: "1px solid #dde6f0" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span className="erp-label">المستودع</span>
                <Select value={warehouseId?.toString() || ""} onValueChange={(v) => setWarehouseId(Number(v))} disabled={isPosted}>
                  <SelectTrigger className="erp-input" style={{ width: 120 }}><SelectValue placeholder="اختر..." /></SelectTrigger>
                  <SelectContent>
                    {(warehousesData || []).map((w: any) => (
                      <SelectItem key={w.id} value={w.id.toString()}>{w.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Payment + Supplier Ref block */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 12px", borderLeft: "1px solid #dde6f0" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span className="erp-label">طريقة الدفع</span>
                <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)} disabled={isPosted}>
                  <SelectTrigger className="erp-input" style={{ width: 90 }}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">نقدي</SelectItem>
                    <SelectItem value="credit">آجل</SelectItem>
                    <SelectItem value="bank">بنك</SelectItem>
                    <SelectItem value="cheque">شيك</SelectItem>
                    <SelectItem value="transfer">تحويل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div style={{ width: 1, height: 24, background: "#dde6f0" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span className="erp-label">رقم فاتورة المورد</span>
                <input value={supplierInvoiceNumber} onChange={e => setSupplierInvoiceNumber(e.target.value)}
                  placeholder="اختياري" disabled={isPosted} className="erp-input" style={{ width: 120 }} />
              </div>
            </div>

            {/* Lines count */}
            <div style={{ display: "flex", alignItems: "center", padding: "0 14px", marginRight: "auto" }}>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>{lines.length} صنف</span>
            </div>
          </div>

          {/* Supplier Details Expansion Panel */}
          {showSupplierPanel && supplierDetails && (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 24, padding: "10px 14px", borderTop: "1px solid #dde6f0", background: "#f8faff" }}>
              <button onClick={() => setShowSupplierPanel(false)}
                style={{ marginRight: "auto", fontSize: 11, color: "#94a3b8", background: "none", border: "none", cursor: "pointer" }}>✕ إغلاق</button>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 140 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>رصيد AP</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>{formatCurrency(supplierDetails.apBalance)}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>حد الائتمان</span>
                <span style={{ fontSize: 13, color: "#1e293b" }}>{formatCurrency(supplierDetails.creditLimit)}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>أيام الائتمان</span>
                <span style={{ fontSize: 13, color: "#1e293b" }}>{supplierDetails.creditDays} يوم</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>تقادم الديون</span>
                <div style={{ display: "flex", gap: 8, fontSize: 11 }}>
                  {supplierDetails.aging.current30 > 0 && <span style={{ color: "#16a34a" }}>0-30: {formatCurrency(supplierDetails.aging.current30)}</span>}
                  {supplierDetails.aging.days3160 > 0 && <span style={{ color: "#d97706" }}>31-60: {formatCurrency(supplierDetails.aging.days3160)}</span>}
                  {supplierDetails.aging.days6190 > 0 && <span style={{ color: "#dc2626" }}>61-90: {formatCurrency(supplierDetails.aging.days6190)}</span>}
                  {supplierDetails.aging.over90 > 0 && <span style={{ color: "#7f1d1d", fontWeight: 700 }}>+90: {formatCurrency(supplierDetails.aging.over90)}</span>}
                </div>
              </div>
              {supplierDetails.recentPrices?.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>آخر أسعار شراء</span>
                  <div style={{ display: "flex", gap: 12 }}>
                    {supplierDetails.recentPrices.slice(0, 4).map((p: any, i: number) => (
                      <div key={i} style={{ fontSize: 11 }}>
                        <div style={{ fontWeight: 600, color: "#1e293b", maxWidth: 100, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{p.productName}</div>
                        <div style={{ color: "#64748b" }}>{formatCurrency(p.unitCost)} · {p.invoiceNumber}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ══ §3 FAST ENTRY LINE ═════════════════════════════════════════════ */}
        {!isPosted && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 12px", background: "#eef2f7", borderBottom: "1px solid #dde6f0", flexShrink: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#1e3a5f", whiteSpace: "nowrap", minWidth: 68 }}>إدخال سريع</span>
            <input
              ref={fastEntryRef}
              type="text"
              value={fastEntry}
              onChange={e => setFastEntry(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleFastEntry(fastEntry, fastQty); } }}
              placeholder="باركود أو كود أو اسم الصنف... (أو: كود*كمية)"
              disabled={fastLoading}
              style={{ flex: 1, maxWidth: 400, height: 30, fontSize: 13, padding: "0 10px", border: "1px solid #b8cee4", borderRadius: 4, background: "#fff", color: "#111", outline: "none", boxSizing: "border-box" }}
            />
            <span style={{ fontSize: 11, color: "#64748b" }}>كمية:</span>
            <input type="number" min={1} step={1} value={fastQty}
              onChange={e => setFastQty(Math.max(1, Number(e.target.value) || 1))}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleFastEntry(fastEntry, fastQty); } }}
              style={{ width: 60, height: 30, fontSize: 13, textAlign: "center", border: "1px solid #b8cee4", borderRadius: 4, background: "#fff", color: "#111", padding: "0 4px" }}
            />
            <button onClick={() => handleFastEntry(fastEntry, fastQty)}
              disabled={fastLoading || !fastEntry.trim()}
              style={{ height: 30, padding: "0 14px", fontSize: 12, fontWeight: 600, background: fastEntry.trim() ? "#2563eb" : "#e2e8f0", color: fastEntry.trim() ? "#fff" : "#94a3b8", border: "none", borderRadius: 4, cursor: fastEntry.trim() ? "pointer" : "default", whiteSpace: "nowrap" }}>
              إضافة ↵
            </button>
            <span style={{ fontSize: 10, color: "#94a3b8", whiteSpace: "nowrap" }}>كود*3 = كمية 3</span>
          </div>
        )}

        {/* ══ MAIN CONTENT: Grid + Supplier Panel ════════════════════════════ */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

          {/* ══ §4 MAIN PURCHASE LINES GRID ════════════════════════════════ */}
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 36 }} />
                <col style={{ width: 110 }} />
                <col />
                <col style={{ width: 110 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 80 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 110 }} />
                {!isPosted && <col style={{ width: 36 }} />}
              </colgroup>
              <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
                <tr style={{ background: "#1e3a5f", color: "#e2e8f0", borderBottom: "2px solid #0d2240" }}>
                  {["#","كود الصنف","اسم الصنف","الوحدة F7","الكمية","سعر الوحدة","خصم%","نوع VAT","VAT","الإجمالي"].map((h,i) => (
                    <th key={i} style={{ padding: "8px 6px", textAlign: i <= 2 ? (i===0?"center":"right") : "center", fontSize: 12, fontWeight: 700 }}>{h}</th>
                  ))}
                  {!isPosted && <th style={{ padding: "8px 4px" }} />}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => {
                  const isActive = activeLineId === line.id;
                  const isEven = idx % 2 === 0;
                  return (
                    <tr key={line.id}
                      onClick={() => setActiveLineId(line.id)}
                      style={{
                        background: isActive ? "rgba(37,99,235,0.07)" : (isEven ? "#f8fafc" : "#fff"),
                        borderBottom: "1px solid #e9eef5",
                        borderRight: isActive ? "3px solid #2563eb" : "3px solid transparent",
                        cursor: "pointer"
                      }}>
                      <td style={{ padding: "6px 4px", textAlign: "center", fontSize: 11, color: "#94a3b8" }}>{idx + 1}</td>

                      {/* Item Code / Search */}
                      <td style={{ padding: "4px 6px" }}>
                        <button
                          style={{ width: "100%", textAlign: "right", fontSize: 12, padding: "4px 6px", background: line.productCode ? "transparent" : "#fff7ed", border: `1px solid ${line.productCode ? "#e2e8f0" : "#fed7aa"}`, borderRadius: 3, cursor: isPosted ? "default" : "pointer", color: line.productCode ? "#1e293b" : "#94a3b8", fontFamily: "monospace" }}
                          onClick={() => !isPosted && openProductSearch(line.id)}
                          disabled={isPosted}>
                          {line.productCode || "F6 بحث"}
                        </button>
                      </td>

                      {/* Item Name */}
                      <td style={{ padding: "4px 8px" }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {line.productName || "—"}
                        </div>
                        {line.onHandQty > 0 && <div style={{ fontSize: 10, color: "#16a34a" }}>رصيد: {line.onHandQty}</div>}
                      </td>

                      {/* Unit */}
                      <td style={{ padding: "4px 6px", textAlign: "center" }}>
                        <button
                          style={{ width: "100%", fontSize: 12, padding: "4px 6px", background: "transparent", border: "1px solid #e2e8f0", borderRadius: 3, cursor: (!isPosted && line.availableUnits.length > 1) ? "pointer" : "default", color: "#475569" }}
                          onClick={() => !isPosted && line.availableUnits.length > 1 && setShowUnitDialog({ lineId: line.id })}
                          disabled={isPosted}>
                          {line.unitName || "—"}
                        </button>
                      </td>

                      {/* Qty */}
                      <td style={{ padding: "4px 6px" }}>
                        <Input
                          ref={el => { qtyRefs.current[line.id] = el; }}
                          type="number"
                          value={line.qty || ""}
                          onChange={e => updateLine(line.id, "qty", Number(e.target.value))}
                          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addNewLine(); } }}
                          className="h-7 text-sm text-center"
                          style={{ width: "100%" }}
                          min={0}
                          disabled={isPosted}
                        />
                      </td>

                      {/* Unit Cost */}
                      <td style={{ padding: "4px 6px" }}>
                        <Input
                          type="number"
                          value={line.unitCost || ""}
                          onChange={e => updateLine(line.id, "unitCost", Number(e.target.value))}
                          className="h-7 text-sm text-center"
                          style={{ width: "100%" }}
                          min={0} step={0.01}
                          disabled={isPosted}
                        />
                      </td>

                      {/* Discount% */}
                      <td style={{ padding: "4px 6px" }}>
                        <Input
                          type="number"
                          value={line.discountPercent || ""}
                          onChange={e => updateLine(line.id, "discountPercent", Number(e.target.value))}
                          className="h-7 text-sm text-center"
                          style={{ width: "100%" }}
                          min={0} max={100}
                          disabled={isPosted}
                        />
                      </td>

                      {/* VAT Type */}
                      <td style={{ padding: "4px 4px" }}>
                        <Select value={line.vatType} onValueChange={v => updateLine(line.id, "vatType", v as VatType)} disabled={isPosted}>
                          <SelectTrigger className="h-7 text-xs" style={{ width: "100%" }}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {Object.entries(VAT_LABELS).map(([k, v]) => (
                              <SelectItem key={k} value={k}>{v}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>

                      {/* VAT Amount */}
                      <td style={{ padding: "6px 6px", textAlign: "center", fontSize: 12, color: "#3b82f6", fontFamily: "monospace" }}>
                        {formatCurrency(line.vatAmount)}
                      </td>

                      {/* Line Total */}
                      <td style={{ padding: "6px 6px", textAlign: "center", fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>
                        {formatCurrency(line.netTotal)}
                      </td>

                      {/* Delete */}
                      {!isPosted && (
                        <td style={{ padding: "4px 2px", textAlign: "center" }}>
                          <button onClick={e => { e.stopPropagation(); deleteLine(line.id); }}
                            style={{ width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer", color: "#ef4444", borderRadius: 3 }}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}

                {/* Add line row */}
                {!isPosted && (
                  <tr>
                    <td colSpan={11} style={{ padding: "4px 8px" }}>
                      <button onClick={addNewLine}
                        style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#64748b", background: "none", border: "none", cursor: "pointer", padding: "4px 8px" }}>
                        <Plus size={13} />إضافة صنف جديد (أو اضغط Enter في حقل الكمية)
                      </button>
                    </td>
                  </tr>
                )}

                {lines.length === 0 && (
                  <tr>
                    <td colSpan={11} style={{ textAlign: "center", padding: 32, color: "#94a3b8", fontSize: 13 }}>
                      <Package size={28} color="#cbd5e1" style={{ display: "block", margin: "0 auto 8px" }} />
                      ابدأ بإدخال الأصناف من حقل الإدخال السريع أعلاه أو اضغط "إضافة صنف"
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ══ §6 ADDITIONAL COSTS / EXPENSE ALLOCATION ═══════════════════════ */}
        {showExpensesDrawer && (
          <div style={{ background: "#f8fafc", borderTop: "2px solid #1e3a5f", flexShrink: 0 }}>
            {/* Expenses header */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", borderBottom: "1px solid #dde6f0", background: "#f0f6ff" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>تكاليف الإنزال — Landing Cost</span>
              {/* Allocation mode toggle */}
              <div style={{ display: "flex", alignItems: "center", gap: 2, background: "#e2e8f0", borderRadius: 4, padding: 2 }}>
                {(["auto","manual"] as const).map(mode => (
                  <button key={mode}
                    style={{ padding: "3px 10px", fontSize: 11, fontWeight: 600, borderRadius: 3, border: "none", cursor: isPosted ? "default" : "pointer", background: allocationMode === mode ? "#fff" : "transparent", color: allocationMode === mode ? "#1e3a5f" : "#64748b", boxShadow: allocationMode === mode ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}
                    onClick={() => {
                      if (isPosted) return;
                      setAllocationMode(mode);
                      if (mode === "manual") {
                        setShowManualGrid(true);
                        const totalCap = expenseLines.filter(e => e.capitalize).reduce((s, e) => s + e.amount, 0);
                        const totalVal = lines.reduce((s, l) => s + l.lineTotal, 0);
                        setManualAllocations(lines.map(l => ({
                          lineId: l.id,
                          productName: l.productName,
                          lineTotal: l.lineTotal,
                          manualAllocatedAmount: totalVal > 0 ? (l.lineTotal / totalVal) * totalCap : totalCap / Math.max(lines.length, 1),
                          manualAllocatedPercent: totalVal > 0 ? (l.lineTotal / totalVal) * 100 : 100 / Math.max(lines.length, 1),
                        })));
                      } else {
                        setShowManualGrid(false);
                      }
                    }}>
                    {mode === "auto" ? "تلقائي" : "يدوي"}
                  </button>
                ))}
              </div>
              <div style={{ flex: 1 }} />
              {!isPosted && (
                <button onClick={addExpenseLine}
                  style={{ display: "flex", alignItems: "center", gap: 5, height: 28, padding: "0 12px", fontSize: 12, color: "#1e3a5f", background: "#fff", border: "1px solid #b8cee4", borderRadius: 4, cursor: "pointer" }}>
                  <Plus size={12} />إضافة مصروف
                </button>
              )}
              <button onClick={() => setShowExpensesDrawer(false)}
                style={{ height: 28, width: 28, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer", color: "#64748b" }}>
                <X size={14} />
              </button>
            </div>

            {/* Expense lines table */}
            <div style={{ padding: "8px 14px" }}>
              {/* Column headers */}
              <div style={{ display: "grid", gridTemplateColumns: "130px 1fr 100px 60px 80px 80px 32px", gap: 6, marginBottom: 4 }}>
                {["نوع المصروف","وصف","المبلغ","VAT%","مبلغ VAT","نوع التوزيع",""].map((h,i) => (
                  <span key={i} style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{h}</span>
                ))}
              </div>

              {expenseLines.map(exp => (
                <div key={exp.id} style={{ display: "grid", gridTemplateColumns: "130px 1fr 100px 60px 80px 80px 32px", gap: 6, marginBottom: 5, alignItems: "center" }}>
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
                  <span style={{ fontSize: 12, textAlign: "center", color: "#64748b", fontFamily: "monospace" }}>{formatCurrency(exp.vatAmount)}</span>
                  <button
                    style={{ padding: "3px 6px", fontSize: 11, fontWeight: 600, borderRadius: 3, border: `1px solid ${exp.capitalize ? "#86efac" : "#e2e8f0"}`, background: exp.capitalize ? "#dcfce7" : "#f8fafc", color: exp.capitalize ? "#15803d" : "#64748b", cursor: isPosted ? "default" : "pointer" }}
                    onClick={() => !isPosted && updateExpenseLine(exp.id, "capitalize", !exp.capitalize)}
                    title={exp.capitalize ? "مرسمل على المخزون" : "غير مرسمل - يذهب للمصروفات"}>
                    {exp.capitalize ? "مخزون" : "مصروف"}
                  </button>
                  {!isPosted ? (
                    <button onClick={() => setExpenseLines(prev => prev.filter(e => e.id !== exp.id))}
                      style={{ width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer", color: "#ef4444" }}>
                      <Trash2 size={13} />
                    </button>
                  ) : <span />}
                </div>
              ))}

              {expenseLines.length === 0 && (
                <div style={{ textAlign: "center", padding: "12px 0", fontSize: 12, color: "#94a3b8", border: "1px dashed #dde6f0", borderRadius: 4 }}>
                  لا توجد مصاريف إضافية. اضغط "إضافة مصروف" لإضافة شحن أو جمارك أو تأمين...
                </div>
              )}

              {/* Expense summary row */}
              {expenseLines.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6, paddingTop: 6, borderTop: "1px solid #e2e8f0" }}>
                  <div style={{ display: "flex", gap: 16, fontSize: 11 }}>
                    <span>مرسمل على المخزون: <strong style={{ color: "#16a34a" }}>{formatCurrency(expenseLines.filter(e => e.capitalize).reduce((s,e) => s+e.amount, 0))}</strong></span>
                    <span>غير مرسمل: <strong style={{ color: "#f59e0b" }}>{formatCurrency(expenseLines.filter(e => !e.capitalize).reduce((s,e) => s+e.amount, 0))}</strong></span>
                    <span>VAT المصاريف: <strong>{formatCurrency(expenseLines.reduce((s,e) => s+e.vatAmount, 0))}</strong></span>
                  </div>
                  <span style={{ fontSize: 11, padding: "2px 8px", border: "1px solid #dde6f0", borderRadius: 10, color: "#64748b" }}>
                    {allocationMode === "manual" ? "تخصيص يدوي" : "تخصيص تلقائي (Value-Based)"}
                  </span>
                </div>
              )}

              {/* Manual Allocation Grid */}
              {allocationMode === "manual" && showManualGrid && manualAllocations.length > 0 && (
                <div style={{ marginTop: 10, border: "1px solid #dde6f0", borderRadius: 4, padding: "10px 12px", background: "#fff" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#1e3a5f" }}>شبكة التخصيص اليدوي</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {(() => {
                        const totalCap = expenseLines.filter(e => e.capitalize).reduce((s,e) => s+e.amount, 0);
                        const allocSum = manualAllocations.reduce((s,a) => s+a.manualAllocatedAmount, 0);
                        const diff = Math.abs(allocSum - totalCap);
                        return diff < 0.01
                          ? <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 700 }}>✓ متوازن</span>
                          : <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 700 }}>فرق: {formatCurrency(diff)}</span>;
                      })()}
                      <button onClick={() => {
                        const totalCap = expenseLines.filter(e => e.capitalize).reduce((s,e) => s+e.amount, 0);
                        const totalVal = lines.reduce((s,l) => s+l.lineTotal, 0);
                        setManualAllocations(lines.map(l => ({
                          lineId: l.id, productName: l.productName, lineTotal: l.lineTotal,
                          manualAllocatedAmount: totalVal > 0 ? (l.lineTotal/totalVal)*totalCap : totalCap/Math.max(lines.length,1),
                          manualAllocatedPercent: totalVal > 0 ? (l.lineTotal/totalVal)*100 : 100/Math.max(lines.length,1),
                        })));
                      }} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#1e3a5f", background: "#f0f6ff", border: "1px solid #b8cee4", borderRadius: 3, padding: "3px 8px", cursor: "pointer" }}>
                        <RefreshCw size={11} />إعادة حساب تلقائي
                      </button>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 90px 120px 80px", gap: 6, marginBottom: 4 }}>
                    {["الصنف","إجمالي السطر","المبلغ المخصص","النسبة %"].map((h,i) => (
                      <span key={i} style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>{h}</span>
                    ))}
                  </div>
                  {manualAllocations.map(alloc => (
                    <div key={alloc.lineId} style={{ display: "grid", gridTemplateColumns: "1fr 90px 120px 80px", gap: 6, alignItems: "center", marginBottom: 4 }}>
                      <span style={{ fontSize: 12, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{alloc.productName}</span>
                      <span style={{ fontSize: 12, color: "#64748b", fontFamily: "monospace" }}>{formatCurrency(alloc.lineTotal)}</span>
                      <Input type="number" value={alloc.manualAllocatedAmount || ""} className="h-7 text-xs"
                        onChange={e => {
                          const totalCap = expenseLines.filter(ex => ex.capitalize).reduce((s,ex) => s+ex.amount, 0);
                          const newAmt = Number(e.target.value);
                          setManualAllocations(prev => prev.map(a => a.lineId === alloc.lineId
                            ? { ...a, manualAllocatedAmount: newAmt, manualAllocatedPercent: totalCap > 0 ? (newAmt/totalCap)*100 : 0 } : a));
                        }} disabled={isPosted} />
                      <Input type="number" value={alloc.manualAllocatedPercent ? alloc.manualAllocatedPercent.toFixed(2) : ""} className="h-7 text-xs"
                        onChange={e => {
                          const totalCap = expenseLines.filter(ex => ex.capitalize).reduce((s,ex) => s+ex.amount, 0);
                          const newPct = Number(e.target.value);
                          setManualAllocations(prev => prev.map(a => a.lineId === alloc.lineId
                            ? { ...a, manualAllocatedPercent: newPct, manualAllocatedAmount: (newPct/100)*totalCap } : a));
                        }} disabled={isPosted} />
                    </div>
                  ))}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 90px 120px 80px", gap: 6, borderTop: "1px solid #e2e8f0", paddingTop: 5, marginTop: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>المجموع</span>
                    <span style={{ fontSize: 12, fontWeight: 700, fontFamily: "monospace" }}>{formatCurrency(lines.reduce((s,l) => s+l.lineTotal, 0))}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, fontFamily: "monospace", color: Math.abs(manualAllocations.reduce((s,a) => s+a.manualAllocatedAmount,0) - expenseLines.filter(e=>e.capitalize).reduce((s,e)=>s+e.amount,0)) < 0.01 ? "#16a34a" : "#dc2626" }}>
                      {formatCurrency(manualAllocations.reduce((s,a) => s+a.manualAllocatedAmount,0))} / {formatCurrency(expenseLines.filter(e=>e.capitalize).reduce((s,e)=>s+e.amount,0))}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>{manualAllocations.reduce((s,a) => s+a.manualAllocatedPercent,0).toFixed(1)}%</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══ §7 STICKY SUMMARY FOOTER ═══════════════════════════════════════ */}
        <div style={{ display: "flex", alignItems: "stretch", flexShrink: 0, background: "#f1f5f9", borderTop: "2px solid #dde6f0", minHeight: 48 }}>

          {/* Footer action buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: "1px solid #dde6f0" }}>
            <button onClick={handleSaveDraft}
              disabled={saveDraftMutation.isPending || updateDraftMutation.isPending || isPosted}
              style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 12px", fontSize: 12, color: isPosted ? "#94a3b8" : "#475569", background: "#fff", border: `1px solid ${isPosted ? "#e2e8f0" : "#cbd5e1"}`, borderRadius: 4, cursor: isPosted ? "default" : "pointer", fontWeight: 600, opacity: isPosted ? 0.5 : 1 }}>
              <Save size={12} />{saveDraftMutation.isPending || updateDraftMutation.isPending ? "جاري..." : "حفظ F2"}
            </button>
            <button onClick={handlePost}
              disabled={postMutation.isPending || reverseAndRepostMutation.isPending}
              style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 14px", fontSize: 12, fontWeight: 700, color: "#fff", background: isPosted ? "#b45309" : "#16a34a", border: "none", borderRadius: 4, cursor: "pointer", opacity: (postMutation.isPending || reverseAndRepostMutation.isPending) ? 0.7 : 1 }}>
              {isPosted ? <RefreshCw size={13} /> : <CheckCircle size={13} />}
              {isPosted ? "عكس وإعادة ترحيل" : "ترحيل F10"}
            </button>
          </div>

          {/* Totals */}
          <div style={{ display: "flex", alignItems: "stretch", flex: 1 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 16px", borderLeft: "1px solid #dde6f0", minWidth: 100 }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>الإجمالي قبل VAT</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: "#1e293b", fontFamily: "monospace" }}>{formatCurrency(totals.subtotal)}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 16px", borderLeft: "1px solid #dde6f0", minWidth: 100 }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>VAT المدخلات</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#3b82f6", fontFamily: "monospace" }}>{formatCurrency(totals.vatTotal)}</span>
            </div>
            {totals.expensesTotal > 0 && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 16px", borderLeft: "1px solid #dde6f0", minWidth: 110 }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>مصاريف إضافية</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#f59e0b", fontFamily: "monospace" }}>{formatCurrency(totals.expensesTotal + totals.expensesVat)}</span>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 24px", borderLeft: "1px solid #c7d2fe", minWidth: 140, background: "#eef2ff" }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "#1e3a5f" }}>صافي المستحق</span>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#1e3a5f", fontFamily: "monospace" }}>
                {formatCurrency(totals.netPayable)}<span style={{ fontSize: 11, fontWeight: 400, color: "#64748b", marginRight: 4 }}>ر.س</span>
              </span>
            </div>
          </div>
        </div>

        {/* ══ DIALOGS ═════════════════════════════════════════════════════════ */}

        {/* Product Search Dialog */}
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
                  لا توجد نتائج.{" "}
                  <button className="text-primary underline text-xs"
                    onClick={() => { setShowProductSearch(false); navigate("/products/new"); }}>
                    إضافة صنف جديد
                  </button>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Reverse & Repost Dialog */}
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

        {/* Unit Dialog */}
        {showUnitDialog && (() => {
          const line = lines.find(l => l.id === showUnitDialog.lineId);
          if (!line) return null;
          return (
            <Dialog open={!!showUnitDialog} onOpenChange={() => setShowUnitDialog(null)}>
              <DialogContent className="max-w-sm" dir="rtl">
                <DialogHeader>
                  <DialogTitle className="text-sm flex items-center gap-2">
                    <Package className="h-4 w-4 text-blue-500" />
                    تغيير الوحدة — {line.productName}
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-1.5">
                  {line.availableUnits.map((u) => (
                    <button key={u.id}
                      className={cn("w-full flex items-center justify-between px-3 py-2 rounded border text-sm hover:bg-muted/50 transition-colors",
                        line.unitId === u.id && "border-primary bg-primary/5")}
                      onClick={() => {
                        updateLine(showUnitDialog.lineId, "unitId", u.id);
                        updateLine(showUnitDialog.lineId, "unitName", u.name);
                        updateLine(showUnitDialog.lineId, "unitConversionRatio", u.conversionRatio);
                        setShowUnitDialog(null);
                      }}>
                      <span className="font-medium">{u.name}</span>
                      <span className="text-xs text-muted-foreground">×{u.conversionRatio}</span>
                    </button>
                  ))}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowUnitDialog(null)}>إغلاق</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          );
        })()}

      </div>
    </ERPLayout>
  );
}
