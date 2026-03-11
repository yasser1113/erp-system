/**
 * SalesCreate — Enterprise Smart Mode
 *
 * F-Key System:
 *   F1  → New Invoice
 *   F2  → Save Draft
 *   F3  → Edit Posted (Reversal)
 *   F4  → Print
 *   F5  → Invoice Discount
 *   F6  → Search Item (focus grid search)
 *   F7  → Change Unit (opens unit picker for active line)
 *   F8  → Item Card
 *   F9  → Line Discount
 *   F10 → Post (no confirmation)
 *   F11 → Toggle Quick Drawer
 *   Esc → Cancel / Close dialog
 *   Shift+Delete → Delete active line
 */
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Plus, Send, Package, Wrench, Gift,
  ShieldAlert, User, ChevronRight, Printer,
  AlertTriangle, CheckCircle, X, Edit3,
  TrendingUp, FileText, BarChart3, Activity, CreditCard,
  AlertCircle, Info
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import SmartSearch, { type SmartSearchResult } from "@/components/SmartSearch";
import ItemPickerDialog, { type PickedItem } from "@/components/ItemPickerDialog";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useHcMode } from "@/contexts/ThemeContext";

// ─── Types ────────────────────────────────────────────────────────────────────
interface InvoiceLine {
  _id: string;
  productId: number;
  productCode: string;
  productNameAr: string;
  itemType: "stock" | "service" | "bundle";
  unitId?: number;
  unitName: string;
  unitConversionRatio: number;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  stockQty?: number;
  avgCost?: number;
  lastPrice?: number;
  isBundleLine?: boolean;
  bundleCostSnapshot?: number;
}

function newLine(): InvoiceLine {
  return {
    _id: Math.random().toString(36).slice(2),
    productId: 0,
    productCode: "",
    productNameAr: "",
    itemType: "stock",
    unitName: "وحدة",
    unitConversionRatio: 1,
    quantity: 1,
    unitPrice: 0,
    costPrice: 0,
    discountPercent: 0,
    discountAmount: 0,
    taxRate: 15,
    taxAmount: 0,
    lineTotal: 0,
  };
}

