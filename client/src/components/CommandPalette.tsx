/**
 * Global Command Palette — Ctrl+K
 * ─────────────────────────────────────────────────────────────────────────────
 * Features:
 *  - Multi-token unordered search
 *  - Role-aware filtering (server-side)
 *  - Keyboard navigation (↑↓ Enter Esc)
 *  - Real-time suggestions (debounced 80ms)
 *  - Grouped results: Commands | Items | Customers | Invoices | Suppliers
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  LayoutDashboard, ShoppingCart, FileText, Package, Box, Users, Truck,
  CreditCard, BookOpen, ArrowLeftRight, UserCog, TrendingUp, Clock,
  ShieldCheck, CheckSquare, BarChart2, Shield, FileSearch, Plus,
  UserPlus, PackagePlus, BookPlus, Settings, Bell, User, Search,
  Command, ChevronRight, Loader2, AlertCircle,
} from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// Icon map
// ─────────────────────────────────────────────────────────────────────────────
const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, ShoppingCart, FileText, Package, Box, Users, Truck,
  CreditCard, BookOpen, ArrowLeftRight, UserCog, TrendingUp, Clock,
  ShieldCheck, CheckSquare, BarChart2, Shield, FileSearch, Plus,
  UserPlus, PackagePlus, BookPlus, Settings, Bell, User, Search,
};

function getIcon(name: string) {
  return ICON_MAP[name] ?? Box;
}

// ─────────────────────────────────────────────────────────────────────────────
// Category labels
// ─────────────────────────────────────────────────────────────────────────────
const CATEGORY_LABELS: Record<string, string> = {
  screen: "الشاشات",
  report: "التقارير",
  action: "الإجراءات",
  customer: "العملاء",
  supplier: "الموردون",
  item: "الأصناف",
  invoice: "الفواتير",
  command: "الأوامر",
};

const CATEGORY_ORDER = ["action", "screen", "report", "item", "customer", "invoice", "supplier"];

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface PaletteResult {
  type: string;
  id: string;
  label: string;
  labelEn: string;
  category: string;
  path?: string;
  icon: string;
  shortcut?: string | null;
  meta?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Debounce hook
// ─────────────────────────────────────────────────────────────────────────────
function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [, navigate] = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const debouncedQuery = useDebounce(query, 80);

  // Quick access (no query)
  const { data: quickData, isLoading: quickLoading } = trpc.commandPalette.getQuickAccess.useQuery(
    undefined,
    { enabled: open, staleTime: 30_000 }
  );

  // Search results (with query)
  const { data: searchData, isLoading: searchLoading } = trpc.commandPalette.search.useQuery(
    { query: debouncedQuery, limit: 25 },
    { enabled: open && debouncedQuery.length >= 1, staleTime: 0 }
  );

  // Determine displayed results
  const results: PaletteResult[] = debouncedQuery.length === 0
    ? (quickData?.quickAccess ?? []) as PaletteResult[]
    : (searchData?.results ?? []) as PaletteResult[];

  const isLoading = debouncedQuery.length === 0 ? quickLoading : searchLoading;

  // Group results by category
  const grouped = results.reduce<Record<string, PaletteResult[]>>((acc, item) => {
    const cat = item.category;
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  // Flat list for keyboard navigation
  const flatResults = CATEGORY_ORDER
    .flatMap(cat => grouped[cat] ?? [])
    .concat(
      Object.keys(grouped)
        .filter(k => !CATEGORY_ORDER.includes(k))
        .flatMap(k => grouped[k])
    );

  // Reset on open/close
  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Reset selection when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  // Scroll selected item into view
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  // Navigate to result
  const handleSelect = useCallback((result: PaletteResult) => {
    if (result.path) {
      navigate(result.path);
    }
    onClose();
  }, [navigate, onClose]);

  // Keyboard handler
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelectedIndex(i => Math.min(i + 1, flatResults.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setSelectedIndex(i => Math.max(i - 1, 0));
        break;
      case "Enter":
        e.preventDefault();
        if (flatResults[selectedIndex]) {
          handleSelect(flatResults[selectedIndex]);
        }
        break;
      case "Escape":
        e.preventDefault();
        onClose();
        break;
    }
  }, [flatResults, selectedIndex, handleSelect, onClose]);

  if (!open) return null;

  // Performance info
  const perfMs = searchData?.performanceMs;
  const withinTarget = searchData?.withinTarget;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Palette container */}
      <div
        className="fixed inset-x-0 top-[10%] z-50 mx-auto w-full max-w-2xl px-4"
        role="dialog"
        aria-modal="true"
        aria-label="لوحة الأوامر العالمية"
      >
        <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">

          {/* Search input */}
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="ابحث في الشاشات، التقارير، العملاء، الأصناف، الفواتير..."
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
              dir="rtl"
              autoComplete="off"
              spellCheck={false}
            />
            {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground sm:inline">
              Esc
            </kbd>
          </div>

          {/* Results */}
          <div
            ref={listRef}
            className="max-h-[60vh] overflow-y-auto overscroll-contain"
          >
            {flatResults.length === 0 && !isLoading && (
              <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
                <AlertCircle className="h-8 w-8 opacity-40" />
                <p className="text-sm">
                  {query.length > 0
                    ? `لا توجد نتائج لـ "${query}"`
                    : "لا توجد أوامر متاحة"}
                </p>
              </div>
            )}

            {CATEGORY_ORDER.map(cat => {
              const items = grouped[cat];
              if (!items?.length) return null;
              return (
                <CategoryGroup
                  key={cat}
                  label={CATEGORY_LABELS[cat] ?? cat}
                  items={items}
                  flatResults={flatResults}
                  selectedIndex={selectedIndex}
                  onSelect={handleSelect}
                  onHover={setSelectedIndex}
                />
              );
            })}

            {/* Any remaining categories not in CATEGORY_ORDER */}
            {Object.keys(grouped)
              .filter(k => !CATEGORY_ORDER.includes(k))
              .map(cat => {
                const items = grouped[cat];
                if (!items?.length) return null;
                return (
                  <CategoryGroup
                    key={cat}
                    label={CATEGORY_LABELS[cat] ?? cat}
                    items={items}
                    flatResults={flatResults}
                    selectedIndex={selectedIndex}
                    onSelect={handleSelect}
                    onHover={setSelectedIndex}
                  />
                );
              })}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-border px-4 py-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-muted px-1 py-0.5">↑↓</kbd>
                للتنقل
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-muted px-1 py-0.5">↵</kbd>
                للفتح
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-border bg-muted px-1 py-0.5">Esc</kbd>
                للإغلاق
              </span>
            </div>
            <div className="flex items-center gap-2">
              {perfMs !== undefined && (
                <span className={withinTarget ? "text-green-500" : "text-yellow-500"}>
                  {perfMs}ms
                </span>
              )}
              {searchData?.userRole && (
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono">
                  {searchData.userRole}
                </span>
              )}
              <Command className="h-3 w-3" />
              <span>K</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Category Group
// ─────────────────────────────────────────────────────────────────────────────
interface CategoryGroupProps {
  label: string;
  items: PaletteResult[];
  flatResults: PaletteResult[];
  selectedIndex: number;
  onSelect: (item: PaletteResult) => void;
  onHover: (index: number) => void;
}

function CategoryGroup({ label, items, flatResults, selectedIndex, onSelect, onHover }: CategoryGroupProps) {
  return (
    <div>
      <div className="sticky top-0 bg-background/95 backdrop-blur-sm px-4 py-1.5">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
      </div>
      {items.map(item => {
        const flatIndex = flatResults.findIndex(r => r.id === item.id);
        const isSelected = flatIndex === selectedIndex;
        const Icon = getIcon(item.icon);

        return (
          <button
            key={item.id}
            data-index={flatIndex}
            onClick={() => onSelect(item)}
            onMouseEnter={() => onHover(flatIndex)}
            className={`flex w-full items-center gap-3 px-4 py-2.5 text-right transition-colors ${
              isSelected
                ? "bg-primary/10 text-primary"
                : "text-foreground hover:bg-muted/50"
            }`}
          >
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              isSelected ? "bg-primary/20" : "bg-muted"
            }`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0 text-right">
              <div className="truncate text-sm font-medium">{item.label}</div>
              {item.meta && (
                <div className="truncate text-xs text-muted-foreground">{item.meta}</div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {item.shortcut && (
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  {item.shortcut}
                </kbd>
              )}
              {isSelected && <ChevronRight className="h-4 w-4 text-primary" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useCommandPalette
// ─────────────────────────────────────────────────────────────────────────────
export function useCommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setOpen(prev => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return {
    open,
    setOpen,
    toggle: () => setOpen(prev => !prev),
    close: () => setOpen(false),
  };
}
