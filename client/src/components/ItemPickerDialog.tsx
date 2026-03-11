/**
 * ItemPickerDialog — Item search overlay for Sales Invoice (F6)
 * - Opens as a modal overlay (no route navigation)
 * - Uses existing trpc.products.list API
 * - Shows available stock from trpc.inventory.getStock (batched, single query per warehouse)
 * - Keyboard navigation: ↑↓ Enter Esc
 * - Pre-fills search from barcode input value
 * - UI ONLY — no backend/schema/router changes
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Package, Gift, Wrench, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PickedItem {
  id: number;
  code: string;
  nameAr: string;
  nameEn?: string;
  barcode?: string;
  retailPrice: number;
  sellingPrice?: number;
  costPrice: number;
  taxRate: number;
  unitId?: number;
  unitName?: string;
  itemType?: string;
  vatType?: string;
  meta?: Record<string, any>;
}

interface ItemPickerDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: PickedItem) => void;
  initialSearch?: string;
  /** warehouseId from invoice header — used to show available stock */
  warehouseId?: number;
}

function formatQty(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v);
}

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

export default function ItemPickerDialog({
  open,
  onClose,
  onSelect,
  initialSearch = "",
  warehouseId,
}: ItemPickerDialogProps) {
  const [search, setSearch] = useState(initialSearch);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset search when dialog opens
  useEffect(() => {
    if (open) {
      setSearch(initialSearch);
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, initialSearch]);

  // ── Products list (existing query) ───────────────────────────────────────
  const { data, isFetching } = trpc.products.list.useQuery(
    { search: search.trim() || undefined, limit: 30, isActive: true },
    { enabled: open, staleTime: 15_000 }
  );

  // ── Stock batch query (single call per warehouse, not N+1) ────────────────
  // trpc.inventory.getStock({ warehouseId }) returns all inventory rows for the warehouse
  // We build a Map<productId, quantity> for O(1) lookup per row
  const { data: stockData } = trpc.inventory.getStock.useQuery(
    { warehouseId: warehouseId ?? undefined },
    {
      enabled: open && !!warehouseId,
      staleTime: 30_000,
    }
  );

  // Build productId → quantity map from batch result
  const stockMap = useMemo<Map<number, number>>(() => {
    const m = new Map<number, number>();
    if (!stockData) return m;
    for (const row of stockData as any[]) {
      if (row.productId != null) {
        m.set(Number(row.productId), Number(row.quantity ?? 0));
      }
    }
    return m;
  }, [stockData]);

  const items: PickedItem[] = (data?.items ?? []).map((p: any) => ({
    id: p.id,
    code: p.code || "",
    nameAr: p.nameAr || "",
    nameEn: p.nameEn || "",
    barcode: p.barcode || "",
    retailPrice: Number(p.retailPrice ?? p.sellingPrice ?? 0),
    sellingPrice: Number(p.sellingPrice ?? p.retailPrice ?? 0),
    costPrice: Number(p.costPrice ?? 0),
    taxRate: Number(p.taxRate ?? 15),
    unitId: p.unitId,
    unitName: p.unitName || "وحدة",
    itemType: p.itemType || "product",
    vatType: p.vatType || (Number(p.taxRate ?? 15) > 0 ? "STANDARD_15" : "ZERO_RATED"),
    meta: p,
  }));

  // Clamp activeIdx
  useEffect(() => {
    setActiveIdx(i => Math.min(i, Math.max(0, items.length - 1)));
  }, [items.length]);

  // Scroll active into view
  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.querySelector(`[data-idx="${activeIdx}"]`) as HTMLElement;
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[activeIdx]) {
        onSelect(items[activeIdx]);
        onClose();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }, [items, activeIdx, onSelect, onClose]);

  const handleSelect = useCallback((item: PickedItem) => {
    onSelect(item);
    onClose();
  }, [onSelect, onClose]);

  const getIcon = (itemType?: string) => {
    if (itemType === "bundle") return <Gift className="h-4 w-4 text-purple-500 flex-shrink-0" />;
    if (itemType === "service") return <Wrench className="h-4 w-4 text-blue-500 flex-shrink-0" />;
    return <Package className="h-4 w-4 text-green-500 flex-shrink-0" />;
  };

  // Determine if we should show the stock column
  const showStock = !!warehouseId;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent
        className="max-w-2xl w-full p-0 gap-0 overflow-hidden"
        style={{ maxHeight: "80vh" }}
        dir="rtl"
      >
        <DialogHeader className="px-4 pt-4 pb-2 border-b">
          <DialogTitle className="text-right text-base font-bold">
            اختيار صنف (F6)
          </DialogTitle>
          <div className="relative mt-2">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              ref={inputRef}
              value={search}
              onChange={e => { setSearch(e.target.value); setActiveIdx(0); }}
              onKeyDown={handleKeyDown}
              placeholder="بحث بالاسم أو الكود أو الباركود..."
              className="pr-9 h-10 text-[15px] font-medium"
              autoComplete="off"
              dir="rtl"
            />
            {isFetching && (
              <div className="absolute left-3 top-1/2 -translate-y-1/2">
                <Spinner className="w-4 h-4" />
              </div>
            )}
          </div>
        </DialogHeader>

        {/* Items list */}
        <div
          ref={listRef}
          className="overflow-y-auto"
          style={{ maxHeight: "calc(80vh - 130px)" }}
        >
          {items.length === 0 && !isFetching && (
            <div className="py-8 text-center text-muted-foreground text-sm">
              {search.trim() ? "لا توجد نتائج للبحث" : "اكتب للبحث عن صنف..."}
            </div>
          )}
          {items.map((item, idx) => {
            // Available stock: from batch map (O(1) lookup)
            const availQty = showStock ? (stockMap.has(item.id) ? stockMap.get(item.id)! : null) : null;
            const isOutOfStock = availQty !== null && availQty <= 0;

            return (
              <div
                key={item.id}
                data-idx={idx}
                className={cn(
                  "flex items-center gap-3 px-4 py-2.5 cursor-pointer border-b border-border/50 transition-colors",
                  idx === activeIdx ? "bg-primary/10 border-r-4 border-r-primary" : "hover:bg-muted/40"
                )}
                onMouseDown={() => handleSelect(item)}
                onMouseEnter={() => setActiveIdx(idx)}
              >
                {getIcon(item.itemType)}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[15px] text-foreground truncate">{item.nameAr}</span>
                    {item.nameEn && (
                      <span className="text-xs text-muted-foreground truncate hidden sm:inline">{item.nameEn}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground font-mono">{item.code}</span>
                    {item.barcode && (
                      <span className="text-xs text-muted-foreground">· {item.barcode}</span>
                    )}
                  </div>
                </div>

                {/* Available stock column */}
                {showStock && (
                  <div className="shrink-0 text-center min-w-[56px]">
                    <div className="text-[10px] text-muted-foreground mb-0.5">المتاح</div>
                    {availQty === null ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <span
                        className={cn(
                          "text-[13px] font-bold tabular-nums",
                          isOutOfStock ? "text-red-600" : "text-foreground"
                        )}
                      >
                        {formatQty(availQty)}
                      </span>
                    )}
                  </div>
                )}

                <div className="text-left shrink-0">
                  <div className="font-bold text-[15px] tabular-nums text-foreground">
                    {formatCurrency(item.retailPrice)}
                  </div>
                  <div className="text-xs text-muted-foreground">ر.س</div>
                </div>
                {item.taxRate > 0 && (
                  <Badge variant="secondary" className="text-xs shrink-0">
                    {item.taxRate}%
                  </Badge>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer hint */}
        <div className="px-4 py-2 border-t bg-muted/30 flex items-center justify-between text-xs text-muted-foreground">
          <span>↑↓ للتنقل · Enter للاختيار · Esc للإغلاق</span>
          <div className="flex items-center gap-3">
            {showStock && (
              <span className="text-red-500">● غير متوفر</span>
            )}
            <span>{items.length} صنف</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