function fmt(v: number | null | undefined) {
  const n = Number(v ?? 0);
  if (!isFinite(n)) return "0.00";
  return new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function calcLine(line: InvoiceLine): InvoiceLine {
  const qty = Number(line.quantity) || 0;
  const price = Number(line.unitPrice) || 0;
  const gross = qty * price;
  const discPct = Number(line.discountPercent) || 0;
  const discFixed = Number(line.discountAmount) || 0;
  const discAmt = discFixed > 0 ? discFixed : (gross * discPct) / 100;
  const net = gross - discAmt;
  const taxRate = Number(line.taxRate) || 0;
  const taxAmt = (net * taxRate) / 100;
  return { ...line, discountAmount: discAmt, taxAmount: taxAmt, lineTotal: net + taxAmt };
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function SalesCreate() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // ── UI-only: High-Contrast Accountant Mode (global — from ThemeContext) ──────
  const [hcMode, toggleHcMode] = useHcMode();

  // ── Invoice Header ────────────────────────────────────────────────────────
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState<string>("");
  const [status, setStatus] = useState<"draft" | "posted" | "paid" | "partial">("draft");
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "credit">("cash");
  const [warehouseId, setWarehouseId] = useState<number>(1);
  const [invoiceDate, setInvoiceDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [dueDate, setDueDate] = useState<string>("");
  const [invoiceDiscount, setInvoiceDiscount] = useState<number>(0);
  const [invoiceType, setInvoiceType] = useState<"B2B" | "B2C">("B2C");
  const [salesRepId, setSalesRepId] = useState<number | null>(null);

  // ── Lines ─────────────────────────────────────────────────────────────────
  const [lines, setLines] = useState<InvoiceLine[]>([newLine()]);
  const [activeLineIdx, setActiveLineIdx] = useState<number>(0);

  // ── UI State ──────────────────────────────────────────────────────────────
  const [showQuickDrawer, setShowQuickDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"customer" | "invoices" | "item" | "movements" | "margin">("customer");
  const [showDiscountDialog, setShowDiscountDialog] = useState(false);
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showLineDiscountDialog, setShowLineDiscountDialog] = useState(false);
  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [showCreditWarning, setShowCreditWarning] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [editReason, setEditReason] = useState("");
  const [lineDiscountTarget, setLineDiscountTarget] = useState<number | null>(null);
  const [lineDiscountValue, setLineDiscountValue] = useState<number>(0);
  const [creditOverrideReason, setCreditOverrideReason] = useState("");
  // ── Blueprint v1: Dirty Protection ────────────────────────────────────────
  const [isDirty, setIsDirty] = useState(false);
  const [showDirtyDialog, setShowDirtyDialog] = useState(false);
  const dirtyConfirmCallbackRef = useRef<(() => void) | null>(null);

  // ── UI-only: Cashier aids (not sent to backend) ───────────────────────────
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentChannel, setPaymentChannel] = useState<"cash" | "bank" | "card">("cash");

  // ── UI-only: Fast Entry Line (§3) ─────────────────────────────────────────
  const [fastEntry, setFastEntry] = useState("");
  const [fastQty, setFastQty] = useState(1);
  const [fastLoading, setFastLoading] = useState(false);
  const fastEntryRef = useRef<HTMLInputElement | null>(null);
  const fastQtyRef = useRef<HTMLInputElement | null>(null);

  // ── UI-only: F7 Tax-Inclusive Price Helper (§7) ───────────────────────────
  const [showF7Helper, setShowF7Helper] = useState(false);
  const [f7GrossInput, setF7GrossInput] = useState("");
  const [f7TargetLineIdx, setF7TargetLineIdx] = useState<number | null>(null);
  const f7InputRef = useRef<HTMLInputElement | null>(null);

  // ── UI-only: Item Picker Dialog (F6) ─────────────────────────────────────
  const [showItemPicker, setShowItemPicker] = useState(false);
  const [pickerInitialSearch, setPickerInitialSearch] = useState("");
  const [pickerTargetIdx, setPickerTargetIdx] = useState<number>(0);
  // ── UI-only: Barcode Auto-Lookup loading state ────────────────────────────
  const [barcodeLoadingIdx, setBarcodeLoadingIdx] = useState<number | null>(null);

  // ── Refs: arrays of RefObject ─────────────────────────────────────────────
  const barcodeRefs = useRef<Array<React.RefObject<HTMLInputElement | null>>>([]);
  const searchRefs = useRef<Array<React.RefObject<HTMLInputElement | null>>>([]);
  const qtyRefs = useRef<Array<React.RefObject<HTMLInputElement | null>>>([]);
  const priceRefs = useRef<Array<React.RefObject<HTMLInputElement | null>>>([]);
  const discountRefs = useRef<Array<React.RefObject<HTMLInputElement | null>>>([]);

  while (barcodeRefs.current.length < lines.length) {
    barcodeRefs.current.push({ current: null });
  }
  while (searchRefs.current.length < lines.length) {
    searchRefs.current.push({ current: null });
  }
  while (qtyRefs.current.length < lines.length) {
    qtyRefs.current.push({ current: null });
  }
  while (priceRefs.current.length < lines.length) {
    priceRefs.current.push({ current: null });
  }
  while (discountRefs.current.length < lines.length) {
    discountRefs.current.push({ current: null });
  }

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: warehouses } = trpc.inventory.getWarehouses.useQuery();
  const { data: salesReps } = trpc.sales.getSalesReps.useQuery();
  const { data: nextNumber } = trpc.sales.getNextNumber.useQuery(
    { type: "sale" } as any,
    { enabled: !invoiceId }
  );
  // Customer details (always fetch when customer selected for header display)
  const { data: customerDetails, refetch: refetchCustomer } =
    trpc.sales.getCustomerDetails.useQuery(customerId!, {
      enabled: !!customerId,
    });
  const { data: periodCheck } = trpc.sales.checkPeriodOpen.useQuery(
    { invoiceDate },
    { enabled: !!invoiceDate }
  );
  // Customer open invoices for Quick Drawer
  const { data: openInvoices } = trpc.sales.getCustomerOpenInvoices.useQuery(
    { customerId: customerId!, limit: 8 },
    { enabled: !!customerId && showQuickDrawer && drawerTab === "invoices" }
  );
  // Active line product units for F7
  const activeLine = lines[activeLineIdx];
  const { data: productUnits } = trpc.sales.getProductUnitsForSale.useQuery(
    { productId: activeLine?.productId ?? 0, customerType: (customerDetails as any)?.customerType ?? 'retail' },
    { enabled: showUnitDialog && (activeLine?.productId ?? 0) > 0 }
  );
  // Item movement summary for Quick Drawer
  const { data: itemMovements } = trpc.sales.getItemMovementSummary.useQuery(
    { productId: activeLine?.productId ?? 0, warehouseId, limit: 5 },
    { enabled: !!activeLine?.productId && activeLine.productId > 0 && showQuickDrawer && drawerTab === "movements" }
  );
  // Invoice margin for Quick Drawer
  const validLinesForMargin = useMemo(() =>
    lines.filter(l => l.productId > 0 && l.quantity > 0),
    [lines]
  );
  const { data: invoiceMargin } = trpc.sales.getInvoiceMargin.useQuery(
    {
      lines: validLinesForMargin.map(l => ({
        productId: l.productId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        costPrice: l.costPrice,
        discountPercent: l.discountPercent,
        discountAmount: l.discountAmount,
        lineTotal: l.lineTotal,
        itemType: l.itemType,
        isBundleLine: l.isBundleLine ?? false,
        bundleCostSnapshot: l.bundleCostSnapshot ?? 0,
      })),
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      totalAmount: 0,
    },
    { enabled: validLinesForMargin.length > 0 }
  );

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createMutation = trpc.sales.create.useMutation({
    onSuccess: (data) => {
      setInvoiceId(data.id);
      setInvoiceNumber(data.invoiceNumber);
      setStatus("posted");
      toast.success(`تم ترحيل الفاتورة ${data.invoiceNumber} بنجاح`);
      utils.sales.list.invalidate();
    },
    onError: (err) => {
      const msg = err.message;
      if (msg.includes("PIN") || msg.includes("pin")) {
        setShowPinDialog(true);
      } else if (msg.includes("credit") || msg.includes("ائتمان")) {
        setShowCreditWarning(true);
      } else {
        toast.error(msg.replace(/^[A-Z_]+: /, ""));
      }
    },
  });

  const editPostedMutation = trpc.sales.editPostedInvoice.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      setStatus("draft");
      setInvoiceId(null);
      setInvoiceNumber("");
      setShowEditDialog(false);
      setEditReason("");
    },
    onError: (err) => toast.error(err.message),
  });

  // ── Computed Totals ───────────────────────────────────────────────────────
  const totals = useMemo(() => {
    const subtotal = lines.reduce((s, l) => {
      const gross = l.quantity * l.unitPrice;
      const disc = l.discountAmount > 0 ? l.discountAmount : (gross * l.discountPercent) / 100;
      return s + gross - disc;
    }, 0);
    const invoiceDiscAmt = (subtotal * invoiceDiscount) / 100;
    const afterDisc = subtotal - invoiceDiscAmt;
    const vat = lines.reduce((s, l) => {
      const gross = l.quantity * l.unitPrice;
      const disc = l.discountAmount > 0 ? l.discountAmount : (gross * l.discountPercent) / 100;
      return s + ((gross - disc) * l.taxRate) / 100;
    }, 0);
    return { subtotal, invoiceDiscAmt, afterDisc, vat, grand: afterDisc + vat };
  }, [lines, invoiceDiscount]);

  // ── Credit check ──────────────────────────────────────────────────────────
  const creditExceeded = useMemo(() => {
    if (!customerDetails || paymentMethod !== "credit") return false;
    const remaining = Number(customerDetails.remainingCredit || 0);
    return remaining > 0 && totals.grand > remaining;
  }, [customerDetails, paymentMethod, totals.grand]);

  // ── Set next invoice number ───────────────────────────────────────────────
  useEffect(() => {
    if (nextNumber && !invoiceId) {
      const num = typeof nextNumber === "string" ? nextNumber : (nextNumber as any).nextNumber;
      if (num) setInvoiceNumber(num);
    }
  }, [nextNumber, invoiceId]);

  // ── Auto dueDate from creditDays ──────────────────────────────────────────
  useEffect(() => {
    if (customerDetails && paymentMethod === "credit" && customerDetails.creditDays > 0) {
      const d = new Date(invoiceDate);
      d.setDate(d.getDate() + customerDetails.creditDays);
      setDueDate(d.toISOString().split("T")[0]);
    }
  }, [customerDetails, paymentMethod, invoiceDate]);

  // ── Line Operations ───────────────────────────────────────────────────────
  const updateLine = useCallback((idx: number, patch: Partial<InvoiceLine>) => {
    setLines(prev => {
      const next = [...prev];
      next[idx] = calcLine({ ...next[idx], ...patch });
      return next;
    });
  }, []);

  const addLine = useCallback(() => {
    setLines(prev => {
      const updated = [...prev, newLine()];
      barcodeRefs.current.push({ current: null });
      searchRefs.current.push({ current: null });
      qtyRefs.current.push({ current: null });
      return updated;
    });
    const nextIdx = lines.length;
    setActiveLineIdx(nextIdx);
    setTimeout(() => barcodeRefs.current[nextIdx]?.current?.focus(), 80);
  }, [lines.length]);

  const deleteLine = useCallback((idx: number) => {
    if (lines.length === 1) { setLines([newLine()]); return; }
    setLines(prev => prev.filter((_, i) => i !== idx));
    searchRefs.current.splice(idx, 1);
    qtyRefs.current.splice(idx, 1);
    setActiveLineIdx(Math.max(0, idx - 1));
  }, [lines.length]);

  const handleItemSelect = useCallback(async (idx: number, result: SmartSearchResult) => {
    const meta = result.meta || {};
    const patch: Partial<InvoiceLine> = {
      productId: result.id,
      productCode: meta.code || meta.barcode || "",
      productNameAr: result.label,
      itemType: (meta.item_type as "stock" | "service" | "bundle") || "stock",
      unitName: meta.unitName || "وحدة",
      unitConversionRatio: 1,
      unitPrice: Number(meta.sellingPrice || meta.price || 0),
      // Use movingAvgCost (inventory.avgCost) as cost source — falls back to costPrice if no inventory
      costPrice: Number(meta.movingAvgCost || meta.costPrice || 0),
      // Map vatType to taxRate: STANDARD_15=15%, ZERO_RATED/EXEMPT/OUT_OF_SCOPE=0%
      taxRate: (meta.vatType === 'STANDARD_15' || !meta.vatType) ? 15 : 0,
      quantity: 1,
    };
    updateLine(idx, patch);
    if (meta.item_type !== "service" && result.id) {
      try {
        const stockData = await utils.sales.getProductStock.fetch({ productId: result.id, warehouseId });
        updateLine(idx, { stockQty: stockData.qty, avgCost: stockData.avgCost });
      } catch {}
    }
    // Fetch last selling price for this customer
    if (customerId && result.id) {
      try {
        const priceData = await utils.sales.getLastSellingPrice.fetch({
          customerId,
          productId: result.id,
        });
        if (priceData?.unitPrice) {
          updateLine(idx, { lastPrice: Number(priceData.unitPrice) });
        }
      } catch {}
    }
    setTimeout(() => qtyRefs.current[idx]?.current?.focus(), 80);
  }, [updateLine, utils, warehouseId, customerId]);

  // ── Item Picker callback (from ItemPickerDialog) ─────────────────────────────────────────────────────────────────────────────────────────
  const handlePickedItem = useCallback(async (item: PickedItem) => {
    const idx = pickerTargetIdx;
    const patch: Partial<InvoiceLine> = {
      productId: item.id,
      productCode: item.code,
      productNameAr: item.nameAr,
      itemType: (item.itemType as "stock" | "service" | "bundle") || "stock",
      unitName: item.unitName || "وحدة",
      unitConversionRatio: 1,
      unitPrice: Number(item.sellingPrice || 0),
      costPrice: Number(item.costPrice || 0),
      taxRate: item.vatType === "STANDARD_15" ? 15 : 0,
      quantity: 1,
    };
    updateLine(idx, patch);
    if (item.itemType !== "service" && item.id) {
      try {
        const stockData = await utils.sales.getProductStock.fetch({ productId: item.id, warehouseId });
        updateLine(idx, { stockQty: stockData.qty, avgCost: stockData.avgCost });
      } catch {}
    }
    if (customerId && item.id) {
      try {
        const priceData = await utils.sales.getLastSellingPrice.fetch({ customerId, productId: item.id });
        if (priceData?.unitPrice) updateLine(idx, { lastPrice: Number(priceData.unitPrice) });
      } catch {}
    }
    setShowItemPicker(false);
    setTimeout(() => qtyRefs.current[idx]?.current?.focus(), 80);
  }, [pickerTargetIdx, updateLine, utils, warehouseId, customerId]);

  // ── Barcode Auto-Lookup (UI only, uses existing searchByBarcode) ─────────────────────────────
  const handleBarcodeAutoLookup = useCallback(async (idx: number, barcode: string) => {
    const trimmed = barcode.trim();
    if (!trimmed) return;
    setBarcodeLoadingIdx(idx);
    try {
      const result = await utils.products.searchByBarcode.fetch(trimmed);
      if (!result) {
        // Zero matches — toast + keep focus
        toast.error("الباركود غير موجود");
        const el = barcodeRefs.current[idx]?.current;
        if (el) { el.select(); el.focus(); }
        return;
      }
      // Exact match — apply to row (same logic as handlePickedItem)
      const patch: Partial<InvoiceLine> = {
        productId: result.id,
        productCode: result.code || "",
        productNameAr: result.nameAr || "",
        itemType: (result.item_type as "stock" | "service" | "bundle") || "stock",
        unitName: result.matchedUnitName || result.base_unit_name || "وحدة",
        unitConversionRatio: result.matchedRatio || 1,
        unitPrice: Number(result.retailPrice || 0),
        costPrice: Number(result.costPrice || 0),
        taxRate: (result.vatType === "STANDARD_15" || !result.vatType) ? 15 : 0,
        quantity: 1,
      };
      updateLine(idx, patch);
      // Clear barcode input for next scan
      if (barcodeRefs.current[idx]?.current) barcodeRefs.current[idx].current!.value = "";
      // Fetch live stock
      if (result.item_type !== "service" && result.id) {
        try {
          const stockData = await utils.sales.getProductStock.fetch({ productId: result.id, warehouseId });
          updateLine(idx, { stockQty: stockData.qty, avgCost: stockData.avgCost });
        } catch {}
      }
      // Fetch last selling price
      if (customerId && result.id) {
        try {
          const priceData = await utils.sales.getLastSellingPrice.fetch({ customerId, productId: result.id });
          if (priceData?.unitPrice) updateLine(idx, { lastPrice: Number(priceData.unitPrice) });
        } catch {}
      }
      toast.success(`تم إضافة: ${result.nameAr}`, { duration: 1500 });
      // Auto-focus qty
      setTimeout(() => qtyRefs.current[idx]?.current?.focus(), 80);
    } catch {
      toast.error("خطأ في البحث بالباركود");
    } finally {
      setBarcodeLoadingIdx(null);
    }
  }, [updateLine, utils, warehouseId, customerId, barcodeRefs, qtyRefs]);

  // ── Post ─────────────────────────────────────────────────────────────────────────────────────
  const handlePost = useCallback((supervisorPin?: string, creditOverride?: boolean) => {
    if (periodCheck?.open === false) {
      toast.error(periodCheck.reason || "الفترة المحاسبية مغلقة");
      return;
    }
    const validLines = lines.filter(l => l.productId > 0 && l.quantity > 0);
    if (validLines.length === 0) { toast.error("لا توجد أصناف في الفاتورة"); return; }

    createMutation.mutate({
      type: "sale",
      invoiceCategory: invoiceType,
      customerId: customerId || undefined,
      warehouseId,
      salesRepId: salesRepId || undefined,
      invoiceDate: new Date(invoiceDate),
      dueDate: dueDate ? new Date(dueDate) : undefined,
      paymentMethod: paymentMethod === "cash" ? "cash" : "credit",
      subtotal: totals.subtotal,
      discountAmount: totals.invoiceDiscAmt,
      discountPercent: invoiceDiscount,
      taxAmount: totals.vat,
      totalAmount: totals.grand,
      paidAmount: paymentMethod === "cash" ? totals.grand : 0,
      supervisorPin,
      lines: validLines.map(l => ({
        productId: l.productId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        costPrice: l.costPrice,
        discountPercent: l.discountPercent,
        discountAmount: l.discountAmount,
        taxRate: l.taxRate,
        taxAmount: l.taxAmount,
        lineTotal: l.lineTotal,
        unitId: l.unitId,
        unitName: l.unitName,
        unitConversionRatio: l.unitConversionRatio,
        isBundleLine: l.isBundleLine,
        bundleCostSnapshot: l.bundleCostSnapshot,
      })),
    });
  }, [lines, customerId, warehouseId, invoiceDate, dueDate, paymentMethod, invoiceType,
      invoiceDiscount, totals, createMutation, periodCheck]);

  // ── Blueprint v1: confirmDiscardChanges helper ──────────────────────────────
  const confirmDiscardChanges = useCallback((onConfirm: () => void) => {
    if (!isDirty) { onConfirm(); return; }
    dirtyConfirmCallbackRef.current = onConfirm;
    setShowDirtyDialog(true);
  }, [isDirty]);

  const handleNewInvoice = useCallback(() => {
    setInvoiceId(null); setInvoiceNumber(""); setStatus("draft");
    setCustomerId(null); setCustomerName("");
    setPaymentMethod("cash"); setInvoiceDate(new Date().toISOString().split("T")[0]);
    setDueDate(""); setInvoiceDiscount(0);    setLines([newLine()]); setActiveLineIdx(0);
    setSalesRepId(null);
    searchRefs.current = [{ current: null }];
    qtyRefs.current = [{ current: null }];
    setShowCreditWarning(false);
    setIsDirty(false);
    setPaidAmount(0);
    setPaymentChannel("cash");
  }, []);

  // ── Blueprint v1: mark dirty when user edits header fields ────────────────────
  const markDirty = useCallback(() => {
    if (status === "draft") setIsDirty(true);
  }, [status]);

  // ── F-Key Handler (centralized via useKeyboardShortcuts) ─────────────────────
  useKeyboardShortcuts({
    // DOCUMENT scope handles F1-F11 + Esc + Shift+Delete
    onNew: () => {
      if (isDirty) {
        confirmDiscardChanges(() => handleNewInvoice());
      } else {
        handleNewInvoice();
      }
    },
    onSave: () => toast.info("المسودة محفوظة محلياً"),
    onEdit: () => {
      if (status === "posted" || status === "paid" || status === "partial") setShowEditDialog(true);
      else toast.info("الفاتورة في وضع المسودة");
    },
    onPrint: () => window.print(),
    onInvoiceDiscount: () => setShowDiscountDialog(true),
    onSearch: () => {
      // F6: focus fast entry first; fallback to barcode input; fallback to picker
      if (fastEntryRef.current && !isPosted) {
        fastEntryRef.current.focus();
        fastEntryRef.current.select();
      } else {
        const barcodeEl = barcodeRefs.current[activeLineIdx]?.current;
        if (barcodeEl && document.activeElement !== barcodeEl) {
          barcodeEl.focus();
        } else {
          setPickerTargetIdx(activeLineIdx);
          setPickerInitialSearch("");
          setShowItemPicker(true);
        }
      }
    },
    onChangeUnit: () => {
      if (lines[activeLineIdx]?.productId > 0) setShowUnitDialog(true);
      else toast.info("اختر صنفاً أولاً");
    },
    onItemCard: () => {
      const pid = lines[activeLineIdx]?.productId;
      if (pid > 0) {
        if (isDirty) {
          confirmDiscardChanges(() => navigate(`/items/${pid}/edit`));
        } else {
          navigate(`/items/${pid}/edit`);
        }
      } else {
        toast.info("لا يوجد صنف مرتبط بهذا السطر");
      }
    },
    onLineDiscount: () => {
      if (lines[activeLineIdx]?.productId > 0) {
        setLineDiscountTarget(activeLineIdx);
        setLineDiscountValue(lines[activeLineIdx].discountPercent);
        setShowLineDiscountDialog(true);
      }
    },
    onPost: () => {
      if (status === "draft") {
        if (creditExceeded) { setShowCreditWarning(true); return; }
        handlePost();
      }
    },
    onCancel: () => {
      // Close any open dialog first
      if (showDiscountDialog) { setShowDiscountDialog(false); return; }
      if (showPinDialog) { setShowPinDialog(false); return; }
      if (showEditDialog) { setShowEditDialog(false); return; }
      if (showLineDiscountDialog) { setShowLineDiscountDialog(false); return; }
      if (showUnitDialog) { setShowUnitDialog(false); return; }
      if (showCreditWarning) { setShowCreditWarning(false); return; }
      // Navigate back to sales list with dirty protection
      if (isDirty && status === "draft") {
        confirmDiscardChanges(() => navigate("/sales"));
      } else {
        navigate("/sales");
      }
    },
    onDeleteLine: () => deleteLine(activeLineIdx),
    // F11 = Toggle Quick Drawer (not in registry, handled separately)
  });

  // F11 = Toggle Quick Drawer (not in DOCUMENT scope registry)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "F11") { e.preventDefault(); setShowQuickDrawer(p => !p); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // ── Fast Entry Handler ───────────────────────────────────────────────────
  const handleFastEntry = useCallback(async (raw: string, qty: number) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    // Parse syntax: term*qty (e.g. barcode*3, item*2)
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
      // 1) Try exact barcode lookup first (fastest path)
      const barcodeResult = await utils.products.searchByBarcode.fetch(term).catch(() => null);
      if (barcodeResult) {
        const newIdx = lines.length;
        setLines(prev => {
          const newLine_ = { ...newLine(), quantity: resolvedQty };
          const updated = [...prev, newLine_];
          barcodeRefs.current.push({ current: null });
          searchRefs.current.push({ current: null });
          qtyRefs.current.push({ current: null });
          priceRefs.current.push({ current: null });
          discountRefs.current.push({ current: null });
          return updated;
        });
        const patch: Partial<InvoiceLine> = {
          productId: barcodeResult.id,
          productCode: barcodeResult.code || "",
          productNameAr: barcodeResult.nameAr || "",
          itemType: (barcodeResult.item_type as "stock" | "service" | "bundle") || "stock",
          unitName: barcodeResult.matchedUnitName || barcodeResult.base_unit_name || "وحدة",
          unitConversionRatio: barcodeResult.matchedRatio || 1,
          unitPrice: Number(barcodeResult.retailPrice || 0),
          costPrice: Number(barcodeResult.costPrice || 0),
          taxRate: (barcodeResult.vatType === "STANDARD_15" || !barcodeResult.vatType) ? 15 : 0,
          quantity: resolvedQty,
        };
        updateLine(newIdx, patch);
        if (barcodeResult.item_type !== "service" && barcodeResult.id) {
          utils.sales.getProductStock.fetch({ productId: barcodeResult.id, warehouseId })
            .then(s => updateLine(newIdx, { stockQty: s.qty, avgCost: s.avgCost })).catch(() => {});
        }
        setActiveLineIdx(newIdx);
        setFastEntry("");
        setFastQty(1);
        toast.success(`تم إضافة: ${barcodeResult.nameAr}`, { duration: 1200 });
        fastEntryRef.current?.focus();
        return;
      }
      // 2) Fallback: open item picker with the search term
      setPickerInitialSearch(term);
      setPickerTargetIdx(lines.length);
      setShowItemPicker(true);
      setFastEntry("");
    } catch {
      toast.error("خطأ في البحث السريع");
    } finally {
      setFastLoading(false);
    }
  }, [lines, updateLine, utils, warehouseId, barcodeRefs, searchRefs, qtyRefs, priceRefs, discountRefs]);

  // ── F7 VAT helper apply ────────────────────────────────────────────────────
  const applyF7 = useCallback((lineIdx: number, grossStr: string, taxRate: number) => {
    const gross = parseFloat(grossStr);
    if (!isFinite(gross) || gross <= 0) return;
    const net = parseFloat((gross / (1 + taxRate / 100)).toFixed(2));
    updateLine(lineIdx, { unitPrice: net });
    setShowF7Helper(false);
    setF7GrossInput("");
    setF7TargetLineIdx(null);
    toast.success(`سعر الصافي: ${net.toFixed(2)}`, { duration: 1500 });
  }, [updateLine]);

  // ── Render ────────────────────────────────────────────────────────────────
  const isPosted = status !== "draft";
  const periodOpen = periodCheck?.open !== false;
  const marginPct = invoiceMargin?.marginPct ?? 0;
  const marginColor = marginPct >= 20 ? "text-green-600" : marginPct >= 10 ? "text-yellow-600" : "text-red-500";

  return (
    <ERPLayout>
      {/* ══════════════════════════════════════════════════════════════════
          DENSE PROFESSIONAL ERP LAYOUT
          Structure: [Toolbar 36px] + [Header ~44px] + [Grid flex-1] + [Footer 52px]
          Total header area ≤ 80px, Grid occupies 65-70% of viewport
      ══════════════════════════════════════════════════════════════════ */}
      <div className={cn("flex flex-col h-full bg-background", hcMode && "acct-mode")} dir="rtl" style={{ overflow: "hidden" }}>

        {/* ══ NAVY ACTION BAR (44px) — matches Products/ItemEdit enterprise style ══ */}
        <div style={{
          background: hcMode ? "#0a1628" : "linear-gradient(135deg,#1e3a5f 0%,#0d2240 100%)",
          borderBottom: `2px solid ${hcMode ? "#1e3a5f" : "#0d2240"}`,
          height: 44, display: "flex", alignItems: "center", gap: 10,
          padding: "0 14px", position: "sticky", top: 0, zIndex: 100, flexShrink: 0,
        }}>
          {/* Back */}
          <button onClick={() => { if (isDirty && status === "draft") { confirmDiscardChanges(() => navigate("/sales")); } else { navigate("/sales"); } }}
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 4 }}>
            <ChevronRight size={13} />رجوع
          </button>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

          {/* Invoice title + number */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>فاتورة مبيعات</span>
            {invoiceNumber && (
              <span style={{ fontSize: 11, fontFamily: "monospace", color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 7px" }}>
                {invoiceNumber}
              </span>
            )}
          </div>

          {/* Status badge */}
          {isPosted ? (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#4ade80", background: "rgba(74,222,128,0.12)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 10, padding: "2px 9px", fontWeight: 600 }}>
              <CheckCircle size={11} /> مرحَّلة
            </span>
          ) : isDirty ? (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#f59e0b", background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 10, padding: "2px 9px" }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f59e0b", display: "inline-block" }} />مسودة معدّلة
            </span>
          ) : (
            <span style={{ fontSize: 11, color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 10, padding: "2px 9px" }}>مسودة</span>
          )}

          {/* Warnings inline */}
          {creditExceeded && (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#fca5a5", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "2px 8px", fontWeight: 600 }}>
              <AlertCircle size={11} /> تجاوز الائتمان
            </span>
          )}
          {!periodOpen && (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#fca5a5", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "2px 8px", fontWeight: 600 }}>
              <AlertTriangle size={11} /> {periodCheck?.reason}
            </span>
          )}

          <div style={{ flex: 1 }} />

          {/* Margin indicator */}
          {invoiceMargin && invoiceMargin.lineCount > 0 && (
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: marginPct >= 20 ? "#4ade80" : marginPct >= 10 ? "#fbbf24" : "#f87171", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, padding: "2px 9px" }}>
              <TrendingUp size={11} />{fmt(marginPct)}%
            </span>
          )}

          {/* F-key hints */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#6b9bc8", fontSize: 11 }}>
            {([ ["F1","جديد"], ["F6","بحث"], isPosted ? ["F3","تعديل"] : ["F10","ترحيل"], ["F4","طباعة"], ["Esc","رجوع"] ] as [string,string][]).map(([k,l]) => (
              <span key={k} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <kbd style={{ background: "#162d4a", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 5px", fontFamily: "monospace", fontSize: 10 }}>{k}</kbd>
                <span>{l}</span>
              </span>
            ))}
          </div>

          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

          {/* Action buttons */}
          <button onClick={() => confirmDiscardChanges(handleNewInvoice)} title="F1"
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <Plus size={12} />جديد
          </button>
          <button onClick={() => window.print()} title="F4"
            style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <Printer size={12} />طباعة
          </button>
          <button onClick={() => setShowQuickDrawer(p => !p)} title="F11"
            style={{ display: "flex", alignItems: "center", gap: 5, color: showQuickDrawer ? "#93c5fd" : "#a8c4e0", fontSize: 12, background: showQuickDrawer ? "rgba(147,197,253,0.1)" : "none", border: `1px solid ${showQuickDrawer ? "#3b82f6" : "#2d5a8e"}`, cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
            <BarChart3 size={12} />لوحة F11
          </button>
          {isPosted ? (
            <button onClick={() => setShowEditDialog(true)} title="F3"
              style={{ display: "flex", alignItems: "center", gap: 6, color: "#fff", fontSize: 12, background: "#1565a0", border: "none", cursor: "pointer", padding: "6px 14px", borderRadius: 4, fontWeight: 600 }}>
              <Edit3 size={13} />تعديل F3
            </button>
          ) : (
            <button onClick={() => { if (creditExceeded) { setShowCreditWarning(true); return; } handlePost(); }}
              disabled={createMutation.isPending} title="F10"
              style={{ display: "flex", alignItems: "center", gap: 6, color: "#fff", fontSize: 12, background: hcMode ? "#eab308" : "#16a34a", border: "none", cursor: "pointer", padding: "6px 16px", borderRadius: 4, fontWeight: 700, opacity: createMutation.isPending ? 0.7 : 1 }}>
              <Send size={13} />{createMutation.isPending ? "جاري..." : "ترحيل F10"}
            </button>
          )}

          {/* HC Mode toggle */}
          <button onClick={toggleHcMode} title="وضع المحاسب"
            style={{ height: 28, padding: "0 9px", borderRadius: 4, fontSize: 11, fontWeight: 600, border: `1px solid ${hcMode ? "#eab308" : "#2d5a8e"}`, background: hcMode ? "rgba(234,179,8,0.15)" : "none", color: hcMode ? "#eab308" : "#6b9bc8", cursor: "pointer" }}>
            {hcMode ? "◉ محاسب" : "○ محاسب"}
          </button>
        </div>

        {/* ── HEADER PANEL — compact 3-block row ───────────────────────── */}
        <div className="erp-header flex-shrink-0 border-b" dir="rtl" style={{ background: hcMode ? "#0f172a" : "#f8fafc" }}>
          <div className="erp-header-row1 flex items-stretch" style={{ minHeight: 40, borderBottom: "none" }}>

            {/* ── Block 1: Identity (Invoice# + Date + Type) ─────────── */}
            <div className="erp-block erp-block-identity flex items-center gap-3 px-3 border-l" style={{ minWidth: 260 }}>
              {/* Invoice Number */}
              <div className="erp-field">
                <span className="erp-label">رقم الفاتورة</span>
                <span className="erp-value font-mono font-bold text-primary">{invoiceNumber || "جديد"}</span>
              </div>
              <div className="erp-sep" />
              {/* Date */}
              <div className="erp-field">
                <span className="erp-label">التاريخ</span>
                {isPosted ? (
                  <span className="erp-value">{invoiceDate}</span>
                ) : (
                  <Input type="date" value={invoiceDate}
                    onChange={e => { setInvoiceDate(e.target.value); markDirty(); }}
                    className="erp-input w-32" />
                )}
              </div>
              <div className="erp-sep" />
              {/* Invoice Type */}
              <div className="erp-field">
                <span className="erp-label">النوع</span>
                {isPosted ? (
                  <span className="erp-value">{invoiceType}</span>
                ) : (
                  <Select value={invoiceType} onValueChange={(v) => setInvoiceType(v as "B2B" | "B2C")}>
                    <SelectTrigger className="erp-input w-16"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="B2C">B2C</SelectItem>
                      <SelectItem value="B2B">B2B</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            {/* ── Block 2: Customer (Name + Credit Info) ──────────── */}
            <div className="erp-block erp-block-customer flex items-center gap-2 px-3 border-l flex-1">
              <div className="erp-field flex-1">
                <span className="erp-label">العميل</span>
                {isPosted ? (
                  <span className="erp-value font-semibold">{customerName || "عميل نقدي"}</span>
                ) : (
                  <SmartSearch
                    mode="customers"
                    placeholder="اسم العميل أو رقمه..."
                    className="erp-input flex-1"
                    onSelect={(r: SmartSearchResult) => {
                      setCustomerId(r.id);
                      setCustomerName(r.label);
                      refetchCustomer();
                      markDirty();
                    }}
                  />
                )}
              </div>
              {/* Credit badges */}
              {customerDetails && paymentMethod === "credit" && (
                <div className="flex items-center gap-1 flex-shrink-0">
                  {Number(customerDetails.balance) > 0 && (
                    <span className="erp-badge erp-badge-danger">رصيد:{fmt(Number(customerDetails.balance))}</span>
                  )}
                  {Number(customerDetails.creditLimit) > 0 && (
                    <span className={cn("erp-badge",
                      Number(customerDetails.remainingCredit) < 0 ? "erp-badge-danger" : "erp-badge-ok"
                    )}>متاح:{fmt(Number(customerDetails.remainingCredit))}</span>
                  )}
                  {customerDetails.blockCustomer && (
                    <span className="erp-badge erp-badge-danger">محظور</span>
                  )}
                </div>
              )}
              {customerId && (
                <Button size="icon" variant="ghost" className="h-6 w-6 flex-shrink-0"
                  onClick={() => { setShowQuickDrawer(p => !p); setDrawerTab("customer"); }}
                  title="F11 لوحة العميل">
                  {showQuickDrawer ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </Button>
              )}
            </div>

            {/* ── Block 3: Commercial (Warehouse + Payment + Due + SalesRep) ── */}
            <div className="erp-block erp-block-commercial flex items-center gap-3 px-3" style={{ minWidth: 340 }}>
              {/* Warehouse */}
              <div className="erp-field">
                <span className="erp-label">المستودع</span>
                {isPosted ? (
                  <span className="erp-value">{warehouses?.find(w => w.id === warehouseId)?.nameAr}</span>
                ) : (
                  <Select value={String(warehouseId)} onValueChange={(v) => setWarehouseId(Number(v))}>
                    <SelectTrigger className="erp-input w-24"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {warehouses?.map(w => (
                        <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="erp-sep" />
              {/* Payment method */}
              <div className="erp-field">
                <span className="erp-label">طريقة الدفع</span>
                {isPosted ? (
                  <span className="erp-value">{paymentMethod === "cash" ? "نقدي" : "آجل"}</span>
                ) : (
                  <Select value={paymentMethod} onValueChange={(v) => { setPaymentMethod(v as "cash" | "credit"); markDirty(); }}>
                    <SelectTrigger className="erp-input w-16"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">نقدي</SelectItem>
                      <SelectItem value="credit">آجل</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>
              {/* Due Date (credit only) */}
              {paymentMethod === "credit" && (
                <>
                  <div className="erp-sep" />
                  <div className="erp-field">
                    <span className="erp-label">تاريخ الاستحقاق</span>
                    {isPosted ? (
                      <span className="erp-value">{dueDate || "—"}</span>
                    ) : (
                      <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}
                        className="erp-input w-32" />
                    )}
                  </div>
                </>
              )}
              {/* Sales Rep */}
              {salesReps && salesReps.length > 0 && (
                <>
                  <div className="erp-sep" />
                  <div className="erp-field">
                    <span className="erp-label">المندوب</span>
                    {isPosted ? (
                      <span className="erp-value">{salesReps.find(r => r.id === salesRepId)?.nameAr || "—"}</span>
                    ) : (
                      <Select value={salesRepId ? String(salesRepId) : "none"} onValueChange={(v) => setSalesRepId(v === "none" ? null : Number(v))}>
                        <SelectTrigger className="erp-input w-24"><SelectValue placeholder="مندوب" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">بدون مندوب</SelectItem>
                          {salesReps.map(r => (
                            <SelectItem key={r.id} value={String(r.id)}>{r.nameAr}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── §3 FAST ENTRY LINE ───────────────────────────────────────── */}
        {!isPosted && (
          <div style={{
            display: "flex", alignItems: "center", gap: 8, padding: "5px 12px",
            background: hcMode ? "#0f172a" : "#eef2f7",
            borderBottom: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}`,
            flexShrink: 0
          }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: hcMode ? "#6b9bc8" : "#1e3a5f", whiteSpace: "nowrap", minWidth: 68 }}>
              إدخال سريع
            </span>
            <div style={{ position: "relative", flex: 1, maxWidth: 420 }}>
              <input
                ref={fastEntryRef}
                type="text"
                value={fastEntry}
                onChange={e => setFastEntry(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleFastEntry(fastEntry, fastQty);
                  }
                }}
                placeholder="باركود أو كود أو اسم الصنف... (أو: كود*كمية)"
                disabled={fastLoading}
                style={{
                  width: "100%", height: 30, fontSize: 13, padding: "0 10px",
                  border: `1px solid ${hcMode ? "#2d5a8e" : "#b8cee4"}`,
                  borderRadius: 4, background: hcMode ? "#0a1628" : "#fff",
                  color: hcMode ? "#e2e8f0" : "#111", outline: "none",
                  boxSizing: "border-box"
                }}
              />
              {fastLoading && (
                <span style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", fontSize: 11, color: "#6b9bc8" }}>
                  ⟳
                </span>
              )}
            </div>
            <span style={{ fontSize: 11, color: hcMode ? "#6b9bc8" : "#64748b", whiteSpace: "nowrap" }}>كمية:</span>
            <input
              ref={fastQtyRef}
              type="number" min={1} step={1}
              value={fastQty}
              onChange={e => setFastQty(Math.max(1, Number(e.target.value) || 1))}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleFastEntry(fastEntry, fastQty); } }}
              style={{
                width: 60, height: 30, fontSize: 13, textAlign: "center",
                border: `1px solid ${hcMode ? "#2d5a8e" : "#b8cee4"}`,
                borderRadius: 4, background: hcMode ? "#0a1628" : "#fff",
                color: hcMode ? "#e2e8f0" : "#111", padding: "0 4px"
              }}
            />
            <button
              onClick={() => handleFastEntry(fastEntry, fastQty)}
              disabled={fastLoading || !fastEntry.trim()}
              style={{
                height: 30, padding: "0 14px", fontSize: 12, fontWeight: 600,
                background: fastEntry.trim() ? (hcMode ? "#1e3a5f" : "#2563eb") : (hcMode ? "#0a1628" : "#e2e8f0"),
                color: fastEntry.trim() ? "#fff" : (hcMode ? "#334155" : "#94a3b8"),
                border: "none", borderRadius: 4, cursor: fastEntry.trim() ? "pointer" : "default",
                whiteSpace: "nowrap"
              }}>
              إضافة ↵
            </button>
            <span style={{ fontSize: 10, color: hcMode ? "#334155" : "#94a3b8", whiteSpace: "nowrap" }}>
              F6 = تركيز هنا · كود*3 = كمية 3
            </span>
          </div>
        )}

        {/* ── MAIN CONTENT: Grid + Quick Drawer ─────────────────────────── */}
        <div className="flex flex-1 overflow-hidden">

          {/* ── INVOICE GRID (main area, fills remaining height) ─────────── */}
          <div className="flex-1 overflow-auto flex flex-col">
            <table className="w-full border-collapse" style={{ fontSize: hcMode ? "15px" : "14px", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: "36px" }} />         {/* # */}
                <col />                                   {/* الصنف (ثنائي الوضع: باركود أو اسم) */}
                <col style={{ width: "140px" }} />        {/* الوحدة F7 */}
                <col style={{ width: "120px" }} />        {/* الكمية */}
                <col style={{ width: "140px" }} />        {/* السعر */}
                <col style={{ width: "110px" }} />        {/* خصم% */}
                <col style={{ width: "80px" }} />         {/* ض% */}
                <col style={{ width: "150px" }} />        {/* صافي قبل ض */}
                <col style={{ width: "150px" }} />        {/* الإجمالي */}
                {!isPosted && <col style={{ width: "36px" }} />} {/* حذف */}
              </colgroup>
              <thead className="sticky top-0 z-10" style={{ background: "hsl(var(--muted))" }}>
                <tr className={hcMode ? "border-b" : "text-muted-foreground border-b"}
                  style={hcMode ? { borderColor: "#D0D0D0" } : {}}>
                  <th className="px-1.5 text-center border-b" style={{ height: hcMode ? "32px" : "30px", fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>#</th>
                  <th className="px-2 text-right border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>الصنف / باركود (F6)</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>الوحدة F7</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>الكمية</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>السعر</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>خصم%</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>ض%</th>
                  <th className={cn("px-2 text-center border-b", !hcMode && "text-blue-600/70")} style={{ fontSize: hcMode ? "13px" : "11px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#1d4ed8" : undefined }}>صافي قبل ض</th>
                  <th className="px-2 text-center border-b" style={{ fontSize: hcMode ? "14px" : "12px", fontWeight: hcMode ? 700 : undefined, color: hcMode ? "#000000" : undefined }}>الإجمالي</th>
                  {!isPosted && <th className="border-b" />}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <LineRow
                    key={line._id}
                    line={line}
                    idx={idx}
                    isPosted={isPosted}
                    isActive={activeLineIdx === idx}
                    hcMode={hcMode}
                    barcodeRef={barcodeRefs.current[idx] ?? { current: null }}
                    searchRef={searchRefs.current[idx] ?? { current: null }}
                    qtyRef={qtyRefs.current[idx] ?? { current: null }}
                    priceRef={priceRefs.current[idx] ?? { current: null }}
                    discountRef={discountRefs.current[idx] ?? { current: null }}
                    onFocus={() => setActiveLineIdx(idx)}
                    onItemSelect={(r) => handleItemSelect(idx, r)}
                    onUpdate={(patch) => updateLine(idx, patch)}
                    onDelete={() => deleteLine(idx)}
                    onEnterQty={() => {
                      if (idx === lines.length - 1) addLine();
                      else { setActiveLineIdx(idx + 1); barcodeRefs.current[idx + 1]?.current?.focus(); }
                    }}
                    onOpenPicker={(initialSearch) => {
                      setPickerTargetIdx(idx);
                      setPickerInitialSearch(initialSearch);
                      setShowItemPicker(true);
                    }}
                    onUnitClick={() => {
                      setActiveLineIdx(idx);
                      if (line.productId > 0) setShowUnitDialog(true);
                    }}
                    onTabToNextRow={() => {
                      // Tab from discount → next row barcode (or add new row)
                      if (idx === lines.length - 1) {
                        addLine();
                        setTimeout(() => barcodeRefs.current[idx + 1]?.current?.focus(), 30);
                      } else {
                        setActiveLineIdx(idx + 1);
                        barcodeRefs.current[idx + 1]?.current?.focus();
                      }
                    }}
                    onShiftTabToPrevRow={() => {
                      // Shift+Tab from barcode → prev row discount
                      if (idx > 0) {
                        setActiveLineIdx(idx - 1);
                        discountRefs.current[idx - 1]?.current?.focus();
                      }
                    }}
                    onBarcodeEnter={(barcode) => handleBarcodeAutoLookup(idx, barcode)}
                    barcodeLoading={barcodeLoadingIdx === idx}
                  />
                ))}
                {!isPosted && (
                  <tr>
                    <td colSpan={10} className="px-2 py-0.5">
                      <Button size="sm" variant="ghost" className="h-6 text-[11px] gap-1 text-muted-foreground"
                        onClick={addLine}>
                        <Plus className="h-3 w-3" /> إضافة سطر
                      </Button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* ── §8 LIVE ITEM INFO STRIP ─────────────────────────────────── */}
            {activeLine && activeLine.productId > 0 && (
              <div style={{
                display: "flex", alignItems: "center", gap: 0,
                background: hcMode ? "#0f172a" : "#f0f6ff",
                borderTop: `2px solid ${hcMode ? "#1e3a5f" : "#bcd0f0"}`,
                flexShrink: 0, minHeight: 28, padding: "0 4px"
              }}>
                {/* Item name */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}`, minWidth: 200 }}>
                  <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>الصنف:</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: hcMode ? "#e2e8f0" : "#1e3a5f", maxWidth: 180, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {activeLine.productNameAr}
                  </span>
                </div>
                {/* Unit */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}` }}>
                  <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>الوحدة:</span>
                  <span style={{ fontSize: 12, color: hcMode ? "#e2e8f0" : "#374151" }}>{activeLine.unitName}</span>
                </div>
                {/* Stock */}
                {activeLine.itemType !== "service" && activeLine.stockQty !== undefined && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}` }}>
                    <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>المخزون:</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: activeLine.stockQty <= 0 ? "#ef4444" : activeLine.stockQty < activeLine.quantity ? "#f59e0b" : "#16a34a" }}>
                      {activeLine.stockQty}
                    </span>
                    {activeLine.stockQty < activeLine.quantity && activeLine.stockQty > 0 && (
                      <span style={{ fontSize: 10, color: "#f59e0b" }}>⚠ أقل من الكمية</span>
                    )}
                    {activeLine.stockQty <= 0 && (
                      <span style={{ fontSize: 10, color: "#ef4444" }}>نفذ المخزون</span>
                    )}
                  </div>
                )}
                {/* Last price for this customer */}
                {activeLine.lastPrice !== undefined && activeLine.lastPrice > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}` }}>
                    <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>آخر سعر:</span>
                    <span style={{ fontSize: 12, color: "#3b82f6", fontWeight: 600 }}>{fmt(activeLine.lastPrice)}</span>
                    {activeLine.unitPrice !== activeLine.lastPrice && (
                      <button
                        onClick={() => updateLine(activeLineIdx, { unitPrice: activeLine.lastPrice! })}
                        style={{ fontSize: 10, color: "#3b82f6", background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.3)", borderRadius: 3, padding: "1px 6px", cursor: "pointer" }}>
                        استخدام
                      </button>
                    )}
                  </div>
                )}
                {/* Cost + margin */}
                {activeLine.costPrice > 0 && activeLine.unitPrice > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}` }}>
                    <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>التكلفة:</span>
                    <span style={{ fontSize: 12, color: hcMode ? "#e2e8f0" : "#374151" }}>{fmt(activeLine.costPrice)}</span>
                  </div>
                )}
                {activeLine.costPrice > 0 && activeLine.unitPrice > 0 && (() => {
                  const gross = activeLine.quantity * activeLine.unitPrice;
                  const disc = activeLine.discountAmount > 0 ? activeLine.discountAmount : (gross * activeLine.discountPercent / 100);
                  const net = gross - disc;
                  const cost = activeLine.costPrice * activeLine.quantity;
                  if (net <= 0) return null;
                  const pct = ((net - cost) / net) * 100;
                  const col = pct >= 20 ? "#4ade80" : pct >= 10 ? "#fbbf24" : "#f87171";
                  return (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderLeft: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}` }}>
                      <span style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#64748b", fontWeight: 600 }}>الهامش:</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: col }}>{pct.toFixed(1)}%</span>
                    </div>
                  );
                })()}
                {/* F7 hint */}
                {!isPosted && (
                  <div style={{ marginRight: "auto", padding: "0 12px" }}>
                    <button
                      onClick={() => { setF7TargetLineIdx(activeLineIdx); setF7GrossInput(String(activeLine.unitPrice || "")); setShowF7Helper(true); }}
                      style={{ fontSize: 10, color: hcMode ? "#6b9bc8" : "#2563eb", background: "none", border: `1px solid ${hcMode ? "#2d5a8e" : "#bcd0f0"}`, borderRadius: 3, padding: "2px 8px", cursor: "pointer" }}>
                      F7 إدخال سعر شامل الضريبة
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── QUICK DRAWER ─────────────────────────────────────────────── */}
          {showQuickDrawer && (
            <QuickDrawer
              customerId={customerId}
              customerDetails={customerDetails}
              openInvoices={openInvoices}
              activeLine={activeLine}
              itemMovements={itemMovements}
              invoiceMargin={invoiceMargin}
              drawerTab={drawerTab}
              onTabChange={(t) => setDrawerTab(t as any)}
              onClose={() => setShowQuickDrawer(false)}
              onNavigateItem={(pid) => {
                if (pid > 0) {
                  if (isDirty) {
                    confirmDiscardChanges(() => navigate(`/items/${pid}/edit`));
                  } else {
                    navigate(`/items/${pid}/edit`);
                  }
                } else {
                  toast.info("لا يوجد صنف مرتبط بهذا السطر");
                }
              }}
              onNavigateMovements={(pid) => navigate(`/inventory/movements?productId=${pid}`)}
              fmt={fmt}
            />
          )}
        </div>

        {/* ── STICKY FOOTER SUMMARY ──────────────────────────────────── */}
        <div className="acct-footer flex items-center gap-0 border-t flex-shrink-0"
          style={{ minHeight: "48px", background: hcMode ? "#0a1628" : "#f1f5f9", borderTopColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>

          {/* Footer Action Buttons */}
          <div className="flex items-center gap-1.5 px-3 border-l h-full py-1.5" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
            {!isPosted ? (
              <button
                onClick={() => { if (creditExceeded) { setShowCreditWarning(true); return; } handlePost(); }}
                title="F10" disabled={createMutation.isPending}
                style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 14px", fontSize: 12, fontWeight: 700, color: "#fff", background: hcMode ? "#eab308" : "#16a34a", border: "none", borderRadius: 4, cursor: "pointer", opacity: createMutation.isPending ? 0.7 : 1 }}>
                <Send size={13} />{createMutation.isPending ? "جاري..." : "ترحيل F10"}
              </button>
            ) : (
              <span style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 12px", fontSize: 12, fontWeight: 600, color: "#15803d", background: "#dcfce7", border: "1px solid #86efac", borderRadius: 4 }}>
                <CheckCircle size={13} /> مرحَّلة
              </span>
            )}
            <button onClick={() => window.print()} title="F4"
              style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 10px", fontSize: 12, color: hcMode ? "#e2e8f0" : "#475569", background: hcMode ? "#1e293b" : "#fff", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, cursor: "pointer" }}>
              <Printer size={12} />طباعة
            </button>
            <button onClick={() => setShowDiscountDialog(true)} title="F5"
              style={{ display: "flex", alignItems: "center", gap: 5, height: 32, padding: "0 10px", fontSize: 12, color: hcMode ? "#e2e8f0" : "#475569", background: hcMode ? "#1e293b" : "#fff", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, cursor: "pointer" }}>
              خصم F5
            </button>
          </div>

          {/* Totals Summary */}
          <div className="flex items-center gap-0 flex-1 overflow-x-auto">
            {/* Subtotal */}
            <div className="flex flex-col items-center px-3 border-l min-w-[80px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
              <span className="acct-total-label text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>المجموع</span>
              <span className="acct-total-value tabular-nums" style={{ fontSize: hcMode ? "15px" : "13px", fontWeight: hcMode ? 700 : 500, color: hcMode ? "#e2e8f0" : "#1e293b" }}>{fmt(totals.subtotal)}</span>
            </div>

            {/* Discount */}
            <div className="flex flex-col items-center px-3 border-l min-w-[80px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
              <span className="acct-total-label text-[10px]" style={{ color: invoiceDiscount > 0 ? "#f59e0b" : (hcMode ? "#94a3b8" : "#64748b"), fontWeight: 600 }}>
                خصم {invoiceDiscount > 0 ? `${invoiceDiscount}%` : ""}
              </span>
              <span className="acct-total-value tabular-nums" style={{ fontSize: hcMode ? "15px" : "13px", fontWeight: hcMode ? 700 : 500, color: invoiceDiscount > 0 ? "#f59e0b" : (hcMode ? "#e2e8f0" : "#64748b") }}>
                {invoiceDiscount > 0 ? `(${fmt(totals.invoiceDiscAmt)})` : "—"}
              </span>
            </div>

            {/* VAT */}
            <div className="flex flex-col items-center px-3 border-l min-w-[80px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
              <span className="acct-total-label text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>ضريبة</span>
              <span className="acct-total-value tabular-nums" style={{ fontSize: hcMode ? "15px" : "13px", fontWeight: hcMode ? 700 : 500, color: hcMode ? "#e2e8f0" : "#1e293b" }}>{fmt(totals.vat)}</span>
            </div>

            {/* Margin */}
            {invoiceMargin && invoiceMargin.lineCount > 0 && (
              <div className="flex flex-col items-center px-3 border-l min-w-[70px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
                <span className="text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>الهامش</span>
                <span className="text-[13px] font-medium tabular-nums" style={{ color: marginPct >= 20 ? "#4ade80" : marginPct >= 10 ? "#fbbf24" : "#f87171" }}>{fmt(marginPct)}%</span>
              </div>
            )}

            {/* Grand Total — most prominent */}
            <div className="flex flex-col items-center px-4 border-l min-w-[120px]" style={{ borderLeftColor: hcMode ? "#2d5a8e" : "#c7d2fe" }}>
              <span className="acct-total-label text-[10px]" style={{ color: hcMode ? "#93c5fd" : "#1e3a5f", fontWeight: 700, fontSize: 11 }}>الإجمالي</span>
              <span className="acct-grand-total tabular-nums leading-tight" style={{ fontSize: hcMode ? "20px" : "18px", fontWeight: 800, color: hcMode ? "#60a5fa" : "#1e3a5f" }}>
                {fmt(totals.grand)}
                <span style={{ fontSize: "11px", fontWeight: 400, color: hcMode ? "#6b9bc8" : "#64748b", marginRight: 3 }}>ر.س</span>
              </span>
            </div>

            {/* Payment Channel (CASH only) */}
            {paymentMethod === "cash" && !isPosted && (
              <div className="flex flex-col items-center px-3 border-l min-w-[110px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
                <span className="text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>قناة الدفع</span>
                <Select value={paymentChannel} onValueChange={(v) => setPaymentChannel(v as "cash" | "bank" | "card")}>
                  <SelectTrigger className="h-7 w-[100px] text-[11px] border-0 bg-transparent p-0 focus:ring-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">كاش</SelectItem>
                    <SelectItem value="bank">تحويل بنكي</SelectItem>
                    <SelectItem value="card">بطاقة بنكية</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Paid Amount (CASH only, editable) */}
            {paymentMethod === "cash" && (
              <div className="flex flex-col items-center px-3 border-l min-w-[110px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
                <span className="text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>المبلغ المدفوع</span>
                {isPosted ? (
                  <span className="text-[13px] font-medium tabular-nums" style={{ color: "#3b82f6" }}>{fmt(totals.grand)}</span>
                ) : (
                  <input
                    type="number" min={0} step={0.01}
                    value={paidAmount || ""}
                    placeholder={fmt(totals.grand)}
                    onChange={e => setPaidAmount(Number(e.target.value) || 0)}
                    className="h-7 w-[95px] text-[13px] text-center border rounded px-1.5 bg-background tabular-nums font-medium"
                    style={{ color: "#3b82f6", borderColor: hcMode ? "#334155" : "#cbd5e1" }}
                  />
                )}
              </div>
            )}

            {/* Change — only when cash + paid > grand */}
            {paymentMethod === "cash" && paymentChannel === "cash" && paidAmount > totals.grand && (
              <div className="flex flex-col items-center px-3 border-l min-w-[90px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
                <span className="text-[10px]" style={{ color: "#4ade80", fontWeight: 700 }}>الصرف</span>
                <span className="text-[15px] font-bold tabular-nums" style={{ color: "#4ade80" }}>
                  {fmt(paidAmount - totals.grand)}
                </span>
              </div>
            )}

            {/* Remaining (credit) */}
            {paymentMethod === "credit" && (
              <div className="flex flex-col items-center px-3 border-l min-w-[90px]" style={{ borderLeftColor: hcMode ? "#1e3a5f" : "#dde3ec" }}>
                <span className="text-[10px]" style={{ color: hcMode ? "#94a3b8" : "#64748b", fontWeight: 600 }}>الباقي</span>
                <span className="text-[13px] font-medium tabular-nums" style={{ color: "#f87171" }}>{fmt(totals.grand)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Dialogs ───────────────────────────────────────────────────────── */}

      {/* Invoice Discount F5 */}
      <Dialog open={showDiscountDialog} onOpenChange={setShowDiscountDialog}>
        <DialogContent className="max-w-xs" dir="rtl">
          <DialogHeader><DialogTitle>خصم الفاتورة (F5)</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Label>نسبة الخصم %</Label>
            <Input type="number" min={0} max={100} step={0.5}
              value={invoiceDiscount}
              onChange={e => setInvoiceDiscount(Number(e.target.value))}
              autoFocus />
          </div>
          <DialogFooter>
            <Button onClick={() => setShowDiscountDialog(false)}>تطبيق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Line Discount F9 */}
      <Dialog open={showLineDiscountDialog} onOpenChange={setShowLineDiscountDialog}>
        <DialogContent className="max-w-xs" dir="rtl">
          <DialogHeader><DialogTitle>خصم السطر (F9)</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Label>نسبة الخصم %</Label>
            <Input type="number" min={0} max={100} step={0.5}
              value={lineDiscountValue}
              onChange={e => setLineDiscountValue(Number(e.target.value))}
              autoFocus />
          </div>
          <DialogFooter>
            <Button onClick={() => {
              if (lineDiscountTarget !== null) {
                updateLine(lineDiscountTarget, { discountPercent: lineDiscountValue, discountAmount: 0 });
              }
              setShowLineDiscountDialog(false);
            }}>تطبيق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unit Change F7 */}
      <Dialog open={showUnitDialog} onOpenChange={setShowUnitDialog}>
        <DialogContent className="max-w-sm" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-4 w-4 text-blue-500" /> تغيير الوحدة (F7)
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              {activeLine?.productNameAr} — اختر الوحدة المطلوبة
            </p>
            {productUnits ? (
              <div className="space-y-1">
                {productUnits.map((u: any) => (
                  <button
                    key={u.id}
                    className={cn(
                      "w-full flex items-center justify-between px-3 py-2 rounded border text-sm hover:bg-muted/50 transition-colors",
                      activeLine?.unitId === u.id && "border-primary bg-primary/5"
                    )}
                    onClick={() => {
                      updateLine(activeLineIdx, {
                        unitId: u.id,
                        unitName: u.unitName,
                        unitConversionRatio: u.conversionRatio,
                        unitPrice: u.retailPrice,
                        costPrice: u.costPrice,
                      });
                      setShowUnitDialog(false);
                    }}
                  >
                    <span className="font-medium">{u.unitName}</span>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>×{u.conversionRatio}</span>
                      <span className="font-medium text-foreground">{fmt(u.retailPrice)} ر.س</span>
                      {u.isDefaultSales && <Badge variant="secondary" className="text-[10px] h-4">افتراضي</Badge>}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-4">جاري التحميل...</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnitDialog(false)}>إغلاق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Credit Limit Warning */}
      <Dialog open={showCreditWarning} onOpenChange={setShowCreditWarning}>
        <DialogContent className="max-w-sm" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertCircle className="h-5 w-5" /> تجاوز حد الائتمان
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-orange-50 border border-orange-200 rounded p-3 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">حد الائتمان:</span>
                <span className="font-medium">{fmt(Number(customerDetails?.creditLimit || 0))} ر.س</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">الرصيد الحالي:</span>
                <span className="font-medium text-red-600">{fmt(Number(customerDetails?.balance || 0))} ر.س</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">قيمة الفاتورة:</span>
                <span className="font-medium">{fmt(totals.grand)} ر.س</span>
              </div>
              <div className="flex justify-between border-t pt-1">
                <span className="text-muted-foreground">الزيادة:</span>
                <span className="font-bold text-red-600">
                  {fmt(totals.grand - Number(customerDetails?.remainingCredit || 0))} ر.س
                </span>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">سبب التجاوز (اختياري)</Label>
              <Input
                placeholder="أدخل سبب التجاوز..."
                value={creditOverrideReason}
                onChange={e => setCreditOverrideReason(e.target.value)}
                className="text-sm"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              يمكنك المتابعة بالترحيل مع تسجيل السبب، أو إلغاء العملية.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowCreditWarning(false)}>إلغاء</Button>
            <Button
              className="bg-orange-600 hover:bg-orange-700 text-white"
              onClick={() => {
                setShowCreditWarning(false);
                handlePost();
              }}>
              متابعة الترحيل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Supervisor PIN */}
      <Dialog open={showPinDialog} onOpenChange={setShowPinDialog}>
        <DialogContent className="max-w-xs" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-orange-500" /> PIN المشرف مطلوب
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">خصم كبير أو بيع أقل من التكلفة — يتطلب موافقة المشرف</p>
            <Input type="password" placeholder="أدخل PIN المشرف"
              value={pinValue} onChange={e => setPinValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  handlePost(pinValue);
                  setShowPinDialog(false);
                  setPinValue("");
                }
              }}
              autoFocus />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowPinDialog(false); setPinValue(""); }}>إلغاء</Button>
            <Button onClick={() => { handlePost(pinValue); setShowPinDialog(false); setPinValue(""); }}>تأكيد</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Posted F3 */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-sm" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-blue-500" /> تعديل فاتورة مرحَّلة (F3)
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              سيتم إنشاء قيد عكسي للفاتورة الحالية، ثم يمكنك إنشاء فاتورة مصحَّحة جديدة.
              يُحفظ سجل التدقيق كاملاً.
            </p>
            <Label>سبب التعديل *</Label>
            <Input placeholder="أدخل سبب التعديل..."
              value={editReason} onChange={e => setEditReason(e.target.value)} autoFocus />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>إلغاء</Button>
            <Button
              disabled={editReason.length < 3 || editPostedMutation.isPending || !invoiceId}
              onClick={() => { if (invoiceId) editPostedMutation.mutate({ invoiceId, reason: editReason }); }}>
              {editPostedMutation.isPending ? "جاري الإلغاء..." : "تأكيد التعديل"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Blueprint v1: Dirty Protection Dialog */}
      <Dialog open={showDirtyDialog} onOpenChange={setShowDirtyDialog}>
        <DialogContent className="max-w-sm" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="h-5 w-5" /> تغييرات غير محفوظة
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              الفاتورة الحالية تحتوي على تغييرات لم يتم ترحيلها. هل تريد التخلص منها والمتابعة؟
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowDirtyDialog(false)}>إلغاء</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowDirtyDialog(false);
                dirtyConfirmCallbackRef.current?.();
                dirtyConfirmCallbackRef.current = null;
              }}>
              تجاهل التغييرات والمتابعة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Item Picker Dialog (F6) */}
      <ItemPickerDialog
        open={showItemPicker}
        onClose={() => {
          setShowItemPicker(false);
          setTimeout(() => barcodeRefs.current[pickerTargetIdx]?.current?.focus(), 50);
        }}
        onSelect={handlePickedItem}
        initialSearch={pickerInitialSearch}
        warehouseId={warehouseId}
      />

      {/* §7 F7 Tax-Inclusive Price Helper */}
      {showF7Helper && f7TargetLineIdx !== null && (
        <div
          dir="rtl"
          style={{
            position: "fixed", inset: 0, zIndex: 9000,
            background: "rgba(0,0,0,0.4)",
            display: "flex", alignItems: "center", justifyContent: "center"
          }}
          onClick={() => { setShowF7Helper(false); setF7GrossInput(""); }}>
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: hcMode ? "#0f172a" : "#fff",
              border: `2px solid ${hcMode ? "#2563eb" : "#1e3a5f"}`,
              borderRadius: 8, padding: "20px 24px", minWidth: 300,
              boxShadow: "0 20px 60px rgba(0,0,0,0.4)"
            }}>
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: hcMode ? "#e2e8f0" : "#1e3a5f" }}>
                F7 — إدخال سعر شامل الضريبة
              </span>
            </div>

            {/* Tax rate display */}
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: hcMode ? "#94a3b8" : "#64748b" }}>نسبة الضريبة:</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: hcMode ? "#fbbf24" : "#d97706" }}>
                {lines[f7TargetLineIdx]?.taxRate ?? 15}%
              </span>
            </div>

            {/* Gross input */}
            <label style={{ fontSize: 12, fontWeight: 600, color: hcMode ? "#94a3b8" : "#374151", display: "block", marginBottom: 4 }}>
              السعر شامل الضريبة:
            </label>
            <input
              ref={f7InputRef}
              type="number" min={0} step={0.01}
              value={f7GrossInput}
              onChange={e => setF7GrossInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") applyF7(f7TargetLineIdx, f7GrossInput, lines[f7TargetLineIdx]?.taxRate ?? 15);
                if (e.key === "Escape") { setShowF7Helper(false); setF7GrossInput(""); }
              }}
              autoFocus
              placeholder="أدخل السعر الإجمالي..."
              style={{
                width: "100%", height: 38, fontSize: 18, fontWeight: 700,
                border: `2px solid ${hcMode ? "#2563eb" : "#1e3a5f"}`,
                borderRadius: 4, padding: "0 10px", textAlign: "center",
                background: hcMode ? "#0a1628" : "#f0f6ff",
                color: hcMode ? "#60a5fa" : "#1e3a5f", outline: "none",
                boxSizing: "border-box", marginBottom: 12
              }}
            />

            {/* Live calculation */}
            {(() => {
              const gross = parseFloat(f7GrossInput);
              const taxRate = lines[f7TargetLineIdx]?.taxRate ?? 15;
              if (!isFinite(gross) || gross <= 0) return (
                <div style={{ height: 52, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: 12, color: hcMode ? "#334155" : "#94a3b8" }}>أدخل السعر للحساب</span>
                </div>
              );
              const net = gross / (1 + taxRate / 100);
              const tax = gross - net;
              return (
                <div style={{ background: hcMode ? "#0a1628" : "#f8faff", border: `1px solid ${hcMode ? "#1e3a5f" : "#dde6f0"}`, borderRadius: 4, padding: "10px 12px", marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                    <span style={{ fontSize: 12, color: hcMode ? "#94a3b8" : "#64748b" }}>الضريبة ({taxRate}%):</span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "#f59e0b" }}>{tax.toFixed(2)} ر.س</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6, borderTop: `1px solid ${hcMode ? "#1e3a5f" : "#e2e8f0"}` }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: hcMode ? "#e2e8f0" : "#1e3a5f" }}>✓ السعر الصافي:</span>
                    <span style={{ fontSize: 17, fontWeight: 800, color: hcMode ? "#4ade80" : "#16a34a" }}>{net.toFixed(2)} ر.س</span>
                  </div>
                </div>
              );
            })()}

            {/* Buttons */}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={() => { setShowF7Helper(false); setF7GrossInput(""); }}
                style={{ flex: 1, height: 34, fontSize: 13, background: hcMode ? "#1e293b" : "#f1f5f9", color: hcMode ? "#94a3b8" : "#475569", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, cursor: "pointer" }}>
                إلغاء (Esc)
              </button>
              <button
                onClick={() => applyF7(f7TargetLineIdx, f7GrossInput, lines[f7TargetLineIdx]?.taxRate ?? 15)}
                disabled={!f7GrossInput || parseFloat(f7GrossInput) <= 0}
                style={{ flex: 2, height: 34, fontSize: 13, fontWeight: 700, background: (f7GrossInput && parseFloat(f7GrossInput) > 0) ? (hcMode ? "#1e3a5f" : "#16a34a") : (hcMode ? "#0a1628" : "#e2e8f0"), color: (f7GrossInput && parseFloat(f7GrossInput) > 0) ? "#fff" : (hcMode ? "#334155" : "#94a3b8"), border: "none", borderRadius: 4, cursor: "pointer" }}>
                تطبيق ↵ (Enter)
              </button>
            </div>
            <div style={{ marginTop: 8, fontSize: 10, color: hcMode ? "#334155" : "#94a3b8", textAlign: "center" }}>
              السعر المحفوظ دائماً قبل الضريبة — F7 أداة إدخال فقط
            </div>
          </div>
        </div>
      )}
    </ERPLayout>
  );
}

// ─── Line Row ─────────────────────────────────────────────────────────────────
interface LineRowProps {
  line: InvoiceLine;
  idx: number;
  isPosted: boolean;
  isActive: boolean;
  hcMode: boolean;
  barcodeRef: React.RefObject<HTMLInputElement | null>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  qtyRef: React.RefObject<HTMLInputElement | null>;
  priceRef: React.RefObject<HTMLInputElement | null>;
  discountRef: React.RefObject<HTMLInputElement | null>;
  onFocus: () => void;
  onItemSelect: (r: SmartSearchResult) => void;
  onUpdate: (patch: Partial<InvoiceLine>) => void;
  onDelete: () => void;
  onEnterQty: () => void;
  onUnitClick: () => void;
  onOpenPicker: (initialSearch: string) => void;
  /** Barcode Enter: auto-lookup by barcode string */
  onBarcodeEnter: (barcode: string) => void;
  /** Whether barcode lookup is in progress for this row */
  barcodeLoading: boolean;
  /** Tab from last field in this row → focus next row's search */
  onTabToNextRow: () => void;
  /** Shift+Tab from first field in this row → focus prev row's discount */
  onShiftTabToPrevRow: () => void;
}

function LineRow({
  line, idx, isPosted, isActive, hcMode, barcodeRef, searchRef, qtyRef, priceRef, discountRef,
  onFocus, onItemSelect, onUpdate, onDelete, onEnterQty, onUnitClick, onOpenPicker,
  onBarcodeEnter, barcodeLoading,
  onTabToNextRow, onShiftTabToPrevRow
}: LineRowProps) {
  const icon = line.itemType === "bundle"
    ? <Gift className="h-3 w-3 text-purple-500 flex-shrink-0" />
    : line.itemType === "service"
    ? <Wrench className="h-3 w-3 text-blue-500 flex-shrink-0" />
    : <Package className="h-3 w-3 text-green-500 flex-shrink-0" />;

  // Margin for this line
  const lineMargin = useMemo(() => {
    if (!line.productId || line.itemType === "service") return null;
    const gross = line.quantity * line.unitPrice;
    const disc = line.discountAmount > 0 ? line.discountAmount : (gross * line.discountPercent) / 100;
    const net = gross - disc;
    const cost = line.costPrice * line.quantity;
    if (net <= 0) return null;
    return ((net - cost) / net) * 100;
  }, [line]);

  const isBelowCost = line.productId > 0 && line.costPrice > 0 && line.unitPrice < line.costPrice;

  // Pre-tax line total (UI derived only, not sent to backend)
  const preTaxTotal = useMemo(() => {
    const gross = line.quantity * line.unitPrice;
    const disc = line.discountAmount > 0 ? line.discountAmount : (gross * line.discountPercent) / 100;
    return gross - disc;
  }, [line.quantity, line.unitPrice, line.discountAmount, line.discountPercent]);

  const rowH = hcMode ? "36px" : "34px";
  const cellFs = hcMode ? "15px" : "13px";
  const cellFw = hcMode ? 500 : undefined;
  const cellColor = hcMode ? "#0B0B0B" : undefined;
  const borderC = hcMode ? "#D0D0D0" : undefined;

  return (
    <tr className={cn("border-b transition-colors cursor-pointer relative",
      isActive ? "bg-primary/5" : "hover:bg-muted/20",
      isActive && hcMode && "acct-active-row",
      isBelowCost && "bg-red-50/50")}
      style={{
        borderRight: isActive ? `${hcMode ? 4 : 3}px solid hsl(var(--primary))` : `${hcMode ? 4 : 3}px solid transparent`,
        ...(borderC ? { borderBottomColor: borderC } : {})
      }}
      onClick={onFocus}>
      <td className="px-1 py-1 text-center" style={{ height: rowH, fontSize: "12px", color: hcMode ? "#555" : undefined }}>{idx + 1}</td>
      {/* ── DUAL-MODE ITEM CELL: Entry (barcode) or Display (item name) ──────────── */}
      <td className="p-0">
        {isPosted ? (
          /* Posted: show item name + code */
          <div className="flex items-center gap-1.5 px-2" style={{ height: rowH }}>
            {icon}
            <span style={{ fontSize: cellFs, fontWeight: cellFw, color: cellColor }}>{line.productNameAr || line.productCode || "—"}</span>
          </div>
        ) : line.productId > 0 ? (
          /* DISPLAY MODE: item selected — show name with inline info + clear button */
          <div
            className={cn(
              "flex items-center gap-1 px-2 cursor-pointer group",
              hcMode ? "h-[36px]" : "h-[34px]"
            )}
            onClick={onFocus}
            title="اضغط لتغيير الصنف"
          >
            {icon}
            <span style={{ fontSize: cellFs, fontWeight: cellFw ?? 500, color: cellColor ?? "#111" }} className="truncate flex-1">
              {line.productNameAr}
            </span>
            {/* Stock badge */}
            {line.stockQty !== undefined && line.itemType !== "service" && (
              <span className={cn("text-[10px] px-1 rounded flex-shrink-0",
                line.stockQty <= 0 ? "text-red-600 bg-red-50" :
                line.stockQty < line.quantity ? "text-orange-600 bg-orange-50" :
                "text-muted-foreground bg-muted/50")}>
                م:{line.stockQty}
              </span>
            )}
            {/* Below cost warning */}
            {isBelowCost && (
              <span className="text-[10px] text-red-600 font-medium flex-shrink-0">⚠</span>
            )}
            {/* Margin */}
            {lineMargin !== null && (
              <span className={cn("text-[10px] flex-shrink-0",
                lineMargin >= 20 ? "text-green-600" : lineMargin >= 10 ? "text-yellow-600" : "text-red-500")}>
                {lineMargin.toFixed(0)}%
              </span>
            )}
            {/* Clear button (X) — resets to entry mode */}
            <button
              type="button"
              tabIndex={-1}
              className="opacity-0 group-hover:opacity-100 flex-shrink-0 h-4 w-4 rounded-full bg-muted hover:bg-destructive/20 hover:text-destructive flex items-center justify-center transition-opacity"
              onClick={(e) => {
                e.stopPropagation();
                onUpdate({
                  productId: 0, productCode: "", productNameAr: "",
                  unitPrice: 0, costPrice: 0, quantity: 1,
                  discountPercent: 0, discountAmount: 0,
                  taxRate: 15, taxAmount: 0, lineTotal: 0,
                  stockQty: undefined, avgCost: undefined, lastPrice: undefined,
                });
                setTimeout(() => barcodeRef.current?.focus(), 30);
              }}
              title="تغيير الصنف"
            >
              ×
            </button>
          </div>
        ) : (
          /* ENTRY MODE: no item selected — show barcode input */
          <div className="flex items-center w-full min-w-0">
            <input
              ref={barcodeRef as React.RefObject<HTMLInputElement>}
              type="text"
              placeholder={barcodeLoading ? "جاري البحث..." : "باركود / كود الصنف — F6 للبحث"}
              className={cn(
                "flex-1 min-w-0 border-0 border-b border-transparent bg-transparent outline-none",
                "focus:border-primary focus:bg-primary/5",
                hcMode ? "h-[36px] text-[15px] font-[600] text-[#000] px-2" : "h-[34px] text-[13px] px-2"
              )}
              onFocus={onFocus}
              disabled={barcodeLoading}
              onKeyDown={(e) => {
                if (e.key === "Tab" && !e.shiftKey) {
                  e.preventDefault();
                  onShiftTabToPrevRow();
                }
                if (e.key === "F6") {
                  e.preventDefault();
                  const val = (e.target as HTMLInputElement).value.trim();
                  onOpenPicker(val);
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  const val = (e.target as HTMLInputElement).value.trim();
                  if (val) {
                    onBarcodeEnter(val);
                  } else {
                    onOpenPicker("");
                  }
                }
              }}
            />
            {/* SmartSearch hidden but still handles item lookup via searchRef */}
            <div className="w-0 overflow-hidden">
              <SmartSearch
                mode="products"
                placeholder=""
                className="h-0 w-0 opacity-0 pointer-events-none"
                inputRef={searchRef}
                onSelect={onItemSelect}
              />
            </div>
            {/* F6 Picker button */}
            <button
              type="button"
              tabIndex={-1}
              className={cn(
                "flex-shrink-0 border-0 border-b border-transparent bg-transparent text-muted-foreground hover:text-primary hover:bg-primary/5 transition-colors",
                hcMode ? "h-[36px] px-2 text-[13px]" : "h-[34px] px-1.5 text-[12px]"
              )}
              onClick={() => onOpenPicker("")}
              title="فتح قائمة الأصناف (F6)"
            >
              F6
            </button>
          </div>
        )}
      </td>
      {/* Unit - clickable for F7 */}
      <td className="p-0 text-center">
        {isPosted ? (
          <span style={{ fontSize: cellFs, fontWeight: cellFw, color: cellColor }} className="block px-2">{line.unitName}</span>
        ) : (
          <button
            style={{ height: rowH, fontSize: cellFs }}
            className="text-blue-600 hover:bg-blue-50 hover:text-blue-700 transition-colors w-full min-w-0 px-2 truncate"
            onClick={e => { e.stopPropagation(); onUnitClick(); }}
            title="F7 - تغيير الوحدة"
            disabled={line.productId === 0}
          >
            {line.unitName || "وحدة"}
          </button>
        )}
      </td>
      {/* Quantity */}
      <td className="p-0">
        {isPosted ? (
          <span style={{ fontSize: cellFs, fontWeight: cellFw, color: cellColor }} className="text-center block px-2">{line.quantity}</span>
        ) : (
          <input
            ref={qtyRef as React.RefObject<HTMLInputElement>}
            type="number"
            min={0.001}
            step={1}
            value={line.quantity}
            onChange={e => onUpdate({ quantity: Number(e.target.value) || 1 })}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); onEnterQty(); return; }
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                priceRef.current?.focus();
              } else if (e.key === "Tab" && e.shiftKey) {
                e.preventDefault();
                searchRef.current?.focus();
              }
            }}
            onFocus={onFocus}
            className="text-center w-full min-w-0 block border-0 border-b border-transparent focus:border-primary rounded-none px-2 bg-background outline-none focus:bg-primary/5 transition-colors"
            style={{ boxSizing: "border-box", height: rowH, fontSize: hcMode ? "15px" : "14px", fontWeight: hcMode ? 600 : undefined, color: hcMode ? "#000000" : undefined, outline: hcMode ? "none" : undefined }}
            disabled={line.productId === 0}
          />
        )}
      </td>
      {/* Price */}
      <td className="p-0">
        {isPosted ? (
          <span className="text-[13px] text-center block px-2">{fmt(line.unitPrice)}</span>
        ) : (
          <MoneyInput
            inputRef={priceRef}
            value={line.unitPrice}
            onChange={v => onUpdate({ unitPrice: v })}
            onFocus={onFocus}
            onKeyDown={e => {
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                discountRef.current?.focus();
              } else if (e.key === "Tab" && e.shiftKey) {
                e.preventDefault();
                qtyRef.current?.focus();
              }
            }}
            className={cn(
              "text-center w-full min-w-0 block border-0 border-b border-transparent focus:border-primary rounded-none px-2 bg-background outline-none focus:bg-primary/5 transition-colors",
              isBelowCost && "bg-red-50 focus:bg-red-50 text-red-700"
            )}
            style={{ boxSizing: "border-box", height: rowH, fontSize: hcMode ? "15px" : "14px", fontWeight: hcMode ? 600 : undefined, color: hcMode && !isBelowCost ? "#000000" : undefined }}
            disabled={line.productId === 0}
          />
        )}
      </td>
      {/* Discount */}
      <td className="p-0">
        {isPosted ? (
          <span className="text-[13px] text-center block px-2">
            {line.discountPercent > 0 ? `${line.discountPercent}%` : "—"}
          </span>
        ) : (
          <input
            ref={discountRef as React.RefObject<HTMLInputElement>}
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={line.discountPercent}
            onChange={e => onUpdate({ discountPercent: Number(e.target.value) || 0, discountAmount: 0 })}
            onFocus={onFocus}
            onKeyDown={e => {
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                onTabToNextRow();
              } else if (e.key === "Tab" && e.shiftKey) {
                e.preventDefault();
                priceRef.current?.focus();
              }
            }}
            className="text-center w-full min-w-0 block border-0 border-b border-transparent focus:border-primary rounded-none px-2 bg-background outline-none focus:bg-primary/5 transition-colors"
            style={{ boxSizing: "border-box", height: rowH, fontSize: hcMode ? "15px" : "14px", fontWeight: hcMode ? 600 : undefined, color: hcMode ? "#000000" : undefined }}
            disabled={line.productId === 0}
          />
        )}
      </td>
      {/* Tax Rate */}
      <td className="px-2 py-0.5 text-center">
        <span style={{ fontSize: cellFs, color: hcMode ? "#555" : undefined }}>{line.taxRate}%</span>
      </td>
      {/* Pre-Tax Line Total (UI only) */}
      <td className="px-2 py-0.5 text-center">
        <span className="tabular-nums" style={{ fontSize: cellFs, fontWeight: hcMode ? 500 : undefined, color: hcMode ? "#1d4ed8" : undefined }}>{fmt(preTaxTotal)}</span>
      </td>
      {/* Line Total */}
      <td className="px-2 py-0.5 text-center">
        <span className="tabular-nums" style={{ fontSize: hcMode ? "15px" : "14px", fontWeight: hcMode ? 700 : 600, color: hcMode ? "#000000" : undefined }}>{fmt(line.lineTotal)}</span>
      </td>
      {!isPosted && (
        <td className="px-1 py-0.5">
          <button
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-destructive rounded"
            onClick={e => { e.stopPropagation(); onDelete(); }}
            title="Shift+Del"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </td>
      )}
    </tr>
  );
}

// ─── Quick Drawer Panel ───────────────────────────────────────────────────────
interface QuickDrawerProps {
  customerId: number | null;
  customerDetails: any;
  openInvoices: any[] | undefined;
  activeLine: InvoiceLine | undefined;
  itemMovements: any;
  invoiceMargin: any;
  drawerTab: string;
  onTabChange: (t: string) => void;
  onClose: () => void;
  onNavigateItem: (pid: number) => void;
  onNavigateMovements: (pid: number) => void;
  fmt: (v: number) => string;
}

function QuickDrawer({
  customerId, customerDetails, openInvoices, activeLine,
  itemMovements, invoiceMargin, drawerTab, onTabChange,
  onClose, onNavigateItem, onNavigateMovements, fmt
}: QuickDrawerProps) {
  return (
    <div className="w-72 border-r flex flex-col flex-shrink-0 bg-background overflow-hidden" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30 flex-shrink-0">
        <span className="text-xs font-semibold text-muted-foreground">لوحة المعلومات السريعة</span>
        <button className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted" onClick={onClose}>
          <X className="h-3 w-3" />
        </button>
      </div>

      {/* Tabs */}
      <Tabs value={drawerTab} onValueChange={onTabChange} className="flex flex-col flex-1 overflow-hidden">
        <TabsList className="grid grid-cols-5 h-8 mx-2 mt-2 flex-shrink-0">
          <TabsTrigger value="customer" className="text-[10px] px-1" title="العميل">
            <User className="h-3 w-3" />
          </TabsTrigger>
          <TabsTrigger value="invoices" className="text-[10px] px-1" title="الفواتير المفتوحة">
            <FileText className="h-3 w-3" />
          </TabsTrigger>
          <TabsTrigger value="item" className="text-[10px] px-1" title="كارت الصنف">
            <Package className="h-3 w-3" />
          </TabsTrigger>
          <TabsTrigger value="movements" className="text-[10px] px-1" title="الحركات">
            <Activity className="h-3 w-3" />
          </TabsTrigger>
          <TabsTrigger value="margin" className="text-[10px] px-1" title="الهامش">
            <TrendingUp className="h-3 w-3" />
          </TabsTrigger>
        </TabsList>

        {/* Customer Tab */}
        <TabsContent value="customer" className="flex-1 overflow-auto p-3 space-y-3 mt-0">
          {!customerId ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <User className="h-8 w-8 mx-auto mb-2 opacity-30" />
              لم يتم اختيار عميل
            </div>
          ) : !customerDetails ? (
            <div className="text-xs text-muted-foreground text-center py-4">جاري التحميل...</div>
          ) : (
            <>
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-sm">{customerDetails.nameAr}</div>
                {customerDetails.phone && (
                  <div className="text-muted-foreground">{customerDetails.phone}</div>
                )}
                {customerDetails.taxNumber && (
                  <div className="text-muted-foreground">رقم ضريبي: {customerDetails.taxNumber}</div>
                )}
              </div>
              <div className="space-y-1.5 text-xs border rounded p-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">الرصيد:</span>
                  <span className={cn("font-medium", Number(customerDetails.balance) > 0 ? "text-red-500" : "text-green-600")}>
                    {fmt(Number(customerDetails.balance || 0))}
                  </span>
                </div>
                {Number(customerDetails.creditLimit) > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">حد الائتمان:</span>
                      <span>{fmt(Number(customerDetails.creditLimit))}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">المتاح:</span>
                      <span className={cn("font-medium", Number(customerDetails.remainingCredit) < 0 ? "text-red-500" : "text-green-600")}>
                        {fmt(Number(customerDetails.remainingCredit || 0))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">أيام الائتمان:</span>
                      <span>{customerDetails.creditDays} يوم</span>
                    </div>
                  </>
                )}
                {customerDetails.blockCustomer && (
                  <div className="flex items-center gap-1 text-red-600 bg-red-50 rounded p-1.5 mt-1">
                    <AlertTriangle className="h-3 w-3" /><span>العميل محظور</span>
                  </div>
                )}
              </div>
              {/* Aging */}
              {customerDetails.aging && (
                <div className="space-y-1 text-xs border rounded p-2">
                  <div className="font-medium mb-1">أعمار الديون</div>
                  {Number(customerDetails.aging.current) > 0 && (
                    <div className="flex justify-between text-green-600">
                      <span>جارية:</span><span>{fmt(Number(customerDetails.aging.current))}</span>
                    </div>
                  )}
                  {Number(customerDetails.aging.days30) > 0 && (
                    <div className="flex justify-between text-yellow-600">
                      <span>1-30 يوم:</span><span>{fmt(Number(customerDetails.aging.days30))}</span>
                    </div>
                  )}
                  {Number(customerDetails.aging.days60) > 0 && (
                    <div className="flex justify-between text-orange-500">
                      <span>31-60 يوم:</span><span>{fmt(Number(customerDetails.aging.days60))}</span>
                    </div>
                  )}
                  {Number(customerDetails.aging.days90) > 0 && (
                    <div className="flex justify-between text-red-500">
                      <span>61-90 يوم:</span><span>{fmt(Number(customerDetails.aging.days90))}</span>
                    </div>
                  )}
                  {Number(customerDetails.aging.over90) > 0 && (
                    <div className="flex justify-between text-red-700 font-medium">
                      <span>+90 يوم:</span><span>{fmt(Number(customerDetails.aging.over90))}</span>
                    </div>
                  )}
                </div>
              )}
              {/* Last prices */}
              {customerDetails.lastPrices?.length > 0 && (
                <div className="space-y-1 text-xs">
                  <div className="font-medium">آخر أسعار بيع</div>
                  {customerDetails.lastPrices.slice(0, 5).map((p: any) => (
                    <div key={p.productId} className="flex justify-between">
                      <span className="truncate max-w-[140px] text-muted-foreground">{p.nameAr}</span>
                      <span className="font-medium">{fmt(Number(p.unitPrice))}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* Open Invoices Tab */}
        <TabsContent value="invoices" className="flex-1 overflow-auto p-3 space-y-2 mt-0">
          {!customerId ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <FileText className="h-8 w-8 mx-auto mb-2 opacity-30" />
              لم يتم اختيار عميل
            </div>
          ) : !openInvoices ? (
            <div className="text-xs text-muted-foreground text-center py-4">جاري التحميل...</div>
          ) : openInvoices.length === 0 ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500 opacity-50" />
              لا توجد فواتير مفتوحة
            </div>
          ) : (
            <>
              <div className="text-xs font-medium text-muted-foreground mb-2">
                الفواتير غير المسددة ({openInvoices.length})
              </div>
              {openInvoices.map((inv: any) => (
                <div key={inv.id} className={cn(
                  "border rounded p-2 text-xs space-y-1",
                  inv.isOverdue && "border-red-200 bg-red-50/50"
                )}>
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-medium">{inv.invoiceNumber}</span>
                    {inv.isOverdue && (
                      <Badge variant="destructive" className="text-[10px] h-4 px-1">
                        {inv.daysOverdue} يوم
                      </Badge>
                    )}
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{inv.invoiceDate}</span>
                    <span className="font-medium text-foreground">{fmt(inv.outstanding)}</span>
                  </div>
                </div>
              ))}
            </>
          )}
        </TabsContent>

        {/* Item Card Tab */}
        <TabsContent value="item" className="flex-1 overflow-auto p-3 space-y-3 mt-0">
          {!activeLine?.productId ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-30" />
              لم يتم اختيار صنف
            </div>
          ) : (
            <>
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-sm">{activeLine.productNameAr}</div>
                <div className="text-muted-foreground font-mono">{activeLine.productCode}</div>
              </div>
              <div className="space-y-1.5 text-xs border rounded p-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">سعر البيع:</span>
                  <span className="font-medium">{fmt(activeLine.unitPrice)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">التكلفة:</span>
                  <span>{fmt(activeLine.costPrice)}</span>
                </div>
                {activeLine.avgCost !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">متوسط التكلفة:</span>
                    <span>{fmt(activeLine.avgCost)}</span>
                  </div>
                )}
                {activeLine.stockQty !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">المخزون:</span>
                    <span className={cn("font-medium",
                      activeLine.stockQty <= 0 ? "text-red-500" : "text-green-600")}>
                      {activeLine.stockQty}
                    </span>
                  </div>
                )}
                {activeLine.lastPrice !== undefined && activeLine.lastPrice > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">آخر سعر للعميل:</span>
                    <span className="text-blue-600 font-medium">{fmt(activeLine.lastPrice)}</span>
                  </div>
                )}
              </div>
              <Button size="sm" variant="outline" className="w-full text-xs h-7"
                onClick={() => onNavigateItem(activeLine.productId)}>
                <Package className="h-3 w-3 ml-1" /> فتح كارت الصنف F8
              </Button>
            </>
          )}
        </TabsContent>

        {/* Movements Tab */}
        <TabsContent value="movements" className="flex-1 overflow-auto p-3 space-y-2 mt-0">
          {!activeLine?.productId ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <Activity className="h-8 w-8 mx-auto mb-2 opacity-30" />
              لم يتم اختيار صنف
            </div>
          ) : !itemMovements ? (
            <div className="text-xs text-muted-foreground text-center py-4">جاري التحميل...</div>
          ) : (
            <>
              <div className="text-xs font-medium text-muted-foreground mb-1">
                آخر حركات المخزون
              </div>
              {itemMovements.movements.length === 0 ? (
                <div className="text-xs text-muted-foreground text-center py-4">لا توجد حركات</div>
              ) : (
                itemMovements.movements.map((m: any, i: number) => (
                  <div key={i} className="border rounded p-2 text-xs space-y-0.5">
                    <div className="flex justify-between">
                      <span className={cn("font-medium",
                        m.type === "in" ? "text-green-600" : "text-red-500")}>
                        {m.type === "in" ? "وارد" : "صادر"} {m.quantity}
                      </span>
                      <span className="text-muted-foreground">{m.referenceType}</span>
                    </div>
                    <div className="text-muted-foreground">
                      {new Date(m.createdAt).toLocaleDateString("ar-SA")}
                    </div>
                  </div>
                ))
              )}
              <Button size="sm" variant="outline" className="w-full text-xs h-7 mt-1"
                onClick={() => onNavigateMovements(activeLine.productId)}>
                <Activity className="h-3 w-3 ml-1" /> دفتر الحركات الكامل
              </Button>
            </>
          )}
        </TabsContent>

        {/* Margin Tab */}
        <TabsContent value="margin" className="flex-1 overflow-auto p-3 space-y-3 mt-0">
          {!invoiceMargin || invoiceMargin.lineCount === 0 ? (
            <div className="text-xs text-muted-foreground text-center py-8">
              <TrendingUp className="h-8 w-8 mx-auto mb-2 opacity-30" />
              أضف أصنافاً لحساب الهامش
            </div>
          ) : (
            <>
              <div className="text-center py-3">
                <div className={cn("text-3xl font-bold",
                  invoiceMargin.marginPct >= 20 ? "text-green-600" :
                  invoiceMargin.marginPct >= 10 ? "text-yellow-600" : "text-red-500")}>
                  {fmt(invoiceMargin.marginPct)}%
                </div>
                <div className="text-xs text-muted-foreground mt-1">هامش الربح الإجمالي</div>
              </div>
              <div className="space-y-2 text-xs border rounded p-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">إجمالي الإيراد:</span>
                  <span className="font-medium">{fmt(invoiceMargin.totalRevenue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">إجمالي التكلفة:</span>
                  <span className="font-medium">{fmt(invoiceMargin.totalCost)}</span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="text-muted-foreground">الربح الإجمالي:</span>
                  <span className={cn("font-bold",
                    invoiceMargin.grossProfit >= 0 ? "text-green-600" : "text-red-500")}>
                    {fmt(invoiceMargin.grossProfit)}
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground text-center">
                {invoiceMargin.lineCount} صنف في الفاتورة
              </div>
              {invoiceMargin.marginPct < 10 && (
                <div className="flex items-center gap-1.5 text-xs text-orange-600 bg-orange-50 rounded p-2">
                  <AlertTriangle className="h-3 w-3 flex-shrink-0" />
                  <span>الهامش منخفض — راجع الأسعار والتكاليف</span>
                </div>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
