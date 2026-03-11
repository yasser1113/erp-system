/**
 * ITEMS MODULE — List Screen (Phase A Redesign)
 * Enterprise ERP layout inspired by SAP B1 / SMACC / Odoo Enterprise.
 *
 * DATA LAYER — unchanged from Sprint 1/2:
 *   trpc.products.list      — paginated list with server-side filters
 *   trpc.products.getCategories
 *   trpc.products.getLowStock
 *   trpc.products.getWarehouses
 *   trpc.products.deactivate
 *   trpc.products.update    — used for activate
 *
 * ROUTING — unchanged:
 *   /items/new        → ItemEdit (create)
 *   /items/:id/edit   → ItemEdit (edit)
 *   /stock-card       → StockCard
 *   /item-movement    → ItemMovement
 */
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { useLocation } from "wouter";
import {
  Plus, Search, Package, AlertTriangle,
  Warehouse, X, Box, Wrench,
  CreditCard, BookOpen, Printer, ToggleLeft,
  ArrowLeft, ArrowRight, Edit,
  Download, Upload, Columns3, BookMarked,
  MoreHorizontal, RefreshCw, TrendingDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useHcMode } from "@/contexts/ThemeContext";

// ── Formatters ────────────────────────────────────────────────────────────────
const fmt = (v: number | null | undefined) => {
  const n = Number(v ?? 0);
  return isFinite(n)
    ? new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
    : "0.00";
};
const fmtQty = (v: number | null | undefined) => {
  const n = Number(v ?? 0);
  return isFinite(n) ? new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 4 }).format(n) : "0";
};

// ── Item type config ──────────────────────────────────────────────────────────
const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  stock:   { label: "مخزون",  color: "text-slate-700 bg-slate-100 border-slate-200"   },
  service: { label: "خدمة",   color: "text-blue-700 bg-blue-50 border-blue-200"       },
  bundle:  { label: "باقة",   color: "text-purple-700 bg-purple-50 border-purple-200" },
};

function TypePill({ type }: { type: string }) {
  const cfg = TYPE_CONFIG[type] ?? TYPE_CONFIG.stock;
  const Icon = type === "service" ? Wrench : type === "bundle" ? Box : Package;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border leading-none", cfg.color)}>
      <Icon className="w-3 h-3 shrink-0" />{cfg.label}
    </span>
  );
}

