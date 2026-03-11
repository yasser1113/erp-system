/**
 * ItemEdit.tsx — Phase B Enterprise Redesign (SAP Option A)
 * Layout: Sticky Action Bar (navy) + Left SectionNav + Scrollable Sections
 * UI restructure only — all business logic, mutations, validation unchanged.
 * Routes: /items/new  |  /items/:id/edit
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useLocation, useParams } from "wouter";
import { useForm } from "react-hook-form";
import ERPLayout from "@/components/ERPLayout";
import { SectionNav, SectionDef } from "@/components/SectionNav";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  Save, RefreshCw, ArrowRight, Package, Wrench, Box,
  Layers, Warehouse, ShieldCheck, AlertTriangle, Plus, X, Copy,
  UserPlus, Info, TrendingUp, DollarSign, Calculator, FileText,
  Lock, ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import QuickAddModal from "@/components/QuickAddModal";
import { useHcMode } from "@/contexts/ThemeContext";

// ─── Types ────────────────────────────────────────────────────────────────────
type ItemType = "stock" | "service" | "bundle";
type ScreenMode = "create" | "view" | "edit";

interface ProductFormData {
  code: string;
  sku: string;
  nameAr: string;
  nameEn?: string;
  itemType: ItemType;
  baseUnitName: string;
  defaultSupplierId?: number;
  barcode?: string;
  categoryId?: number;
  defaultWarehouseId?: number;
  costPrice: number;
  retailPrice: number;
  wholesalePrice?: number;
  distPrice?: number;
  minPrice?: number;
  taxRate: number;
  minStock: number;
  maxStock?: number;
  description?: string;
  notes?: string;
  trackInventory: boolean;
  isActive: boolean;
  vatType: string;
  allowBelowCost: boolean;
  maxDiscountPercent: number;
  allowNegativeStockOverride?: boolean | null;
  inventoryAccountId?: number | null;
  cogsAccountId?: number | null;
  revenueAccountId?: number | null;
  pricingMode?: "fixed" | "manual";
}

interface InlineUOMRow {
  _id: string;
  unitName: string;
  conversionRatio: number;
  ratioInput: string;
  directionMode: "big" | "small";
  barcode: string;
  retailPrice: number;
  wholesalePrice: number;
  minPrice: number;
  isDefaultSales: boolean;
  isDefaultPurchase: boolean;
  retailOverridden: boolean;
  wholesaleOverridden: boolean;
  isCalcSource: boolean;
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function parseRatioInput(raw: string, direction: "big" | "small"): { value: number; error?: string } {
  const s = raw.trim();
  if (!s) return { value: 0, error: "مطلوب" };
  let parsed: number;
  if (s.includes("/")) {
    const parts = s.split("/");
    if (parts.length !== 2) return { value: 0, error: "صيغة خاطئة" };
    const a = parseFloat(parts[0].trim());
    const b = parseFloat(parts[1].trim());
    if (isNaN(a) || isNaN(b)) return { value: 0, error: "أرقام غير صالحة" };
    if (b === 0) return { value: 0, error: "لا يمكن القسمة على صفر" };
    parsed = a / b;
  } else {
    parsed = parseFloat(s);
    if (isNaN(parsed)) return { value: 0, error: "رقم غير صالح" };
  }
  if (parsed <= 0) return { value: 0, error: "يجب أن تكون القيمة أكبر من صفر" };
  const stored = direction === "big" ? parsed : 1 / parsed;
  return { value: stored };
}

function formatRatioHelper(stored: number, direction: "big" | "small", baseUnit: string, thisUnit: string): string {
  if (!stored || stored <= 0) return "";
  if (direction === "big") {
    return `1 ${thisUnit} = ${stored} ${baseUnit}`;
  } else {
    return `1 ${baseUnit} = ${+(1 / stored).toFixed(4)} ${thisUnit}`;
  }
}

function formatCurrency(v: number | null | undefined) {
  const n = Number(v ?? 0);
  if (!isFinite(n)) return "0.00";
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

/** GL Account dropdown — unchanged from original */
function GLAccountSelect({ value, onChange, placeholder, disabled, accounts }: {
  value?: number | null; onChange: (v: number | null) => void;
  placeholder: string; disabled?: boolean; accounts: any[];
}) {
  return (
    <Select value={value ? String(value) : "none"} onValueChange={v => onChange(v !== "none" ? Number(v) : null)} disabled={disabled}>
      <SelectTrigger className="h-7 text-xs"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">الافتراضي (من الإعدادات)</SelectItem>
        {accounts.map((a: any) => (
          <SelectItem key={a.id} value={String(a.id)}>
            <span className="font-mono text-xs text-muted-foreground ml-2">{a.code}</span>{a.nameAr}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** UOM Manager for existing products (edit mode) */
function UOMManager({ productId, baseUnitName, itemType, isViewMode }: {
  productId: number; baseUnitName: string; itemType: ItemType; isViewMode: boolean;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const { data: units, refetch } = trpc.products.getProductUnits.useQuery({ productId });
  const addUOM = trpc.products.addUnit.useMutation({
    onSuccess: () => { toast.success("تمت إضافة وحدة القياس"); setShowAdd(false); refetch(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const toggleUOM = trpc.products.updateUnit.useMutation({
    onSuccess: () => refetch(),
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const [unitName, setUnitName] = useState("");
  const [convRatio, setConvRatio] = useState(1);
  const [uomBarcode, setUomBarcode] = useState("");
  const [newRetail, setNewRetail] = useState(0);
  const [newWholesale, setNewWholesale] = useState(0);
  const [newMinPrice, setNewMinPrice] = useState(0);
  const [editingUnitId, setEditingUnitId] = useState<number | null>(null);
  const [editRetail, setEditRetail] = useState(0);
  const [editWholesale, setEditWholesale] = useState(0);
  const [editMinPrice2, setEditMinPrice2] = useState(0);

  if (itemType === "service") return (
    <div className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-950/20 rounded border border-blue-200 text-sm text-blue-800">
      <Info className="w-4 h-4 shrink-0 text-blue-500" />
      الخدمات لا تستخدم وحدات قياس للمخزون
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-green-600" />
          جميع الحركات تخزن بالوحدة الأساسية ({baseUnitName})
        </p>
        {!isViewMode && (
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#1e3a5f] bg-[#eff6ff] border border-[#bfdbfe] rounded px-2.5 py-1 hover:bg-[#dbeafe] transition-colors"
          >
            <Plus className="w-3 h-3" />إضافة وحدة
          </button>
        )}
      </div>

      {showAdd && (
        <div className="p-3 border border-[#bfdbfe] bg-[#eff6ff] rounded space-y-3">
          <p className="text-xs font-bold text-[#1e3a5f]">وحدة جديدة</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">اسم الوحدة *</Label>
              <Input value={unitName} onChange={e => setUnitName(e.target.value)} placeholder="مثال: كرتون" className="mt-1 h-7 text-xs" />
            </div>
            <div>
              <Label className="text-xs">نسبة التحويل *</Label>
              <Input type="number" min="1" value={convRatio} onChange={e => setConvRatio(Number(e.target.value))} className="mt-1 h-7 text-xs font-mono" />
            </div>
          </div>
          <div>
            <Label className="text-xs">باركود (اختياري)</Label>
            <Input value={uomBarcode} onChange={e => setUomBarcode(e.target.value)} dir="ltr" className="mt-1 h-7 text-xs font-mono" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[["تجزئة", newRetail, setNewRetail], ["جملة", newWholesale, setNewWholesale], ["أدنى", newMinPrice, setNewMinPrice]].map(([label, val, setter]: any) => (
              <div key={label}>
                <Label className="text-xs">{label}</Label>
                <Input type="number" min="0" step="0.01" value={val || ""} onChange={e => setter(Number(e.target.value))} placeholder="0.00" className="mt-1 h-7 text-xs font-mono" />
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-xs gap-1 bg-[#1e3a5f] hover:bg-[#162d4a]"
              onClick={() => {
                if (!unitName.trim() || convRatio <= 0) { toast.error("اسم الوحدة ونسبة التحويل مطلوبان"); return; }
                addUOM.mutate({ productId, unitName: unitName.trim(), conversionRatio: convRatio, barcode: uomBarcode.trim() || undefined, retailPrice: newRetail, wholesalePrice: newWholesale, minPrice: newMinPrice, isDefaultSales: false, isDefaultPurchase: false });
              }}
              disabled={addUOM.isPending}>
              <Plus className="w-3 h-3" />إضافة
            </Button>
            <Button size="sm" variant="outline" className="h-7 text-xs"
              onClick={() => { setShowAdd(false); setUnitName(""); setConvRatio(1); setUomBarcode(""); }}>
              إلغاء
            </Button>
          </div>
        </div>
      )}

      {units && (units as any[]).length > 0 && (
        <div className="rounded border overflow-hidden">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["الوحدة", "نسبة", "تكلفة 🔒", "تجزئة", "جملة", "أدنى", "افتراضي", ""].map((h, i) => (
                  <th key={i} className="px-2 py-1.5 text-right font-semibold text-slate-500 whitespace-nowrap" style={{ borderLeft: i > 0 ? "1px solid #e2e8f0" : undefined }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(units as any[]).map((u: any) => (
                <tr key={u.id} className={cn("border-b border-slate-100", !u.isActive && "opacity-50")}>
                  <td className="px-2 py-1.5 font-semibold">{u.unitName}</td>
                  <td className="px-2 py-1.5 font-mono text-slate-600 border-l border-slate-100">{u.conversionRatio}</td>
                  <td className="px-2 py-1.5 border-l border-slate-100 bg-slate-50">
                    <span className="flex items-center gap-1 text-slate-400 font-mono"><Lock className="w-3 h-3" />{formatCurrency(Number(u.conversionRatio) * 0)}</span>
                  </td>
                  <td className="px-2 py-1.5 border-l border-slate-100">
                    {editingUnitId === u.id
                      ? <Input type="number" value={editRetail} onChange={e => setEditRetail(Number(e.target.value))} className="h-6 text-xs w-20 font-mono" />
                      : <button onClick={() => { if (!isViewMode) { setEditingUnitId(u.id); setEditRetail(Number(u.retailPrice)); setEditWholesale(Number(u.wholesalePrice)); setEditMinPrice2(Number(u.minPrice)); } }} className="font-mono text-orange-600 hover:underline">{formatCurrency(u.retailPrice)}</button>
                    }
                  </td>
                  <td className="px-2 py-1.5 border-l border-slate-100">
                    {editingUnitId === u.id
                      ? <Input type="number" value={editWholesale} onChange={e => setEditWholesale(Number(e.target.value))} className="h-6 text-xs w-20 font-mono" />
                      : <span className="font-mono text-slate-600">{u.wholesalePrice ? formatCurrency(u.wholesalePrice) : "—"}</span>
                    }
                  </td>
                  <td className="px-2 py-1.5 font-mono text-slate-500 border-l border-slate-100">{u.minPrice ? formatCurrency(u.minPrice) : "—"}</td>
                  <td className="px-2 py-1.5 text-center border-l border-slate-100">
                    <div className="flex items-center justify-center gap-1">
                      {u.isDefaultSales && <span className="text-[10px] px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded font-semibold">بيع</span>}
                      {u.isDefaultPurchase && <span className="text-[10px] px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-semibold">شراء</span>}
                      {editingUnitId === u.id && (
                        <Button size="sm" className="h-5 text-[10px] px-2 gap-0.5 bg-[#1e3a5f]"
                          onClick={() => { toggleUOM.mutate({ id: u.id, retailPrice: editRetail, wholesalePrice: editWholesale, minPrice: editMinPrice2 }); setEditingUnitId(null); }}>
                          <Save className="w-2.5 h-2.5" />حفظ
                        </Button>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 border-l border-slate-100" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Section IDs ──────────────────────────────────────────────────────────────
const SEC = {
  general:   "sec-general",
  units:     "sec-units",
  pricing:   "sec-pricing",
  inventory: "sec-inventory",
  suppliers: "sec-suppliers",
  notes:     "sec-notes",
} as const;

// ─── Section Card Wrapper ─────────────────────────────────────────────────────
function SectionCard({ id, icon: Icon, title, kbd, children, hc }: {
  id: string; icon: any; title: string; kbd: string; children: React.ReactNode; hc?: boolean;
}) {
  return (
    <div
      id={id}
      className="rounded-md overflow-hidden"
      style={{
        background: hc ? "#0f172a" : "#ffffff",
        border: `1px solid ${hc ? "#334155" : "#dde3ec"}`,
        marginBottom: 12,
      }}
    >
      {/* Section header */}
      <div style={{
        background: hc ? "#1e293b" : "#f8fafc",
        borderBottom: `1px solid ${hc ? "#334155" : "#dde3ec"}`,
        padding: "7px 14px",
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}>
        <Icon size={13} style={{ color: hc ? "#60a5fa" : "#1e3a5f" }} />
        <span style={{ fontWeight: 700, fontSize: 12.5, color: hc ? "#e2e8f0" : "#1e293b" }}>{title}</span>
        <kbd style={{
          marginRight: "auto",
          fontFamily: "monospace",
          fontSize: 10,
          background: hc ? "#0f172a" : "#e2e8f0",
          border: `1px solid ${hc ? "#334155" : "#cbd5e1"}`,
          borderRadius: 3,
          padding: "1px 5px",
          color: hc ? "#94a3b8" : "#64748b",
        }}>{kbd}</kbd>
      </div>
      <div style={{ padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

// ─── Field label ──────────────────────────────────────────────────────────────
function FL({ children, hc }: { children: React.ReactNode; hc?: boolean }) {
  return <div style={{ fontSize: 11, fontWeight: 600, color: hc ? "#94a3b8" : "#64748b", marginBottom: 3 }}>{children}</div>;
}

// ─── Styled input for the new design ─────────────────────────────────────────
function SI({ style, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { style?: React.CSSProperties }) {
  return (
    <input
      {...props}
      style={{
        width: "100%",
        height: 30,
        padding: "0 8px",
        fontSize: 12.5,
        border: "1px solid #cbd5e1",
        borderRadius: 4,
        background: props.disabled ? "#f1f5f9" : "#fff",
        color: props.disabled ? "#64748b" : "#1e293b",
        outline: "none",
        fontFamily: props.dir === "ltr" || (props as any).mono ? "monospace" : "inherit",
        ...style,
      }}
      onFocus={e => (e.currentTarget.style.borderColor = "#1e3a5f")}
      onBlur={e => (e.currentTarget.style.borderColor = "#cbd5e1")}
    />
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ItemEdit() {
  const params = useParams<{ id?: string }>();
  const [, navigate] = useLocation();
  const editingId = params.id ? Number(params.id) : null;
  const isNew = !editingId;
  const [hcMode] = useHcMode();

  const duplicateParams = useMemo(() => {
    if (!isNew) return null;
    try { return new URLSearchParams(window.location.search); } catch { return null; }
  }, [isNew]);

  const [screenMode, setScreenMode] = useState<ScreenMode>(isNew ? "create" : "view");
  const isViewMode  = screenMode === "view";
  const isEditMode  = screenMode === "edit";
  const isCreateMode = screenMode === "create";

  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [saveAndNew, setSaveAndNew] = useState(false);
  const [inlineUOMRows, setInlineUOMRows] = useState<InlineUOMRow[]>([]);
  const [showDirtyDialog, setShowDirtyDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"new" | "back" | null>(null);
  const [visitedSections, setVisitedSections] = useState<Set<string>>(new Set(["general", "pricing"]));

  // Units master
  const { data: unitsMasterData, refetch: refetchUnitsMaster } = trpc.products.getUnits.useQuery();
  const unitsMaster: Array<{ id: number; nameAr: string; code: string }> = (unitsMasterData as any) ?? [];
  const createUnitMaster = trpc.products.createUnit.useMutation({
    onSuccess: () => { refetchUnitsMaster(); toast.success("تمت إضافة الوحدة"); setShowAddUnitMaster(false); setNewUnitNameAr(""); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const [showAddUnitMaster, setShowAddUnitMaster] = useState(false);
  const [newUnitNameAr, setNewUnitNameAr] = useState("");

  // VAT Helper
  const [showVatHelper, setShowVatHelper] = useState(false);
  const [vatHelperGross, setVatHelperGross] = useState("");
  const [vatHelperTarget, setVatHelperTarget] = useState<"retail" | "wholesale" | "dist">("retail");

  // Form
  const { register, handleSubmit, reset, setValue, watch, formState: { errors, isDirty } } = useForm<ProductFormData>({
    defaultValues: {
      taxRate: 15, minStock: 0, trackInventory: true,
      costPrice: 0, retailPrice: 0, itemType: "stock", baseUnitName: "قطعة",
      pricingMode: "fixed", vatType: "STANDARD_15",
      allowBelowCost: false, maxDiscountPercent: 100,
      allowNegativeStockOverride: null, isActive: true,
    },
  });

  const itemType      = watch("itemType");
  const vatType       = watch("vatType");
  const retailPrice   = Number(watch("retailPrice") ?? 0);
  const wholesalePrice = watch("wholesalePrice") != null ? Number(watch("wholesalePrice")) : 0;
  const distPrice     = watch("distPrice") != null ? Number(watch("distPrice")) : 0;
  const costPrice     = Number(watch("costPrice") ?? 0);
  const baseUnitName  = watch("baseUnitName") || "قطعة";
  const taxRate       = Number(watch("taxRate") ?? 15);

  // Data queries
  const { data: productData } = trpc.products.getById.useQuery({ id: editingId! }, { enabled: !!editingId });
  const { data: categories }  = trpc.products.getCategories.useQuery();
  const { data: warehousesData } = trpc.products.getWarehouses.useQuery();
  const { data: suppliers }   = trpc.suppliers.list.useQuery({ page: 1, limit: 200 });
  const { data: glAccounts }  = trpc.products.getGLAccounts.useQuery(undefined, { enabled: visitedSections.has("inventory") });

  const suppliersList = (suppliers as any)?.items ?? (suppliers as any)?.data ?? [];
  const hasPostedTransaction = Boolean((productData as any)?.hasPostedTransaction);
  const stockByWarehouse: Array<{ warehouseId: number; warehouseName: string; quantity: number; avgCost: number }> =
    (productData as any)?.stock ?? [];

  // Load product
  useEffect(() => {
    if (productData && editingId) {
      reset({
        code: productData.code,
        sku: (productData as any).sku || "",
        barcode: (productData as any).barcode || "",
        nameAr: productData.nameAr,
        nameEn: productData.nameEn || "",
        itemType: ((productData as any).itemType || "stock") as ItemType,
        pricingMode: (productData as any).pricingMode || "fixed",
        baseUnitName: (productData as any).baseUnitName || "قطعة",
        defaultSupplierId: (productData as any).defaultSupplierId,
        categoryId: productData.categoryId ?? undefined,
        defaultWarehouseId: (productData as any).defaultWarehouseId ?? undefined,
        costPrice: Number(productData.costPrice),
        retailPrice: Number(productData.retailPrice),
        wholesalePrice: productData.wholesalePrice ? Number(productData.wholesalePrice) : undefined,
        distPrice: (productData as any).distPrice ? Number((productData as any).distPrice) : undefined,
        minPrice: productData.minPrice ? Number(productData.minPrice) : undefined,
        taxRate: Number(productData.taxRate),
        minStock: Number(productData.minStock),
        maxStock: productData.maxStock ? Number(productData.maxStock) : undefined,
        description: productData.description || "",
        notes: (productData as any).notes || "",
        trackInventory: Boolean(productData.trackInventory),
        isActive: Boolean(productData.isActive),
        vatType: (productData as any).vatType || "STANDARD_15",
        allowBelowCost: Boolean((productData as any).allowBelowCost),
        maxDiscountPercent: (productData as any).maxDiscountPercent ? Number((productData as any).maxDiscountPercent) : 100,
        allowNegativeStockOverride: (productData as any).allowNegativeStockOverride ?? null,
        inventoryAccountId: (productData as any).inventoryAccountId ?? null,
        cogsAccountId: (productData as any).cogsAccountId ?? null,
        revenueAccountId: (productData as any).revenueAccountId ?? null,
      });
    }
  }, [productData, editingId, reset]);

  // Duplicate prefill
  useEffect(() => {
    if (!duplicateParams || !duplicateParams.get("from")) return;
    const p = duplicateParams;
    reset(prev => ({
      ...prev,
      code: "", sku: "", barcode: "",
      nameAr: p.get("nameAr") || "",
      nameEn: p.get("nameEn") || "",
      description: p.get("description") || "",
      itemType: (p.get("itemType") || "stock") as ItemType,
      baseUnitName: p.get("baseUnitName") || "قطعة",
      costPrice: Number(p.get("costPrice") || 0),
      retailPrice: Number(p.get("retailPrice") || 0),
      wholesalePrice: Number(p.get("wholesalePrice") || 0) || undefined,
      taxRate: Number(p.get("taxRate") || 15),
      vatType: (p.get("vatType") || "STANDARD_15") as any,
      trackInventory: p.get("trackInventory") !== "false",
      minStock: Number(p.get("minStock") || 0),
      categoryId: p.get("categoryId") ? Number(p.get("categoryId")) : undefined,
      pricingMode: (p.get("pricingMode") || "fixed") as any,
    }));
    toast.info("تم نسخ بيانات الصنف — أدخل الكود والباركود للصنف الجديد");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // VAT auto-fill
  useEffect(() => {
    if (vatType === "STANDARD_15") setValue("taxRate", 15);
    else if (vatType === "ZERO_RATED") setValue("taxRate", 0);
    else if (vatType === "EXEMPT")     setValue("taxRate", 0);
    else if (vatType === "OUT_OF_SCOPE") setValue("taxRate", 0);
  }, [vatType, setValue]);

  // Auto-calc UOM prices forward
  useEffect(() => {
    if (retailPrice <= 0 && wholesalePrice <= 0) return;
    setInlineUOMRows(prev => prev.map(row => {
      const ratio = Number(row.conversionRatio) || 1;
      const updates: Partial<InlineUOMRow> = {};
      if (!row.retailOverridden && retailPrice > 0)     updates.retailPrice    = parseFloat((retailPrice    * ratio).toFixed(2));
      if (!row.wholesaleOverridden && wholesalePrice > 0) updates.wholesalePrice = parseFloat((wholesalePrice * ratio).toFixed(2));
      return Object.keys(updates).length > 0 ? { ...row, ...updates } : row;
    }));
  }, [retailPrice, wholesalePrice]);

  // Inventory section visibility → load GL accounts
  useEffect(() => {
    const el = document.getElementById(SEC.inventory);
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisitedSections(prev => { const s = new Set(prev); s.add("inventory"); return s; });
    }, { threshold: 0.1 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Error mapper
  const mapErrMsg = (msg: string): string => {
    if (/sku.*unique|unique.*sku/i.test(msg))       return "رمز SKU مستخدم بالفعل";
    if (/name.*required|required.*name/i.test(msg)) return "اسم الصنف مطلوب";
    if (/barcode.*unique|unique.*barcode/i.test(msg)) return "الباركود مستخدم في صنف آخر";
    if (/conversion.*ratio|ratio.*zero/i.test(msg)) return "معامل التحويل يجب أن يكون أكبر من صفر";
    if (/unauthorized|forbidden/i.test(msg))         return "غير مصرح بهذه العملية";
    if (/not found/i.test(msg))                      return "الصنف غير موجود";
    if (msg.length > 120)                            return "حدث خطأ أثناء الحفظ";
    return msg;
  };
  const friendlyError = (e: any): string => {
    const raw: string = e?.message ?? String(e);
    try {
      const parsed = JSON.parse(raw);
      const firstMsg = parsed?.[0]?.message || parsed?.message;
      if (firstMsg) return mapErrMsg(String(firstMsg));
    } catch { /* not JSON */ }
    return mapErrMsg(raw);
  };

  // Mutations
  const createMutation = trpc.products.create.useMutation({
    onSuccess: (data) => {
      const unitCount = (data as any).unitsCreated ?? 1;
      setInlineUOMRows([]);
      toast.success("تم إضافة الصنف" + (unitCount > 1 ? ` مع ${unitCount} وحدة قياس` : ""));
      if (saveAndNew) {
        reset({ taxRate: 15, minStock: 0, trackInventory: true, costPrice: 0, retailPrice: 0, itemType: "stock", baseUnitName: "قطعة", pricingMode: "fixed", vatType: "STANDARD_15", allowBelowCost: false, maxDiscountPercent: 100, isActive: true });
        setSaveAndNew(false);
      } else {
        navigate("/products");
      }
    },
    onError: (e) => toast.error(friendlyError(e)),
  });
  const updateMutation = trpc.products.update.useMutation({
    onSuccess: () => { toast.success("تم تحديث الصنف"); navigate("/products"); },
    onError: (e) => toast.error(friendlyError(e)),
  });

  const onSubmit = (data: ProductFormData) => {
    data.minPrice          = isNaN(Number(data.minPrice)) ? 0 : (Number(data.minPrice) || 0);
    data.maxStock          = isNaN(Number(data.maxStock)) ? undefined : (data.maxStock ?? undefined);
    data.retailPrice       = Number(data.retailPrice) || 0;
    data.wholesalePrice    = Number(data.wholesalePrice) || 0;
    data.costPrice         = Number(data.costPrice) || 0;
    data.taxRate           = Number(data.taxRate) || 0;
    data.minStock          = Number(data.minStock) || 0;
    data.maxDiscountPercent = Number(data.maxDiscountPercent) || 100;
    if (data.itemType === "service") data.trackInventory = false;
    if (data.itemType === "bundle")  data.trackInventory = false;

    const cleanStr = (v: any) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);
    let resolvedSku = cleanStr(data.sku);
    if (!resolvedSku) {
      const codeVal = (data.code ?? "").trim();
      resolvedSku = codeVal || (() => {
        const now = new Date();
        const pad = (n: number, l = 2) => String(n).padStart(l, "0");
        return [String(now.getFullYear()).slice(2), pad(now.getMonth()+1), pad(now.getDate()), pad(now.getHours()), pad(now.getMinutes()), String(Math.floor(Math.random()*900)+100)].join("");
      })();
      toast.info("تم تعيين SKU تلقائيًا", { duration: 2500 });
    }

    const cleanedData = { ...data, sku: resolvedSku, nameEn: cleanStr(data.nameEn) };
    if (editingId) {
      updateMutation.mutate({ id: editingId, ...cleanedData });
    } else {
      const validUnits = inlineUOMRows
        .filter(r => r.unitName.trim() && r.conversionRatio > 0)
        .map(r => ({ unitName: r.unitName.trim(), conversionRatio: r.conversionRatio, barcode: r.barcode.trim() || undefined, retailPrice: r.retailPrice, wholesalePrice: r.wholesalePrice, minPrice: r.minPrice, isDefaultSales: r.isDefaultSales, isDefaultPurchase: r.isDefaultPurchase }));
      const names = [data.baseUnitName.toLowerCase(), ...validUnits.map(u => u.unitName.toLowerCase())];
      if (new Set(names).size !== names.length) { toast.error("لا يمكن تكرار اسم الوحدة"); return; }
      createMutation.mutate({ ...data, units: validUnits });
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  const guardedNavigate = useCallback((path: string) => {
    if (isViewMode) { navigate(path); return; }
    if (isDirty) { setPendingAction(path === "/products" ? "back" : "new"); setShowDirtyDialog(true); }
    else { navigate(path); }
  }, [isViewMode, isDirty, navigate]);

  const confirmDirtyAction = useCallback(() => {
    setShowDirtyDialog(false);
    if (pendingAction === "back") navigate("/products");
    else if (pendingAction === "new") navigate("/items/new");
    setPendingAction(null);
  }, [pendingAction, navigate]);

  useKeyboardShortcuts({
    scope: "ITEM_FORM",
    mode: screenMode,
    isDirty,
    confirmDiscardChanges: (onConfirm) => { setPendingAction("new"); setShowDirtyDialog(true); (window as any).__pendingDirtyConfirm = onConfirm; },
    toast: (msg: string) => toast.info(msg),
    onNew:  () => navigate("/items/new"),
    onEdit: () => setScreenMode("edit"),
    onSave: () => handleSubmit(onSubmit)(),
    onBack: () => { if (isEditMode && !isDirty) setScreenMode("view"); else navigate("/products"); },
  });

  const handleDuplicate = () => {
    if (!editingId || !productData) return;
    const pd = productData as any;
    const p = new URLSearchParams({ from: String(editingId), nameAr: pd.nameAr ?? "", nameEn: pd.nameEn ?? "", description: pd.description ?? "", itemType: pd.itemType ?? "stock", baseUnitName: pd.baseUnitName ?? "", costPrice: String(pd.costPrice ?? 0), retailPrice: String(pd.retailPrice ?? 0), wholesalePrice: String(pd.wholesalePrice ?? 0), taxRate: String(pd.taxRate ?? 15), vatType: pd.vatType ?? "STANDARD_15", trackInventory: String(pd.trackInventory ?? true), minStock: String(pd.minStock ?? 0), categoryId: pd.categoryId ? String(pd.categoryId) : "", pricingMode: pd.pricingMode ?? "fixed" });
    navigate(`/items/new?${p.toString()}`);
    toast.info("تم نسخ بيانات الصنف — أدخل الكود والباركود للصنف الجديد");
  };

  // Inline UOM helpers
  const addInlineUOMRow = () => setInlineUOMRows(prev => [...prev, { _id: crypto.randomUUID(), unitName: "", conversionRatio: 0, ratioInput: "", directionMode: "big", barcode: "", retailPrice: 0, wholesalePrice: 0, minPrice: 0, isDefaultSales: false, isDefaultPurchase: false, retailOverridden: false, wholesaleOverridden: false, isCalcSource: false }]);
  const updateInlineUOMRow = (id: string, patch: Partial<InlineUOMRow>) => setInlineUOMRows(prev => prev.map(r => r._id === id ? { ...r, ...patch } : r));
  const removeInlineUOMRow = (id: string) => setInlineUOMRows(prev => prev.filter(r => r._id !== id));

  // Section errors
  const sectionErrors = useMemo(() => ({
    general:   [errors.code, errors.nameAr, errors.baseUnitName].filter(Boolean).length,
    pricing:   [errors.retailPrice].filter(Boolean).length,
    units: 0, inventory: 0, suppliers: 0, notes: 0,
  }), [errors]);

  const sections: SectionDef[] = useMemo(() => [
    { id: SEC.general,   label: "البيانات الأساسية",  icon: Package,   errorCount: sectionErrors.general },
    { id: SEC.units,     label: "وحدات القياس",        icon: Layers,    errorCount: sectionErrors.units },
    { id: SEC.pricing,   label: "التسعير والضريبة",    icon: DollarSign, errorCount: sectionErrors.pricing },
    { id: SEC.inventory, label: "المخزون والمحاسبة",   icon: Warehouse, errorCount: sectionErrors.inventory },
    { id: SEC.suppliers, label: "الموردون",            icon: UserPlus,  errorCount: sectionErrors.suppliers },
    { id: SEC.notes,     label: "ملاحظات",             icon: FileText,  errorCount: sectionErrors.notes },
  ], [sectionErrors]);

  const margin = costPrice > 0 && retailPrice > 0 ? ((retailPrice - costPrice) / retailPrice * 100).toFixed(1) : null;
  const vatGross = vatHelperGross ? parseFloat(vatHelperGross) : 0;
  const vatNet   = vatGross > 0 ? parseFloat((vatGross / (1 + taxRate / 100)).toFixed(2)) : 0;
  const vatTax   = vatGross > 0 ? parseFloat((vatGross - vatNet).toFixed(2)) : 0;

  // ─── Shared styles ───────────────────────────────────────────────────────────
  const bg   = hcMode ? "#0f172a" : "#f0f2f5";
  const navBg = hcMode ? "#0a1628" : "#1e3a5f";
  const inputStyle = (locked?: boolean): React.CSSProperties => ({
    width: "100%", height: 30, padding: "0 8px", fontSize: 12.5,
    border: `1px solid ${hcMode ? "#334155" : locked ? "#e2e8f0" : "#cbd5e1"}`,
    borderRadius: 4,
    background: locked ? (hcMode ? "#1e293b" : "#f1f5f9") : (hcMode ? "#1e293b" : "#fff"),
    color: locked ? (hcMode ? "#64748b" : "#64748b") : (hcMode ? "#e2e8f0" : "#1e293b"),
    outline: "none",
  });
  const labelStyle: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: hcMode ? "#94a3b8" : "#64748b", marginBottom: 3 };
  const selectStyle: React.CSSProperties = { width: "100%", height: 30, fontSize: 12.5, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, padding: "0 8px", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" };

  return (
    <ERPLayout title="إدارة الأصناف">
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', 'Segoe UI', sans-serif", fontSize: 13, background: bg, minHeight: "100vh" }}>

        {/* ── Dirty Dialog ── */}
        <AlertDialog open={showDirtyDialog} onOpenChange={setShowDirtyDialog}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>تغييرات غير محفوظة</AlertDialogTitle>
              <AlertDialogDescription>سيتم فقدان التغييرات، هل تريد المتابعة؟</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={confirmDirtyAction} className="bg-destructive hover:bg-destructive/90">متابعة بدون حفظ</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Action Bar ── */}
        <div style={{ background: navBg, borderBottom: `2px solid ${hcMode ? "#1e3a5f" : "#0d2240"}`, padding: "0 16px", height: 44, display: "flex", alignItems: "center", gap: 12, position: "sticky", top: 0, zIndex: 100 }}>
          <button
            onClick={() => guardedNavigate("/products")}
            style={{ display: "flex", alignItems: "center", gap: 6, color: "#a8c4e0", fontSize: 12, background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 4 }}
          >
            <ArrowRight size={13} />رجوع
          </button>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>
              {isCreateMode ? "صنف جديد" : (productData as any)?.nameAr || "..."}
            </span>
            {editingId && productData && (
              <span style={{ fontSize: 11, fontFamily: "monospace", color: "#6b9bc8", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 6px" }}>
                {(productData as any).code}
              </span>
            )}
            {isDirty && !isViewMode && (
              <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#f59e0b", background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 10, padding: "2px 8px" }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f59e0b", display: "inline-block" }} />
                تغييرات غير محفوظة
              </span>
            )}
          </div>
          <div style={{ flex: 1 }} />
          {/* Keyboard hints */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#6b9bc8", fontSize: 11 }}>
            {([["F2","جديد"], isViewMode ? ["F3","تعديل"] : ["F8","حفظ"], ["Esc","رجوع"]] as [string,string][]).map(([k,l]) => (
              <span key={k} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <kbd style={{ background: "#162d4a", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 5px", fontFamily: "monospace", fontSize: 10 }}>{k}</kbd>
                <span>{l}</span>
              </span>
            ))}
          </div>
          <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
          {/* Action buttons */}
          {isViewMode ? (
            <>
              <button onClick={handleDuplicate} style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
                <Copy size={12} />نسخ
              </button>
              <button onClick={() => setScreenMode("edit")} style={{ display: "flex", alignItems: "center", gap: 6, color: "#fff", fontSize: 12, background: "#1565a0", border: "none", cursor: "pointer", padding: "6px 14px", borderRadius: 4, fontWeight: 600 }}>
                تعديل (F3)
              </button>
            </>
          ) : (
            <>
              <button onClick={() => guardedNavigate("/products")} style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
                <X size={12} />إلغاء
              </button>
              {isCreateMode && (
                <button onClick={() => { setSaveAndNew(true); handleSubmit(onSubmit)(); }} disabled={isPending} style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
                  <RefreshCw size={12} />حفظ وجديد
                </button>
              )}
              <button onClick={handleSubmit(onSubmit)} disabled={isPending} style={{ display: "flex", alignItems: "center", gap: 6, color: "#fff", fontSize: 12, background: hcMode ? "#eab308" : "#1565a0", border: "none", cursor: "pointer", padding: "6px 16px", borderRadius: 4, fontWeight: 700, opacity: isPending ? 0.7 : 1 }}>
                <Save size={13} />{isCreateMode ? "إضافة (F8)" : "حفظ (F8)"}
              </button>
            </>
          )}
        </div>

        {/* ── Locked Banner ── */}
        {hasPostedTransaction && (
          <div style={{ background: "#fef3c7", borderBottom: "1px solid #f59e0b", padding: "5px 16px", display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#92400e" }}>
            <AlertTriangle size={13} />
            <strong>حقول مقفلة</strong> — تم ترحيل فواتير لهذا الصنف: الكود · نوع الصنف · الوحدة الأساسية
          </div>
        )}

        {/* ── Body: nav + content ── */}
        <div style={{ display: "flex" }}>

          {/* ── Section Nav ── */}
          <div style={{ width: 192, background: hcMode ? "#0f172a" : "#fff", borderLeft: `1px solid ${hcMode ? "#1e293b" : "#dde3ec"}`, flexShrink: 0, paddingTop: 8, position: "sticky", top: 44, height: "calc(100vh - 44px)", overflowY: "auto" }}>
            <div style={{ padding: "8px 12px 6px", fontSize: 10, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.08em", textTransform: "uppercase" }}>أقسام البيانات</div>
            <SectionNav sections={sections} />
            {/* Alt+N shortcuts hint */}
            <div style={{ margin: "12px 12px 0", padding: "8px 10px", background: hcMode ? "#1e293b" : "#f8fafc", border: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, borderRadius: 5 }}>
              <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 4, fontWeight: 600 }}>اختصارات التنقل</div>
              {sections.map((s, i) => (
                <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10, color: "#64748b", padding: "1.5px 0" }}>
                  <kbd style={{ fontFamily: "monospace", fontSize: 9, background: hcMode ? "#0f172a" : "#e2e8f0", borderRadius: 2, padding: "0 3px" }}>Alt+{i+1}</kbd>
                  <span>{s.label.split(" ")[0]}</span>
                </div>
              ))}
            </div>
          </div>

          {/* ── Scrollable Content ── */}
          <div style={{ flex: 1, padding: "16px 20px 40px", overflowY: "auto" }}>

            {/* ══════════════════════════════════════════════════════════════
                §1  البيانات الأساسية
            ══════════════════════════════════════════════════════════════ */}
            <SectionCard id={SEC.general} icon={Package} title="البيانات الأساسية" kbd="Alt+1" hc={hcMode}>
              {/* Row 1: code | nameAr | nameEn */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1.5fr", gap: 10, marginBottom: 10 }}>
                <div>
                  <div style={labelStyle}>كود الصنف *</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <input {...register("code", { required: "مطلوب" })} placeholder="PRD-001" dir="ltr" disabled={hasPostedTransaction}
                      style={{ ...inputStyle(hasPostedTransaction), fontFamily: "monospace" }} />
                    {hasPostedTransaction && <Lock size={11} style={{ color: "#94a3b8", flexShrink: 0 }} />}
                  </div>
                  {errors.code && <div style={{ fontSize: 10, color: "#ef4444", marginTop: 2 }}>{errors.code.message}</div>}
                </div>
                <div>
                  <div style={labelStyle}>الاسم بالعربية *</div>
                  <input {...register("nameAr", { required: "مطلوب" })} placeholder="اسم الصنف" style={inputStyle()} autoFocus />
                  {errors.nameAr && <div style={{ fontSize: 10, color: "#ef4444", marginTop: 2 }}>{errors.nameAr.message}</div>}
                </div>
                <div>
                  <div style={labelStyle}>الاسم بالإنجليزية</div>
                  <input {...register("nameEn")} placeholder="Item name in English" dir="ltr" style={{ ...inputStyle(), fontFamily: "monospace" }} />
                </div>
              </div>

              {/* Row 2: type | baseUnit | category | warehouse */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 10 }}>
                <div>
                  <div style={labelStyle}>نوع الصنف</div>
                  <div style={{ display: "flex", gap: 4, marginTop: 3 }}>
                    {(["stock", "service", "bundle"] as ItemType[]).map(t => {
                      const labels: Record<ItemType,string> = { stock: "مخزون", service: "خدمة", bundle: "باقة" };
                      const active = itemType === t;
                      return (
                        <button key={t} type="button" disabled={hasPostedTransaction && !!editingId}
                          onClick={() => { setValue("itemType", t); if (t === "service") setValue("trackInventory", false); }}
                          style={{ flex: 1, height: 28, fontSize: 11, border: `1px solid ${active ? "#1e3a5f" : "#dde3ec"}`, borderRadius: 4, background: active ? "#eff6ff" : (hcMode ? "#1e293b" : "#fff"), color: active ? "#1e3a5f" : "#64748b", cursor: "pointer", fontWeight: active ? 700 : 400 }}>
                          {labels[t]}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div style={labelStyle}>الوحدة الأساسية *</div>
                  {editingId ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input value={baseUnitName} disabled style={{ ...inputStyle(true), fontWeight: 600 }} />
                      <Lock size={11} style={{ color: "#94a3b8", flexShrink: 0 }} />
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: 4 }}>
                      <select value={baseUnitName} onChange={e => setValue("baseUnitName", e.target.value, { shouldDirty: true })} style={{ ...selectStyle, flex: 1 }}>
                        {unitsMaster.map((u: any) => <option key={u.id} value={u.nameAr}>{u.nameAr}</option>)}
                      </select>
                      <button type="button" onClick={() => setShowAddUnitMaster(true)} style={{ width: 30, height: 30, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, background: hcMode ? "#1e293b" : "#f8fafc", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748b" }}>
                        <Plus size={12} />
                      </button>
                    </div>
                  )}
                  <input type="hidden" {...register("baseUnitName", { required: "مطلوب" })} />
                  {errors.baseUnitName && <div style={{ fontSize: 10, color: "#ef4444", marginTop: 2 }}>{errors.baseUnitName.message}</div>}
                  {showAddUnitMaster && (
                    <div style={{ marginTop: 6, padding: 8, border: "1px solid #bfdbfe", background: "#eff6ff", borderRadius: 4 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#1e3a5f", marginBottom: 4 }}>إضافة وحدة جديدة</div>
                      <input value={newUnitNameAr} onChange={e => setNewUnitNameAr(e.target.value)} placeholder="مثال: كرتون" style={{ ...inputStyle(), marginBottom: 6 }} onKeyDown={e => { if (e.key === "Enter" && newUnitNameAr.trim()) createUnitMaster.mutate({ nameAr: newUnitNameAr.trim() }); }} />
                      <div style={{ display: "flex", gap: 4 }}>
                        <button type="button" disabled={!newUnitNameAr.trim()} onClick={() => createUnitMaster.mutate({ nameAr: newUnitNameAr.trim() })} style={{ height: 26, padding: "0 10px", fontSize: 11, background: "#1e3a5f", color: "#fff", border: "none", borderRadius: 3, cursor: "pointer" }}>إضافة</button>
                        <button type="button" onClick={() => { setShowAddUnitMaster(false); setNewUnitNameAr(""); }} style={{ height: 26, padding: "0 10px", fontSize: 11, background: "#f1f5f9", color: "#64748b", border: "1px solid #cbd5e1", borderRadius: 3, cursor: "pointer" }}>إلغاء</button>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <div style={labelStyle}>التصنيف</div>
                  <select value={watch("categoryId") ? String(watch("categoryId")) : "none"}
                    onChange={e => setValue("categoryId", e.target.value !== "none" ? Number(e.target.value) : undefined)}
                    disabled={hasPostedTransaction} style={selectStyle}>
                    <option value="none">بدون تصنيف</option>
                    {(categories ?? []).map((c: any) => <option key={c.id} value={String(c.id)}>{c.nameAr}</option>)}
                  </select>
                </div>
                <div>
                  <div style={labelStyle}>المستودع الافتراضي</div>
                  <select value={watch("defaultWarehouseId") ? String(watch("defaultWarehouseId")) : "none"}
                    onChange={e => setValue("defaultWarehouseId", e.target.value !== "none" ? Number(e.target.value) : undefined)}
                    style={selectStyle}>
                    <option value="none">بدون تحديد</option>
                    {(warehousesData ?? []).map((w: any) => <option key={w.id} value={String(w.id)}>{w.nameAr}</option>)}
                  </select>
                </div>
              </div>

              {/* Row 3: SKU | barcode | active */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 10, alignItems: "end", marginBottom: 10 }}>
                <div>
                  <div style={labelStyle}>SKU (رمز المخزون)</div>
                  <input {...register("sku")} placeholder="SKU-001" dir="ltr" style={{ ...inputStyle(), fontFamily: "monospace" }} />
                </div>
                <div>
                  <div style={labelStyle}>الباركود</div>
                  <input {...register("barcode")} placeholder="6291234567890" dir="ltr" style={{ ...inputStyle(), fontFamily: "monospace" }} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 1 }}>
                  <Switch checked={watch("isActive")} onCheckedChange={v => setValue("isActive", v)} id="isActive" />
                  <label htmlFor="isActive" style={{ fontSize: 12.5, cursor: "pointer", color: hcMode ? "#e2e8f0" : "#1e293b", fontWeight: 600 }}>نشط</label>
                </div>
              </div>

              {/* Description */}
              <div>
                <div style={labelStyle}>الوصف (اختياري)</div>
                <textarea {...register("description")} placeholder="وصف الصنف..." rows={2}
                  style={{ width: "100%", padding: "6px 8px", fontSize: 12.5, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, resize: "vertical", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b", lineHeight: 1.6 }} />
              </div>
            </SectionCard>

            {/* ══════════════════════════════════════════════════════════════
                §2  وحدات القياس
            ══════════════════════════════════════════════════════════════ */}
            <SectionCard id={SEC.units} icon={Layers} title="وحدات القياس والباركود" kbd="Alt+2" hc={hcMode}>
              {itemType === "service" ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 5, fontSize: 12.5, color: "#1e40af" }}>
                  <Info size={14} />الخدمات لا تستخدم وحدات قياس للمخزون
                </div>
              ) : editingId ? (
                <UOMManager productId={editingId} baseUnitName={baseUnitName} itemType={itemType} isViewMode={isViewMode} />
              ) : (
                /* ── Inline UOM table for NEW items ── */
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#64748b" }}>
                      <ShieldCheck size={13} style={{ color: "#22c55e" }} />
                      جميع الحركات تُخزَّن بالوحدة الأساسية ({baseUnitName})
                    </span>
                    <button type="button" onClick={addInlineUOMRow}
                      style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#1e3a5f", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 4, padding: "4px 10px", cursor: "pointer", fontWeight: 600 }}>
                      <Plus size={12} />إضافة وحدة
                    </button>
                  </div>

                  <div style={{ overflowX: "auto", borderRadius: 5, border: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>

                    {/* ── Legend strip ── */}
                    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "6px 10px", background: hcMode ? "#172033" : "#f0f7ff", borderBottom: `1px solid ${hcMode ? "#2d5a8e" : "#bfdbfe"}`, fontSize: 10.5, flexWrap: "wrap" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#2563eb", fontWeight: 700 }}>
                        ★ الوحدة المرجعية
                      </span>
                      <span style={{ color: "#94a3b8" }}>|</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#64748b" }}>
                        🔗 الوحدات المشتقة — تكلفتها تُحسب تلقائياً من الوحدة الأساسية
                      </span>
                      <span style={{ color: "#94a3b8" }}>|</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#64748b" }}>
                        <span style={{ width: 28, height: 10, background: "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 2px,#e8ecf2 2px,#e8ecf2 4px)", border: "1px dashed #94a3b8", borderRadius: 2, display: "inline-block" }} />
                        حقل محسوب (للقراءة)
                      </span>
                      <span style={{ color: "#94a3b8" }}>|</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#d97706" }}>
                        <span style={{ width: 20, height: 10, background: "#fffbeb", border: "1.5px solid #f59e0b", borderRadius: 2, display: "inline-block" }} />
                        سعر مُعدَّل يدوياً
                      </span>
                    </div>

                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: hcMode ? "#1e293b" : "#f1f5f9", borderBottom: `2px solid ${hcMode ? "#334155" : "#dde3ec"}` }}>
                          {["الوحدة", "افتراضي بيع", "افتراضي شراء", "معامل التحويل", "تكلفة محسوبة 🔒", "سعر التجزئة", "سعر الجملة", "الحد الأدنى", "باركود", ""].map((h, i) => (
                            <th key={i} style={{ padding: "7px 8px", textAlign: "right", fontSize: 10.5, fontWeight: 700, color: hcMode ? "#94a3b8" : "#475569", whiteSpace: "nowrap", borderLeft: i > 0 ? `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` : undefined, background: h.includes("🔒") ? (hcMode ? "#172033" : "#f8fafc") : undefined }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {/* Base unit row — REFERENCE ROW */}
                        <tr style={{ background: hcMode ? "linear-gradient(90deg,#172033,#1e293b)" : "linear-gradient(90deg,#f0f7ff,#fafcff)", borderBottom: `1px solid ${hcMode ? "#2d5a8e" : "#bfdbfe"}`, borderRight: "3px solid #2563eb" }}>
                          <td style={{ padding: "6px 8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 9px", background: hcMode ? "#1e3a5f" : "linear-gradient(135deg,#1e3a5f,#2563eb)", border: `1px solid ${hcMode ? "#2d5a8e" : "#1e40af"}`, borderRadius: 3, fontSize: 11.5, color: "#fff", fontWeight: 700 }}>
                                ★ {baseUnitName}
                              </span>
                              <span style={{ fontSize: 9.5, color: "#2563eb", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "1px 6px", fontWeight: 600 }}>مرجعية</span>
                            </div>
                          </td>
                          <td style={{ padding: "6px 8px", textAlign: "center", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <input type="radio" name="defSales" defaultChecked style={{ accentColor: "#1e3a5f", width: 14, height: 14 }} />
                          </td>
                          <td style={{ padding: "6px 8px", textAlign: "center", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <input type="radio" name="defPurchase" defaultChecked style={{ accentColor: "#059669", width: 14, height: 14 }} />
                          </td>
                          <td style={{ padding: "6px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <span style={{ fontFamily: "monospace", fontSize: 12, color: "#94a3b8", fontWeight: 700 }}>1.000</span>
                          </td>
                          <td style={{ padding: "6px 8px", background: hcMode ? "#172033" : "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 3px,#e8ecf2 3px,#e8ecf2 6px)", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <span style={{ display: "flex", alignItems: "center", gap: 4, fontFamily: "monospace", fontSize: 12, color: "#94a3b8" }}>
                              <Lock size={11} />{costPrice > 0 ? formatCurrency(costPrice) : "—"}
                            </span>
                          </td>
                          <td style={{ padding: "6px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <span style={{ fontFamily: "monospace", fontSize: 12, color: "#ea580c", fontWeight: 600 }}>{retailPrice > 0 ? formatCurrency(retailPrice) : "—"}</span>
                          </td>
                          <td style={{ padding: "6px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <span style={{ fontFamily: "monospace", fontSize: 12, color: "#64748b" }}>{wholesalePrice > 0 ? formatCurrency(wholesalePrice) : "—"}</span>
                          </td>
                          <td style={{ padding: "6px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>—</td>
                          <td style={{ padding: "6px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                            <input {...register("barcode")} dir="ltr" placeholder="باركود" style={{ width: 80, height: 26, padding: "0 6px", fontSize: 11, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, fontFamily: "monospace", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }} />
                          </td>
                          <td style={{ padding: "6px 8px" }} />
                        </tr>

                        {/* Additional UOM rows */}
                        {inlineUOMRows.map((row) => {
                          const suggestedCost    = costPrice > 0    ? parseFloat((costPrice    * row.conversionRatio).toFixed(2)) : 0;
                          const suggestedRetail  = retailPrice > 0  ? parseFloat((retailPrice  * row.conversionRatio).toFixed(2)) : 0;
                          const suggestedWholesale = wholesalePrice > 0 ? parseFloat((wholesalePrice * row.conversionRatio).toFixed(2)) : 0;
                          const effectiveRetail  = row.retailOverridden  ? row.retailPrice    : suggestedRetail;
                          const effectiveWholesale = row.wholesaleOverridden ? row.wholesalePrice : suggestedWholesale;
                          const parsed = parseRatioInput(row.ratioInput, row.directionMode);
                          // Helper text: "1 كرتون = 24 قطعة"
                          const helperRelation = row.unitName && row.conversionRatio > 0
                            ? `1 ${row.unitName} = ${row.conversionRatio % 1 === 0 ? row.conversionRatio : row.conversionRatio.toFixed(4)} ${baseUnitName}`
                            : null;

                          return (
                            <React.Fragment key={row._id}>
                            <tr style={{ borderBottom: helperRelation ? "none" : `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, background: hcMode ? "#1e293b" : "#fff" }}>
                              <td style={{ padding: "5px 8px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                  <select value={row.unitName || "none"}
                                    onChange={e => { if (e.target.value !== "none") updateInlineUOMRow(row._id, { unitName: e.target.value }); }}
                                    style={{ height: 26, fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, padding: "0 6px", background: hcMode ? "#0f172a" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}>
                                    <option value="none">اختر...</option>
                                    {unitsMaster.filter((u: any) => u.nameAr !== baseUnitName).map((u: any) => (
                                      <option key={u.id} value={u.nameAr}>{u.nameAr}</option>
                                    ))}
                                  </select>
                                  <button type="button" onClick={() => setShowAddUnitMaster(true)} title="إضافة وحدة جديدة"
                                    style={{ width: 24, height: 26, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, background: hcMode ? "#0f172a" : "#f8fafc", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748b" }}>
                                    <Plus size={11} />
                                  </button>
                                </div>
                              </td>
                              <td style={{ padding: "5px 8px", textAlign: "center", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <input type="radio" name="defSales" checked={row.isDefaultSales}
                                  onChange={e => { if (e.target.checked) setInlineUOMRows(prev => prev.map(r => ({ ...r, isDefaultSales: r._id === row._id }))); }}
                                  style={{ accentColor: "#1e3a5f", width: 14, height: 14, cursor: "pointer" }} />
                              </td>
                              <td style={{ padding: "5px 8px", textAlign: "center", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <input type="radio" name="defPurchase" checked={row.isDefaultPurchase}
                                  onChange={e => { if (e.target.checked) setInlineUOMRows(prev => prev.map(r => ({ ...r, isDefaultPurchase: r._id === row._id }))); }}
                                  style={{ accentColor: "#059669", width: 14, height: 14, cursor: "pointer" }} />
                              </td>
                              <td style={{ padding: "5px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                    <button type="button"
                                      onClick={() => {
                                        const newDir = row.directionMode === "big" ? "small" : "big";
                                        const reParsed = parseRatioInput(row.ratioInput, newDir);
                                        updateInlineUOMRow(row._id, { directionMode: newDir, conversionRatio: reParsed.error ? row.conversionRatio : reParsed.value, retailOverridden: false, wholesaleOverridden: false });
                                      }}
                                      style={{ width: 22, height: 26, border: `1px solid ${hcMode ? "#334155" : "#dde3ec"}`, borderRadius: 3, background: hcMode ? "#0f172a" : "#f1f5f9", cursor: "pointer", fontSize: 12, fontFamily: "monospace", color: "#64748b", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                      {row.directionMode === "big" ? "×" : "÷"}
                                    </button>
                                    <input type="text" value={row.ratioInput} dir="ltr" placeholder="24"
                                      onChange={e => {
                                        const raw = e.target.value;
                                        const result = parseRatioInput(raw, row.directionMode);
                                        updateInlineUOMRow(row._id, { ratioInput: raw, conversionRatio: result.error ? 0 : result.value, retailOverridden: false, wholesaleOverridden: false });
                                      }}
                                      style={{ width: 52, height: 26, padding: "0 6px", fontSize: 12, border: `1px solid ${parsed.error && row.ratioInput ? "#ef4444" : (hcMode ? "#334155" : "#cbd5e1")}`, borderRadius: 3, fontFamily: "monospace", textAlign: "center", background: hcMode ? "#0f172a" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }} />
                                    <span style={{ fontSize: 10, color: "#94a3b8" }}>{baseUnitName}</span>
                                  </div>
                                  {parsed.error && row.ratioInput && <div style={{ fontSize: 9, color: "#ef4444", marginTop: 1 }}>{parsed.error}</div>}
                                  {!parsed.error && row.conversionRatio > 0 && (
                                    <div style={{ fontSize: 9, color: "#94a3b8", marginTop: 1 }}>{formatRatioHelper(row.conversionRatio, row.directionMode, baseUnitName, row.unitName || "وحدة")}</div>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: "5px 8px", background: hcMode ? "#172033" : "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 3px,#e8ecf2 3px,#e8ecf2 6px)", border: `1px solid ${hcMode ? "#2d4a6e" : "#94a3b8"}`, borderStyle: "dashed", borderRadius: 3, margin: 4 }}>
                                <span style={{ display: "flex", alignItems: "center", gap: 3, fontFamily: "monospace", fontSize: 12, color: "#64748b" }}>
                                  <Lock size={11} />{suggestedCost > 0 ? formatCurrency(suggestedCost) : "—"}
                                </span>
                              </td>
                              <td style={{ padding: "5px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                                  <input type="number" min="0" step="0.01"
                                    value={row.retailOverridden ? row.retailPrice : (suggestedRetail || 0)}
                                    onChange={e => {
                                      const v = parseFloat(e.target.value) || 0;
                                      setInlineUOMRows(prev => prev.map(r => r._id === row._id ? { ...r, retailPrice: v, retailOverridden: true, isCalcSource: true } : { ...r, isCalcSource: false }));
                                    }}
                                    dir="ltr"
                                    style={{ width: 64, height: 26, padding: "0 5px", fontSize: 12, border: `1px solid ${!row.retailOverridden && suggestedRetail > 0 ? "#93c5fd" : (hcMode ? "#334155" : "#cbd5e1")}`, borderRadius: 3, fontFamily: "monospace", background: !row.retailOverridden && suggestedRetail > 0 ? "#eff6ff" : (hcMode ? "#1e293b" : "#fff"), color: !row.retailOverridden && suggestedRetail > 0 ? "#1d4ed8" : (hcMode ? "#e2e8f0" : "#1e293b") }}
                                  />
                                  {row.retailOverridden && suggestedRetail > 0 && (
                                    <button type="button" onClick={() => updateInlineUOMRow(row._id, { retailPrice: suggestedRetail, retailOverridden: false })} style={{ color: "#94a3b8", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                                      <RefreshCw size={11} />
                                    </button>
                                  )}
                                </div>
                                {!row.retailOverridden && suggestedRetail > 0 && <div style={{ fontSize: 9, color: "#93c5fd", marginTop: 1 }}>تلقائي</div>}
                              </td>
                              <td style={{ padding: "5px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <input type="number" min="0" step="0.01"
                                  value={row.wholesaleOverridden ? row.wholesalePrice : (suggestedWholesale || 0)}
                                  onChange={e => {
                                    const v = parseFloat(e.target.value) || 0;
                                    setInlineUOMRows(prev => prev.map(r => r._id === row._id ? { ...r, wholesalePrice: v, wholesaleOverridden: true } : r));
                                  }}
                                  dir="ltr"
                                  style={{ width: 64, height: 26, padding: "0 5px", fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, fontFamily: "monospace", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}
                                />
                              </td>
                              <td style={{ padding: "5px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <input type="number" min="0" step="0.01" value={row.minPrice || 0} onChange={e => updateInlineUOMRow(row._id, { minPrice: parseFloat(e.target.value) || 0 })} dir="ltr"
                                  style={{ width: 56, height: 26, padding: "0 5px", fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, fontFamily: "monospace", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}
                                />
                              </td>
                              <td style={{ padding: "5px 8px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>
                                <input type="text" value={row.barcode} onChange={e => updateInlineUOMRow(row._id, { barcode: e.target.value })} dir="ltr" placeholder="باركود"
                                  style={{ width: 80, height: 26, padding: "0 5px", fontSize: 11, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, fontFamily: "monospace", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}
                                />
                              </td>
                              <td style={{ padding: "5px 8px", textAlign: "center" }}>
                                <button type="button" onClick={() => removeInlineUOMRow(row._id)}
                                  style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "#fee2e2", border: "none", borderRadius: 3, cursor: "pointer", color: "#ef4444" }}>
                                  <X size={11} />
                                </button>
                              </td>
                            </tr>

                            {/* ── Helper text row: "1 كرتون = 24 قطعة" ── */}
                            {helperRelation && (
                              <tr style={{ borderBottom: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, background: hcMode ? "#172033" : "#f8fbff" }}>
                                <td colSpan={10} style={{ padding: "3px 10px 4px" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                    {/* Relation pill */}
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, color: hcMode ? "#60a5fa" : "#2563eb", background: hcMode ? "#1e3a5f" : "#eff6ff", border: `1px solid ${hcMode ? "#2d5a8e" : "#bfdbfe"}`, borderRadius: 10, padding: "1px 8px", fontWeight: 600 }}>
                                      🔗 {helperRelation}
                                    </span>
                                    {/* Cost derivation */}
                                    {suggestedCost > 0 && (
                                      <span style={{ fontSize: 10, color: "#64748b", display: "flex", alignItems: "center", gap: 3 }}>
                                        <span style={{ color: "#94a3b8" }}>التكلفة:</span>
                                        <span style={{ fontFamily: "monospace" }}>{formatCurrency(costPrice)}</span>
                                        <span style={{ color: "#94a3b8" }}>×</span>
                                        <span style={{ fontFamily: "monospace" }}>{row.conversionRatio}</span>
                                        <span style={{ color: "#94a3b8" }}>=</span>
                                        <span style={{ fontFamily: "monospace", fontWeight: 700, color: hcMode ? "#94a3b8" : "#475569" }}>{formatCurrency(suggestedCost)}</span>
                                        <Lock size={10} style={{ color: "#94a3b8" }} />
                                      </span>
                                    )}
                                    {/* Retail derivation */}
                                    {suggestedRetail > 0 && (
                                      <span style={{ fontSize: 10, color: "#64748b", display: "flex", alignItems: "center", gap: 3 }}>
                                        <span style={{ color: "#94a3b8" }}>تجزئة تلقائي:</span>
                                        <span style={{ fontFamily: "monospace" }}>{formatCurrency(retailPrice)} × {row.conversionRatio} =</span>
                                        <span style={{ fontFamily: "monospace", fontWeight: 700, color: row.retailOverridden ? "#f59e0b" : (hcMode ? "#94a3b8" : "#475569") }}>{formatCurrency(suggestedRetail)}</span>
                                        {row.retailOverridden && <span style={{ color: "#f59e0b", fontSize: 9, fontWeight: 600 }}>(مُعدَّل يدوياً)</span>}
                                      </span>
                                    )}
                                    {/* Reset all button */}
                                    {(row.retailOverridden || row.wholesaleOverridden) && (
                                      <button type="button"
                                        onClick={() => updateInlineUOMRow(row._id, { retailOverridden: false, wholesaleOverridden: false, retailPrice: suggestedRetail, wholesalePrice: suggestedWholesale })}
                                        style={{ marginRight: "auto", display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "#d97706", background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 4, padding: "2px 8px", cursor: "pointer", fontWeight: 600 }}>
                                        <RefreshCw size={10} />إعادة الحساب التلقائي
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                            </React.Fragment>
                          );
                        })}

                        {/* Add row */}
                        <tr style={{ background: hcMode ? "#0d1f35" : "#f0fdf4", borderTop: `1px solid ${hcMode ? "#334155" : "#dcfce7"}` }}>
                          <td colSpan={10} style={{ padding: "6px 8px" }}>
                            <button type="button" onClick={addInlineUOMRow}
                              style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#16a34a", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
                              <Plus size={12} />إضافة وحدة جديدة...
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Engine guard note */}
                  <div style={{ marginTop: 8, padding: "6px 10px", background: hcMode ? "#0d2010" : "#f0fdf4", border: `1px solid ${hcMode ? "#166534" : "#86efac"}`, borderRadius: 4, display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: hcMode ? "#4ade80" : "#15803d" }}>
                    <ShieldCheck size={12} />
                    <strong>ضمان المحرك:</strong> جميع حركات المخزون والمحاسبة تُخزَّن بالوحدة الأساسية ({baseUnitName}). وحدات القياس الأخرى للتسعير والعرض فقط.
                  </div>
                </div>
              )}
            </SectionCard>

            {/* ══════════════════════════════════════════════════════════════
                §3  التسعير والضريبة
            ══════════════════════════════════════════════════════════════ */}
            <SectionCard id={SEC.pricing} icon={DollarSign} title="التسعير والضريبة" kbd="Alt+3" hc={hcMode}>
              {/* Prices row */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                {[
                  { label: "سعر التجزئة *", key: "retail" as const, value: retailPrice, fieldKey: "retailPrice" as const, locked: false },
                  { label: "سعر الجملة", key: "wholesale" as const, value: wholesalePrice, fieldKey: "wholesalePrice" as const, locked: false },
                  { label: "سعر الموزع", key: "dist" as const, value: distPrice, fieldKey: "distPrice" as const, locked: false },
                  { label: `آخر سعر شراء ${editingId ? "(للقراءة)" : ""}`, key: null, value: costPrice, fieldKey: "costPrice" as const, locked: !!editingId },
                ].map(f => (
                  <div key={f.fieldKey}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                      <span style={labelStyle}>{f.label}</span>
                      {f.key && (
                        <button type="button" onClick={() => { setVatHelperTarget(f.key!); setVatHelperGross(""); setShowVatHelper(true); }}
                          style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 10, color: "#2563eb", background: "none", border: "none", cursor: "pointer" }}>
                          <Calculator size={11} />F7
                        </button>
                      )}
                    </div>
                    <div style={{ position: "relative" }}>
                      <MoneyInput value={f.value}
                        onChange={v => setValue(f.fieldKey, v, { shouldDirty: true, shouldValidate: true })}
                        readOnly={f.locked}
                        className={cn("h-[30px] text-sm font-mono", f.locked && "bg-slate-50 text-slate-500")} />
                      {f.locked && <Lock size={11} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", color: "#94a3b8", pointerEvents: "none" }} />}
                    </div>
                    {!f.locked && costPrice > 0 && f.value > 0 && f.value < costPrice && (
                      <div style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "#dc2626", marginTop: 2 }}>
                        <AlertTriangle size={10} />أقل من التكلفة
                      </div>
                    )}
                    {f.locked && editingId && (
                      <div style={{ fontSize: 10, color: "#22c55e", marginTop: 2, display: "flex", alignItems: "center", gap: 2 }}>
                        <ShieldCheck size={10} />متوسط متحرك — محمي
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Margin bar */}
              {margin !== null && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: Number(margin) >= 20 ? "#dcfce7" : Number(margin) >= 10 ? "#fef9c3" : "#fee2e2", border: `1px solid ${Number(margin) >= 20 ? "#86efac" : Number(margin) >= 10 ? "#fde047" : "#fca5a5"}`, borderRadius: 5, marginBottom: 10 }}>
                  <TrendingUp size={14} style={{ color: Number(margin) >= 20 ? "#15803d" : Number(margin) >= 10 ? "#854d0e" : "#991b1b", flexShrink: 0 }} />
                  <div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: Number(margin) >= 20 ? "#15803d" : Number(margin) >= 10 ? "#854d0e" : "#991b1b" }}>هامش الربح: </span>
                    <span style={{ fontSize: 16, fontWeight: 800, color: Number(margin) >= 20 ? "#15803d" : Number(margin) >= 10 ? "#854d0e" : "#991b1b", fontFamily: "monospace" }}>{margin}%</span>
                    <span style={{ fontSize: 11, color: "#64748b", marginRight: 8 }}>({formatCurrency(retailPrice - costPrice)} ريال / وحدة)</span>
                  </div>
                </div>
              )}

              {/* F7 VAT Helper */}
              {showVatHelper && (
                <div style={{ border: "1px solid #bfdbfe", borderRadius: 6, background: hcMode ? "#1e293b" : "#eff6ff", padding: 12, marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: hcMode ? "#93c5fd" : "#1d4ed8", display: "flex", alignItems: "center", gap: 5 }}>
                      <Calculator size={13} />
                      حساب السعر الصافي من السعر شامل الضريبة ({vatHelperTarget === "retail" ? "تجزئة" : vatHelperTarget === "wholesale" ? "جملة" : "موزع"})
                    </span>
                    <button onClick={() => setShowVatHelper(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "#60a5fa" }}><X size={13} /></button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={labelStyle}>السعر شامل ضريبة {taxRate}%</div>
                      <input type="number" min="0" step="0.01" value={vatHelperGross} onChange={e => setVatHelperGross(e.target.value)}
                        dir="ltr" autoFocus placeholder="مثال: 115"
                        style={{ width: "100%", height: 34, padding: "0 10px", fontSize: 14, border: "2px solid #3b82f6", borderRadius: 4, fontFamily: "monospace", fontWeight: 700, textAlign: "center", background: hcMode ? "#0f172a" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}
                        onKeyDown={e => {
                          if (e.key === "Enter" && vatNet > 0) {
                            if (vatHelperTarget === "retail")    setValue("retailPrice",    vatNet, { shouldDirty: true });
                            else if (vatHelperTarget === "wholesale") setValue("wholesalePrice", vatNet, { shouldDirty: true });
                            else setValue("distPrice", vatNet, { shouldDirty: true });
                            setShowVatHelper(false);
                            toast.success(`تم تعيين السعر الصافي: ${vatNet.toFixed(2)}`);
                          }
                          if (e.key === "Escape") setShowVatHelper(false);
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 20, color: "#93c5fd", fontWeight: 300, paddingTop: 14 }}>÷ {(1 + taxRate/100).toFixed(2)}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ ...labelStyle, color: "#059669" }}>السعر الصافي</div>
                      <div dir="ltr" style={{ height: 34, padding: "0 10px", fontSize: 14, border: "1px solid #86efac", borderRadius: 4, background: "#dcfce7", color: "#15803d", fontFamily: "monospace", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {vatNet > 0 ? vatNet.toFixed(2) : "—"}
                      </div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ ...labelStyle, color: "#d97706" }}>الضريبة</div>
                      <div dir="ltr" style={{ height: 34, padding: "0 10px", fontSize: 14, border: "1px solid #fcd34d", borderRadius: 4, background: "#fffbeb", color: "#b45309", fontFamily: "monospace", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {vatTax > 0 ? vatTax.toFixed(2) : "—"}
                      </div>
                    </div>
                    <button
                      disabled={vatNet <= 0}
                      onClick={() => {
                        if (vatHelperTarget === "retail")    setValue("retailPrice",    vatNet, { shouldDirty: true });
                        else if (vatHelperTarget === "wholesale") setValue("wholesalePrice", vatNet, { shouldDirty: true });
                        else setValue("distPrice", vatNet, { shouldDirty: true });
                        setShowVatHelper(false);
                        toast.success(`تم تعيين السعر الصافي: ${vatNet.toFixed(2)}`);
                      }}
                      style={{ height: 34, padding: "0 16px", background: vatNet > 0 ? "#2563eb" : "#94a3b8", color: "#fff", border: "none", borderRadius: 4, cursor: vatNet > 0 ? "pointer" : "default", fontSize: 12, fontWeight: 700, marginTop: 18, display: "flex", alignItems: "center", gap: 5 }}>
                      تطبيق
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: "#93c5fd", marginTop: 6 }}>⌨ Enter = تطبيق · Esc = إغلاق · الأسعار المخزّنة دائماً بدون ضريبة</div>
                </div>
              )}

              {/* Divider */}
              <div style={{ borderTop: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, marginBottom: 10 }} />

              {/* VAT + discount row */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={labelStyle}>نوع الضريبة:</span>
                  <select value={watch("vatType") || "STANDARD_15"} onChange={e => setValue("vatType", e.target.value)}
                    style={{ height: 28, fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, padding: "0 8px", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }}>
                    <option value="STANDARD_15">15% — قياسي</option>
                    <option value="ZERO_RATED">0% — خاضع بصفر</option>
                    <option value="EXEMPT">معفي</option>
                    <option value="OUT_OF_SCOPE">خارج النطاق</option>
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={labelStyle}>نسبة الضريبة:</span>
                  <input {...register("taxRate", { valueAsNumber: true })} type="number" min="0" max="100" step="0.01" disabled={vatType === "EXEMPT" || vatType === "OUT_OF_SCOPE"}
                    style={{ width: 52, height: 28, padding: "0 6px", fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, fontFamily: "monospace", textAlign: "center", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }} />
                  <span style={{ fontSize: 12, color: "#94a3b8" }}>%</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={labelStyle}>الحد الأقصى للخصم:</span>
                  <input {...register("maxDiscountPercent", { valueAsNumber: true })} type="number" min="0" max="100"
                    style={{ width: 52, height: 28, padding: "0 6px", fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, fontFamily: "monospace", textAlign: "center", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }} />
                  <span style={{ fontSize: 12, color: "#94a3b8" }}>%</span>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", padding: "3px 10px", border: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, borderRadius: 4, background: hcMode ? "#1e293b" : "#fff" }}>
                  <input type="checkbox" checked={watch("allowBelowCost")} onChange={e => setValue("allowBelowCost", e.target.checked)} style={{ accentColor: "#ef4444" }} />
                  <span style={{ color: hcMode ? "#e2e8f0" : "#374151" }}>السماح بالبيع بأقل من التكلفة</span>
                </label>
              </div>
            </SectionCard>

            {/* ══════════════════════════════════════════════════════════════
                §4  المخزون والمحاسبة
            ══════════════════════════════════════════════════════════════ */}
            <SectionCard id={SEC.inventory} icon={Warehouse} title="المخزون والمحاسبة" kbd="Alt+4" hc={hcMode}>
              {itemType === "service" ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 5, fontSize: 12.5, color: "#1e40af" }}>
                  <Info size={14} />الخدمات لا تحتاج إعدادات مخزون
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
                  {/* Col 1: Stock settings */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>إعدادات المخزون</div>
                    {hasPostedTransaction && (
                      <div style={{ padding: "5px 8px", background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 4, fontSize: 11, color: "#92400e", marginBottom: 8, display: "flex", alignItems: "center", gap: 5 }}>
                        <AlertTriangle size={11} />ربط الحسابات مقفل
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                      {[["الحد الأدنى", "minStock"], ["الحد الأقصى", "maxStock"]].map(([label, key]) => (
                        <div key={key}>
                          <div style={labelStyle}>{label}</div>
                          <input {...register(key as any, { valueAsNumber: true })} type="number" min="0" dir="ltr"
                            style={{ width: "100%", height: 28, padding: "0 6px", fontSize: 12, border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, fontFamily: "monospace", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#1e293b" }} />
                        </div>
                      ))}
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <div style={labelStyle}>المخزون السالب</div>
                      <select value={watch("allowNegativeStockOverride") === null || watch("allowNegativeStockOverride") === undefined ? "system" : watch("allowNegativeStockOverride") ? "yes" : "no"}
                        onChange={e => setValue("allowNegativeStockOverride", e.target.value === "system" ? null : e.target.value === "yes")}
                        style={{ ...selectStyle, height: 28 }}>
                        <option value="system">حسب إعدادات النظام</option>
                        <option value="yes">مسموح دائماً</option>
                        <option value="no">ممنوع دائماً</option>
                      </select>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", background: hcMode ? "#1e293b" : "#f8fafc", border: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, borderRadius: 5 }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: hcMode ? "#e2e8f0" : "#374151" }}>تتبع المخزون</div>
                        <div style={{ fontSize: 10, color: "#94a3b8" }}>طريقة: متوسط متحرك</div>
                      </div>
                      <Switch checked={watch("trackInventory")} onCheckedChange={v => setValue("trackInventory", v)} />
                    </div>
                  </div>

                  {/* Col 2: GL Accounts */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      حسابات دفتر الأستاذ
                      <span style={{ fontSize: 10, color: "#94a3b8", fontWeight: 400, marginRight: 4 }}>(فارغ = افتراضي)</span>
                    </div>
                    {itemType === "stock" && (
                      <div style={{ marginBottom: 8 }}>
                        <div style={labelStyle}>حساب المخزون</div>
                        <GLAccountSelect value={watch("inventoryAccountId")} onChange={v => setValue("inventoryAccountId", v)} placeholder="افتراضي" disabled={hasPostedTransaction} accounts={(glAccounts ?? []).filter((a: any) => a.type === "asset")} />
                      </div>
                    )}
                    <div style={{ marginBottom: 8 }}>
                      <div style={labelStyle}>حساب التكلفة (COGS)</div>
                      <GLAccountSelect value={watch("cogsAccountId")} onChange={v => setValue("cogsAccountId", v)} placeholder="افتراضي" disabled={hasPostedTransaction} accounts={(glAccounts ?? []).filter((a: any) => a.type === "expense")} />
                    </div>
                    <div>
                      <div style={labelStyle}>حساب الإيراد</div>
                      <GLAccountSelect value={watch("revenueAccountId")} onChange={v => setValue("revenueAccountId", v)} placeholder="افتراضي" disabled={hasPostedTransaction} accounts={(glAccounts ?? []).filter((a: any) => a.type === "revenue")} />
                    </div>
                  </div>

                  {/* Col 3: Stock per warehouse */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      مخزون حالي
                      <span style={{ fontSize: 10, color: "#94a3b8", fontWeight: 400, marginRight: 4 }}>(للقراءة)</span>
                    </div>
                    {stockByWarehouse.length === 0 ? (
                      <div style={{ fontSize: 12, color: "#94a3b8", textAlign: "center", padding: "16px 0" }}>
                        {isNew ? "يتاح بعد الحفظ" : "لا توجد حركات مخزون بعد"}
                      </div>
                    ) : (
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: hcMode ? "#1e293b" : "#f1f5f9" }}>
                            {["المستودع", "الكمية", "متوسط التكلفة"].map((h, i) => (
                              <th key={i} style={{ padding: "5px 6px", textAlign: i === 0 ? "right" : "center", fontSize: 10.5, fontWeight: 700, color: "#64748b", borderBottom: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, borderLeft: i > 0 ? `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` : undefined }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {stockByWarehouse.map((row, i) => (
                            <tr key={row.warehouseId} style={{ borderBottom: `1px solid ${hcMode ? "#334155" : "#f1f5f9"}`, background: hcMode ? (i % 2 === 0 ? "#1e293b" : "#172033") : "#fff" }}>
                              <td style={{ padding: "4px 6px", fontSize: 12, color: hcMode ? "#e2e8f0" : "#374151" }}>{row.warehouseName}</td>
                              <td style={{ padding: "4px 6px", textAlign: "center", fontFamily: "monospace", fontWeight: 700, color: hcMode ? "#60a5fa" : "#1e3a5f", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>{formatCurrency(row.quantity)}</td>
                              <td style={{ padding: "4px 6px", textAlign: "center", fontFamily: "monospace", color: "#64748b", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>{formatCurrency(row.avgCost)}</td>
                            </tr>
                          ))}
                          {stockByWarehouse.length > 1 && (
                            <tr style={{ background: hcMode ? "#1e293b" : "#f8fafc", borderTop: `1px solid ${hcMode ? "#475569" : "#e2e8f0"}` }}>
                              <td style={{ padding: "4px 6px", fontWeight: 700, fontSize: 11, color: hcMode ? "#e2e8f0" : "#374151" }}>الإجمالي</td>
                              <td style={{ padding: "4px 6px", textAlign: "center", fontFamily: "monospace", fontWeight: 800, color: hcMode ? "#60a5fa" : "#1e3a5f", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }}>{formatCurrency(stockByWarehouse.reduce((s, r) => s + r.quantity, 0))}</td>
                              <td style={{ padding: "4px 6px", borderLeft: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}` }} />
                            </tr>
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </SectionCard>

            {/* ══════════════════════════════════════════════════════════════
                §5 + §6  Suppliers & Notes (side-by-side)
            ══════════════════════════════════════════════════════════════ */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>

              {/* §5 الموردون */}
              <div id={SEC.suppliers} style={{ background: hcMode ? "#0f172a" : "#fff", border: `1px solid ${hcMode ? "#334155" : "#dde3ec"}`, borderRadius: 6, overflow: "hidden" }}>
                <div style={{ background: hcMode ? "#1e293b" : "#f8fafc", borderBottom: `1px solid ${hcMode ? "#334155" : "#dde3ec"}`, padding: "7px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                  <UserPlus size={13} style={{ color: hcMode ? "#60a5fa" : "#1e3a5f" }} />
                  <span style={{ fontWeight: 700, fontSize: 12.5, color: hcMode ? "#e2e8f0" : "#1e293b" }}>الموردون</span>
                  <kbd style={{ marginRight: "auto", fontFamily: "monospace", fontSize: 10, background: hcMode ? "#0f172a" : "#e2e8f0", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, padding: "1px 5px", color: "#64748b" }}>Alt+5</kbd>
                </div>
                <div style={{ padding: "12px 14px" }}>
                  <div style={labelStyle}>المورد الافتراضي</div>
                  <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                    <select value={watch("defaultSupplierId") ? String(watch("defaultSupplierId")) : "none"}
                      onChange={e => setValue("defaultSupplierId", e.target.value !== "none" ? Number(e.target.value) : undefined)}
                      style={{ ...selectStyle, flex: 1 }}>
                      <option value="none">بدون مورد</option>
                      {suppliersList.map((s: any) => <option key={s.id} value={String(s.id)}>{s.nameAr}</option>)}
                    </select>
                    <button type="button" onClick={() => setShowQuickAdd(true)}
                      style={{ width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", background: hcMode ? "#1e293b" : "#f8fafc", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 4, cursor: "pointer", color: "#64748b" }}>
                      <UserPlus size={13} />
                    </button>
                  </div>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 5, fontSize: 11, color: "#94a3b8" }}>
                    <Info size={12} style={{ flexShrink: 0, marginTop: 1 }} />
                    يُستخدم في أوامر الشراء التلقائية وتقارير التوريد
                  </div>
                </div>
              </div>

              {/* §6 ملاحظات */}
              <div id={SEC.notes} style={{ background: hcMode ? "#0f172a" : "#fff", border: `1px solid ${hcMode ? "#334155" : "#dde3ec"}`, borderRadius: 6, overflow: "hidden" }}>
                <div style={{ background: hcMode ? "#1e293b" : "#f8fafc", borderBottom: `1px solid ${hcMode ? "#334155" : "#dde3ec"}`, padding: "7px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                  <FileText size={13} style={{ color: hcMode ? "#60a5fa" : "#1e3a5f" }} />
                  <span style={{ fontWeight: 700, fontSize: 12.5, color: hcMode ? "#e2e8f0" : "#1e293b" }}>ملاحظات داخلية</span>
                  <kbd style={{ marginRight: "auto", fontFamily: "monospace", fontSize: 10, background: hcMode ? "#0f172a" : "#e2e8f0", border: `1px solid ${hcMode ? "#334155" : "#cbd5e1"}`, borderRadius: 3, padding: "1px 5px", color: "#64748b" }}>Alt+6</kbd>
                </div>
                <div style={{ padding: "12px 14px" }}>
                  <textarea {...register("notes")} placeholder="ملاحظات داخلية للصنف..." rows={4}
                    style={{ width: "100%", padding: "6px 8px", fontSize: 12.5, border: `1px solid ${hcMode ? "#334155" : "#e2e8f0"}`, borderRadius: 4, resize: "vertical", background: hcMode ? "#1e293b" : "#fff", color: hcMode ? "#e2e8f0" : "#374151", lineHeight: 1.7 }} />
                </div>
              </div>
            </div>

          </div>{/* end scrollable content */}
        </div>{/* end body */}
      </div>

      <QuickAddModal
        open={showQuickAdd}
        type="supplier"
        onClose={() => setShowQuickAdd(false)}
        onCreated={(id, name) => {
          setValue("defaultSupplierId", id);
          toast.success(`تم إضافة المورد "${name}"`);
          setShowQuickAdd(false);
        }}
      />
    </ERPLayout>
  );
}