// ── Stock cell ────────────────────────────────────────────────────────────────
function StockCell({ product, hcMode }: { product: any; hcMode: boolean }) {
  if (product.itemType === "service" || product.itemType === "bundle")
    return <span className="text-muted-foreground text-[11px]">—</span>;

  const qty    = Number(product.totalStock);
  const min    = Number(product.minStock ?? 0);
  const cost   = Number(product.movingAvgCost ?? product.costPrice ?? 0);
  const retail = Number(product.retailPrice ?? 0);
  const margin = cost > 0 ? ((retail - cost) / retail * 100).toFixed(1) : null;
  const status = qty <= 0 ? "zero" : qty <= min ? "low" : "ok";

  const qtyClass = {
    zero: hcMode ? "text-gray-500 font-mono tabular-nums" : "text-gray-400 font-mono tabular-nums",
    low:  hcMode ? "text-red-700 font-mono font-bold tabular-nums" : "text-red-600 font-mono font-semibold tabular-nums",
    ok:   hcMode ? "text-gray-900 font-mono tabular-nums" : "font-mono tabular-nums",
  }[status];

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn("cursor-default inline-flex items-center gap-1", qtyClass)}>
            {fmtQty(qty)}
            {status === "low" && <TrendingDown className="w-3 h-3 text-red-500 shrink-0" />}
          </span>
        </TooltipTrigger>
        <TooltipContent dir="rtl" className="text-xs space-y-0.5 min-w-[140px]">
          <p>المخزون: <strong>{fmtQty(qty)}</strong></p>
          <p>الحد الأدنى: {fmtQty(min)}</p>
          {margin !== null && (
            <p>هامش: <strong className={Number(margin) < 0 ? "text-red-400" : "text-emerald-400"}>{margin}%</strong></p>
          )}
          <p>متوسط التكلفة: {fmt(cost)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ── Row actions ───────────────────────────────────────────────────────────────
function RowActions({ product, onEdit, onDeactivate, onActivate }: {
  product: any; onEdit: () => void;
  onDeactivate: () => void; onActivate: () => void;
}) {
  const [, navigate] = useLocation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex items-center justify-center w-6 h-6 rounded hover:bg-muted transition-colors focus:outline-none focus:ring-1 focus:ring-ring"
          onClick={e => e.stopPropagation()}
        >
          <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 text-sm" onClick={e => e.stopPropagation()}>
        <DropdownMenuItem onClick={onEdit} className="gap-2 cursor-pointer">
          <Edit className="w-3.5 h-3.5 text-primary" />تعديل البيانات
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(`/stock-card?productId=${product.id}`)} className="gap-2 cursor-pointer">
          <CreditCard className="w-3.5 h-3.5 text-indigo-500" />بطاقة المخزون
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(`/item-movement?productId=${product.id}`)} className="gap-2 cursor-pointer">
          <BookOpen className="w-3.5 h-3.5 text-teal-500" />دفتر الحركات
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => toast.info("طباعة الباركود — قريباً")} className="gap-2 cursor-pointer">
          <Printer className="w-3.5 h-3.5 text-slate-500" />طباعة باركود
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {product.isActive ? (
          <DropdownMenuItem onClick={onDeactivate} className="gap-2 cursor-pointer text-orange-600 focus:text-orange-700 focus:bg-orange-50">
            <ToggleLeft className="w-3.5 h-3.5" />تعطيل الصنف
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={onActivate} className="gap-2 cursor-pointer text-emerald-600 focus:text-emerald-700 focus:bg-emerald-50">
            <ToggleLeft className="w-3.5 h-3.5" />تفعيل الصنف
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Skeleton rows ─────────────────────────────────────────────────────────────
function SkeletonRows() {
  return (
    <>
      {[...Array(10)].map((_, i) => (
        <tr key={i} className="border-b border-border/40">
          {[80, 200, 60, 90, 70, 90, 90, 70, 50, 30].map((w, j) => (
            <td key={j} className="px-3 py-2.5">
              <div className="h-3 rounded bg-muted animate-pulse" style={{ width: w * 0.6 }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function Products() {
  const [, navigate]    = useLocation();
  const [hcMode]        = useHcMode();
  const searchRef       = useRef<HTMLInputElement>(null);

  // Filter state
  const [search,          setSearch]          = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter,  setCategoryFilter]  = useState<string>("all");
  const [typeFilter,      setTypeFilter]      = useState<string>("all");
  const [statusFilter,    setStatusFilter]    = useState<string>("all");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [stockFilter,     setStockFilter]     = useState<string>("all");
  const [page, setPage]                       = useState(1);
  const [activeRowId,     setActiveRowId]     = useState<number | null>(null);

  // 400ms debounce
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  // Query input (unchanged logic from Sprint 1)
  const queryInput = useMemo(() => ({
    search:      debouncedSearch || undefined,
    categoryId:  categoryFilter  !== "all" ? Number(categoryFilter) : undefined,
    itemType:    typeFilter       !== "all" ? typeFilter as any      : undefined,
    isActive:    statusFilter === "active" ? true : statusFilter === "inactive" ? false : undefined,
    warehouseId: warehouseFilter !== "all" ? Number(warehouseFilter) : undefined,
    page,
    limit: 50,
  }), [debouncedSearch, categoryFilter, typeFilter, statusFilter, warehouseFilter, page]);

  // Queries — unchanged
  const { data, isLoading, refetch } = trpc.products.list.useQuery(queryInput);
  const { data: categories }         = trpc.products.getCategories.useQuery();
  const { data: lowStockData }       = trpc.products.getLowStock.useQuery();
  const { data: warehousesData }     = trpc.products.getWarehouses.useQuery();

  // Mutations — unchanged
  const deactivateMutation = trpc.products.deactivate.useMutation({
    onSuccess: () => { toast.success("تم تعطيل الصنف"); refetch(); },
    onError: (e) => toast.error(`خطأ: ${e.message}`),
  });
  const activateMutation = trpc.products.update.useMutation({
    onSuccess: () => { toast.success("تم تفعيل الصنف"); refetch(); },
    onError: (e) => toast.error(`خطأ: ${e.message}`),
  });

  // Navigation — unchanged
  const openCreate = useCallback(() => navigate("/items/new"), [navigate]);
  const openEdit   = useCallback((id: number) => navigate(`/items/${id}/edit`), [navigate]);

  // Keyboard shortcuts — unchanged
  useKeyboardShortcuts({
    onSearch: () => { searchRef.current?.focus(); searchRef.current?.select(); },
    onSave:   () => openCreate(),
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F1") { e.preventDefault(); openCreate(); }
      if (e.key === "F6") { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [openCreate]);

  // Derived
  const warehousesList = warehousesData ?? [];
  const totalPages     = data ? Math.ceil(data.total / 50) : 1;
  const lowStockCount  = lowStockData?.length ?? 0;

  // Client-side stock state filter (zero/low) applied on fetched page
  const visibleItems = useMemo(() => {
    const items = data?.items ?? [];
    if (stockFilter === "all") return items;
    return items.filter((p: any) =>
      stockFilter === "zero" ? p.stockStatus === "zero"
      : p.stockStatus === "below_min" || p.stockStatus === "zero"
    );
  }, [data?.items, stockFilter]);

  const activeFilters = [
    categoryFilter !== "all", typeFilter !== "all", statusFilter !== "all",
    warehouseFilter !== "all", stockFilter !== "all",
  ].filter(Boolean).length;

  const clearFilters = () => {
    setCategoryFilter("all"); setTypeFilter("all"); setStatusFilter("all");
    setWarehouseFilter("all"); setStockFilter("all"); setPage(1);
  };

  // ── HC-aware style helpers ────────────────────────────────────────────────
  const theadRow = hcMode
    ? "bg-[#111827] text-white border-b-2 border-black"
    : "bg-[#f1f5f9] dark:bg-muted/60 border-b border-border";

  const thCls = hcMode
    ? "px-3 py-2 text-right text-[11px] font-bold uppercase tracking-wide border-l-2 border-gray-600 last:border-l-0 whitespace-nowrap"
    : "px-3 py-2 text-right text-[10.5px] font-semibold text-muted-foreground uppercase tracking-wide border-l border-border/60 last:border-l-0 whitespace-nowrap";

  const tdCls = hcMode
    ? "px-3 py-2 border-l-2 border-gray-200 last:border-l-0 align-middle"
    : "px-3 py-2 border-l border-border/30 last:border-l-0 align-middle";

  const getRowCls = (product: any, isActive: boolean) => cn(
    "border-b transition-colors cursor-pointer select-none focus:outline-none",
    hcMode
      ? cn(
          "border-gray-300",
          isActive  && "bg-yellow-100 outline-2 -outline-offset-1 outline-yellow-500",
          !isActive && "odd:bg-white even:bg-gray-50 hover:bg-blue-50",
          !product.isActive && "opacity-60",
        )
      : cn(
          "border-border/40",
          isActive  && "bg-primary/5 ring-inset ring-1 ring-primary/25",
          !isActive && "hover:bg-slate-50 dark:hover:bg-muted/30",
          !product.isActive && "opacity-50",
        )
  );

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <ERPLayout title="الأصناف">
      <div
        dir="rtl"
        className={cn(
          "flex flex-col h-full overflow-hidden",
          hcMode ? "bg-white text-black" : "bg-background"
        )}
      >

        {/* ═══════════════════════════════════════════
            HEADER BAR
        ═══════════════════════════════════════════ */}
        <div className={cn(
          "flex-shrink-0 flex items-center gap-3 px-4 py-2 border-b",
          hcMode ? "bg-[#111827] text-white border-black" : "bg-background border-border"
        )}>
          {/* Module icon + title */}
          <div className={cn(
            "flex items-center justify-center w-7 h-7 rounded shrink-0",
            hcMode ? "bg-yellow-400" : "bg-primary/10"
          )}>
            <Package className={cn("w-4 h-4", hcMode ? "text-black" : "text-primary")} />
          </div>
          <div>
            <h1 className={cn("text-[14px] font-bold leading-none", hcMode ? "text-white" : "text-foreground")}>
              الأصناف
            </h1>
            <p className={cn("text-[10px] mt-0.5 leading-none", hcMode ? "text-white/50" : "text-muted-foreground")}>
              {isLoading ? "..." : `${data?.total ?? 0} صنف`}
            </p>
          </div>

          <div className="flex-1" />

          {/* Secondary icon buttons */}
          {(
            [
              { icon: <Download className="w-3.5 h-3.5" />, label: "تصدير Excel",        onClick: () => toast.info("تصدير Excel — قريباً") },
              { icon: <Upload   className="w-3.5 h-3.5" />, label: "استيراد",            onClick: () => toast.info("استيراد — قريباً") },
              { icon: <Columns3 className="w-3.5 h-3.5" />, label: "اختيار الأعمدة",    onClick: () => toast.info("اختيار الأعمدة — قريباً") },
              { icon: <BookMarked className="w-3.5 h-3.5" />, label: "طرق عرض محفوظة", onClick: () => toast.info("طرق العرض المحفوظة — قريباً") },
            ] as { icon: React.ReactNode; label: string; onClick: () => void }[]
          ).map((btn, i) => (
            <TooltipProvider key={i}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={btn.onClick}
                    className={cn(
                      "flex items-center justify-center w-7 h-7 rounded border transition-colors",
                      hcMode
                        ? "border-white/30 text-white hover:bg-white/10"
                        : "border-border text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {btn.icon}
                  </button>
                </TooltipTrigger>
                <TooltipContent>{btn.label}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ))}

          {/* Divider */}
          <div className={cn("w-px h-5", hcMode ? "bg-white/20" : "bg-border")} />

          {/* Primary CTA */}
          <button
            onClick={openCreate}
            className={cn(
              "flex items-center gap-1.5 px-3 h-8 rounded text-[12px] font-semibold transition-colors",
              hcMode
                ? "bg-yellow-400 text-black hover:bg-yellow-300"
                : "bg-primary text-primary-foreground hover:bg-primary/90"
            )}
          >
            <Plus className="w-3.5 h-3.5" />
            صنف جديد
            <kbd className={cn(
              "text-[9px] font-mono px-1 py-0.5 rounded ml-1",
              hcMode ? "bg-black/20 text-black" : "bg-primary-foreground/20"
            )}>F1</kbd>
          </button>
        </div>

        {/* ═══════════════════════════════════════════
            SEARCH + FILTER TOOLBAR
        ═══════════════════════════════════════════ */}
        <div className={cn(
          "flex-shrink-0 flex flex-wrap items-center gap-2 px-4 py-2 border-b",
          hcMode ? "bg-gray-100 border-gray-400" : "bg-slate-50/80 dark:bg-muted/20 border-border"
        )}>
          {/* Search input */}
          <div className="relative">
            <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="بحث — اسم / كود / SKU / باركود  (F6)"
              className={cn(
                "h-8 w-64 pr-8 pl-3 text-[12px] rounded border outline-none transition-all",
                hcMode
                  ? "border-gray-500 bg-white text-black placeholder-gray-400 focus:border-black"
                  : "border-input bg-background text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary/20"
              )}
            />
          </div>

          {/* Warehouse */}
          <Select value={warehouseFilter} onValueChange={v => { setWarehouseFilter(v); setPage(1); }}>
            <SelectTrigger className={cn("h-8 text-[12px] w-36 gap-1", hcMode && "border-gray-500 bg-white text-black")}>
              <Warehouse className="w-3 h-3 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="المستودع" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">جميع المستودعات</SelectItem>
              {warehousesList.map((w: any) => (
                <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Type */}
          <Select value={typeFilter} onValueChange={v => { setTypeFilter(v); setPage(1); }}>
            <SelectTrigger className={cn("h-8 text-[12px] w-28", hcMode && "border-gray-500 bg-white text-black")}>
              <SelectValue placeholder="النوع" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الأنواع</SelectItem>
              <SelectItem value="stock">مخزون</SelectItem>
              <SelectItem value="service">خدمة</SelectItem>
              <SelectItem value="bundle">باقة</SelectItem>
            </SelectContent>
          </Select>

          {/* Category */}
          <Select value={categoryFilter} onValueChange={v => { setCategoryFilter(v); setPage(1); }}>
            <SelectTrigger className={cn("h-8 text-[12px] w-36", hcMode && "border-gray-500 bg-white text-black")}>
              <SelectValue placeholder="التصنيف" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل التصنيفات</SelectItem>
              {categories?.map((c: any) => (
                <SelectItem key={c.id} value={String(c.id)}>{c.nameAr}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Status */}
          <Select value={statusFilter} onValueChange={v => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className={cn("h-8 text-[12px] w-24", hcMode && "border-gray-500 bg-white text-black")}>
              <SelectValue placeholder="الحالة" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">الكل</SelectItem>
              <SelectItem value="active">نشط</SelectItem>
              <SelectItem value="inactive">معطل</SelectItem>
            </SelectContent>
          </Select>

          {/* Stock state */}
          <Select value={stockFilter} onValueChange={v => { setStockFilter(v); setPage(1); }}>
            <SelectTrigger className={cn("h-8 text-[12px] w-32", hcMode && "border-gray-500 bg-white text-black")}>
              <SelectValue placeholder="حالة المخزون" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المخزون</SelectItem>
              <SelectItem value="low">دون الحد الأدنى</SelectItem>
              <SelectItem value="zero">نفاد المخزون</SelectItem>
            </SelectContent>
          </Select>

          {/* Clear filters badge */}
          {activeFilters > 0 && (
            <button
              onClick={clearFilters}
              className={cn(
                "flex items-center gap-1 px-2 h-8 rounded text-[11px] font-medium border transition-colors",
                hcMode
                  ? "bg-yellow-200 text-black border-yellow-500 hover:bg-yellow-100"
                  : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
              )}
            >
              <X className="w-3 h-3" />مسح ({activeFilters})
            </button>
          )}

          <div className="flex-1" />

          <button
            onClick={() => refetch()}
            title="تحديث"
            className={cn("flex items-center justify-center w-7 h-7 rounded transition-colors", hcMode ? "hover:bg-gray-300" : "hover:bg-muted")}
          >
            <RefreshCw className={cn("w-3.5 h-3.5 text-muted-foreground", isLoading && "animate-spin")} />
          </button>
        </div>

        {/* ═══════════════════════════════════════════
            LOW STOCK ALERT BANNER
        ═══════════════════════════════════════════ */}
        {lowStockCount > 0 && (
          <div className={cn(
            "flex-shrink-0 flex items-center gap-2 px-4 py-1.5 text-[12px] font-medium border-b",
            hcMode
              ? "bg-yellow-100 border-yellow-500 text-yellow-900"
              : "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-800/30 dark:text-amber-300"
          )}>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{lowStockCount} صنف وصل للحد الأدنى</span>
            <span className="text-muted-foreground mx-1">—</span>
            <button
              className="underline hover:no-underline font-semibold"
              onClick={() => { setStockFilter("low"); setPage(1); }}
            >
              عرض الأصناف الحرجة
            </button>
            <div className="flex-1" />
            <span className="text-[10px] text-muted-foreground">
              {new Date().toLocaleDateString("ar-SA", { weekday: "long", month: "short", day: "numeric" })}
            </span>
          </div>
        )}

        {/* ═══════════════════════════════════════════
            DATA GRID
        ═══════════════════════════════════════════ */}
        <div className="flex-1 overflow-auto">
          <table
            className={cn(
              "w-full border-collapse",
              hcMode ? "bg-white text-black" : "bg-card"
            )}
            style={{ minWidth: 860 }}
          >
            <colgroup>
              <col style={{ width: 78  }} />
              <col style={{ width: "auto" }} />
              <col style={{ width: 74  }} />
              <col style={{ width: 100 }} />
              <col style={{ width: 76  }} />
              <col style={{ width: 98  }} />
              <col style={{ width: 98  }} />
              <col style={{ width: 78  }} />
              <col style={{ width: 60  }} />
              <col style={{ width: 40  }} />
            </colgroup>

            {/* Sticky header */}
            <thead className="sticky top-0 z-10">
              <tr className={theadRow}>
                <th className={thCls}>الكود</th>
                <th className={thCls}>اسم الصنف</th>
                <th className={cn(thCls, "text-center")}>النوع</th>
                <th className={thCls}>التصنيف</th>
                <th className={thCls}>الوحدة</th>
                <th className={cn(thCls, "text-left ltr")}>التجزئة</th>
                <th className={cn(thCls, "text-left ltr")}>الجملة</th>
                <th className={cn(thCls, "text-left ltr")}>المخزون</th>
                <th className={cn(thCls, "text-center")}>الحالة</th>
                <th className={cn(thCls, "text-center !border-l-0 px-1")}></th>
              </tr>
            </thead>

            <tbody>
              {isLoading ? (
                <SkeletonRows />
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center">
                    <Package className="w-10 h-10 mx-auto mb-3 text-muted-foreground/25" />
                    <p className="text-[13px] text-muted-foreground mb-3">لا توجد أصناف مطابقة للفلاتر الحالية</p>
                    {activeFilters > 0 && (
                      <button onClick={clearFilters} className="text-[12px] text-primary underline hover:no-underline">
                        مسح الفلاتر
                      </button>
                    )}
                  </td>
                </tr>
              ) : visibleItems.map((product: any) => {
                const isActive = activeRowId === product.id;
                return (
                  <tr
                    key={product.id}
                    tabIndex={0}
                    className={getRowCls(product, isActive)}
                    onClick={() => setActiveRowId(prev => prev === product.id ? null : product.id)}
                    onDoubleClick={() => openEdit(product.id)}
                    onKeyDown={e => {
                      if (e.key === "Enter") openEdit(product.id);
                      if (e.key === " ") { e.preventDefault(); setActiveRowId(product.id); }
                    }}
                  >
                    {/* الكود */}
                    <td className={cn(tdCls, "font-mono text-[11px] text-primary font-medium")}>
                      {product.code}
                    </td>

                    {/* الاسم */}
                    <td className={tdCls}>
                      <div className="min-w-0">
                        <div className={cn(
                          "font-medium truncate leading-tight",
                          hcMode ? "text-[13px] text-black" : "text-[12px] text-foreground"
                        )}>
                          {product.nameAr}
                        </div>
                        {product.nameEn && (
                          <div className="text-[10px] text-muted-foreground truncate" dir="ltr">
                            {product.nameEn}
                          </div>
                        )}
                        {product.sku && (
                          <div className={cn("text-[10px] font-mono", hcMode ? "text-gray-500" : "text-muted-foreground/50")}>
                            {product.sku}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* النوع */}
                    <td className={cn(tdCls, "text-center")}>
                      <TypePill type={product.itemType || "stock"} />
                    </td>

                    {/* التصنيف */}
                    <td className={cn(tdCls, "text-[11px]", hcMode ? "text-gray-700" : "text-muted-foreground")}>
                      {product.categoryName ?? <span className="text-muted-foreground/30">—</span>}
                    </td>

                    {/* الوحدة */}
                    <td className={cn(tdCls, "text-[11px]", hcMode ? "text-gray-600" : "text-muted-foreground")}>
                      {product.baseUnitName || "قطعة"}
                    </td>

                    {/* سعر التجزئة */}
                    <td className={cn(tdCls, "text-left font-mono tabular-nums text-[12px]", hcMode ? "text-black font-bold" : "text-foreground font-semibold")}>
                      {fmt(product.retailPrice)}
                    </td>

                    {/* سعر الجملة */}
                    <td className={cn(tdCls, "text-left font-mono tabular-nums text-[12px]", hcMode ? "text-gray-600" : "text-muted-foreground")}>
                      {product.wholesalePrice ? fmt(product.wholesalePrice) : <span className="text-muted-foreground/30">—</span>}
                    </td>

                    {/* المخزون */}
                    <td className={cn(tdCls, "text-left text-[12px]")}>
                      <StockCell product={product} hcMode={hcMode} />
                    </td>

                    {/* الحالة */}
                    <td className={cn(tdCls, "text-center")}>
                      {product.isActive ? (
                        <span className={cn(
                          "inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-full leading-none",
                          hcMode
                            ? "bg-black text-white border border-black"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"
                        )}>نشط</span>
                      ) : (
                        <span className={cn(
                          "inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-full leading-none",
                          hcMode ? "bg-gray-200 text-gray-600 border border-gray-400" : "bg-slate-100 text-slate-500"
                        )}>معطل</span>
                      )}
                    </td>

                    {/* Row actions */}
                    <td className={cn(tdCls, "text-center !border-l-0 px-1")}>
                      <RowActions
                        product={product}
                        onEdit={() => openEdit(product.id)}
                        onDeactivate={() => deactivateMutation.mutate({ id: product.id })}
                        onActivate={() => activateMutation.mutate({ id: product.id, isActive: true })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ═══════════════════════════════════════════
            STATUS BAR + PAGINATION
        ═══════════════════════════════════════════ */}
        <div className={cn(
          "flex-shrink-0 flex items-center gap-3 px-4 py-1.5 border-t text-[11px]",
          hcMode
            ? "bg-gray-100 border-gray-400 text-gray-700"
            : "bg-background border-border text-muted-foreground"
        )}>
          {/* Record count */}
          <span className="font-mono tabular-nums">
            {visibleItems.length} من {data?.total ?? 0} صنف
            {activeFilters > 0 && (
              <span className={cn("mr-1", hcMode ? "text-yellow-700" : "text-amber-600")}>(مفلتر)</span>
            )}
          </span>

          {/* Active selection hint */}
          {activeRowId !== null && (
            <span className={cn(
              "px-1.5 py-0.5 rounded text-[10px] font-medium",
              hcMode ? "bg-yellow-200 text-black" : "bg-primary/10 text-primary"
            )}>
              صف محدد — اضغط Enter للتعديل
            </span>
          )}

          <div className="flex-1" />

          {/* Pagination */}
          {data && data.total > 50 && (
            <div className="flex items-center gap-1">
              <button
                disabled={page === 1}
                onClick={() => setPage(p => p - 1)}
                className={cn(
                  "flex items-center gap-1 px-2 py-1 rounded border transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                  hcMode ? "border-gray-400 bg-white hover:bg-gray-100" : "border-border bg-background hover:bg-muted"
                )}
              >
                <ArrowRight className="w-3 h-3" />السابق
              </button>
              <span className="font-mono px-2 tabular-nums">{page} / {totalPages}</span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => p + 1)}
                className={cn(
                  "flex items-center gap-1 px-2 py-1 rounded border transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                  hcMode ? "border-gray-400 bg-white hover:bg-gray-100" : "border-border bg-background hover:bg-muted"
                )}
              >
                التالي<ArrowLeft className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Keyboard hints — desktop only */}
          <div className="hidden lg:flex items-center gap-2 text-[10px] text-muted-foreground/50">
            {(["F1 — جديد", "F6 — بحث", "↵ — فتح", "⊞ — تحديد"] as string[]).map(hint => {
              const [key, label] = hint.split(" — ");
              return (
                <span key={hint} className="flex items-center gap-1">
                  <kbd className={cn("px-1 rounded border font-mono text-[9px]", hcMode ? "border-gray-400 bg-white" : "border-border bg-muted/60")}>{key}</kbd>
                  {label}
                </span>
              );
            })}
          </div>
        </div>

      </div>
    </ERPLayout>
  );
}
