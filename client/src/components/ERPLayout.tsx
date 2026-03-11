import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { CommandPalette, useCommandPalette } from "@/components/CommandPalette";
import { KeyboardShortcutsHelp, useKeyboardShortcutsHelp } from "@/components/KeyboardShortcutsHelp";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  Truck,
  BookOpen,
  BarChart3,
  Settings,
  Bell,
  LogOut,
  User,
  Menu,
  X,
  Warehouse,
  Receipt,
  CreditCard,
  TrendingUp,
  Shield,
  FileText,
  DollarSign,
  ClipboardList,
  Building2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Tag,
  Trash2,
  QrCode,
  UserCheck,
  Monitor,
  PieChart,
  Plus,
  ShieldCheck,
  Scale,
  Wallet,
  Rocket,
  ArrowRightLeft,
  ClipboardCheck,
  UserCog,
  ChevronDown,
  ChevronUp,
  Calculator,
  Banknote,
  TrendingDown,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

// --------- Navigation Config (defined OUTSIDE component - never recreated) ------------------------------
const NAV_GROUPS = [
  {
    id: "dashboard",
    label: "الرئيسية",
    icon: LayoutDashboard,
    items: [
      { id: "dashboard", label: "لوحة التحكم", icon: LayoutDashboard, href: "/dashboard" },
    ],
  },
  {
    id: "sales",
    label: "المبيعات",
    icon: ShoppingCart,
    items: [
      { id: "sales", label: "فواتير المبيعات", icon: Receipt, href: "/sales" },
      { id: "sales-returns", label: "مرتجعات المبيعات", icon: RotateCcw, href: "/sales?tab=returns" },
      { id: "customers", label: "العملاء", icon: Users, href: "/customers" },
      { id: "aging-report", label: "أعمار الديون (AR)", icon: Clock, href: "/aging-report" },
      { id: "receipt-voucher", label: "سندات القبض", icon: Receipt, href: "/receipt-voucher" },
      { id: "salesReps", label: "مندوبو المبيعات", icon: UserCheck, href: "/sales-reps" },
      { id: "profitability", label: "تقارير المبيعات", icon: PieChart, href: "/profitability" },
    ],
  },
  {
    id: "pos",
    label: "نقطة البيع",
    icon: Monitor,
    items: [
      { id: "pos", label: "شاشة البيع", icon: ShoppingCart, href: "/pos" },
      { id: "pos-shifts", label: "الورديات", icon: Clock, href: "/pos-reports?tab=shifts" },
      { id: "pos-reports", label: "تقارير POS", icon: PieChart, href: "/pos-reports" },
    ],
  },
  {
    id: "purchases",
    label: "المشتريات",
    icon: Truck,
    items: [
      { id: "purchases", label: "فواتير المشتريات", icon: Truck, href: "/purchases" },
      { id: "purchases-new", label: "فاتورة مشتريات جديدة", icon: Plus, href: "/purchases/new" },
      { id: "suppliers", label: "الموردون", icon: Building2, href: "/suppliers" },
      { id: "supplier-payment", label: "سند صرف مورد", icon: CreditCard, href: "/supplier-payment" },
      { id: "supplier-statement", label: "تقارير المشتريات", icon: BarChart3, href: "/supplier-statement" },
    ],
  },
  {
    id: "inventory",
    label: "المخزون",
    icon: Package,
    items: [
      { id: "products", label: "الأصناف", icon: Package, href: "/products" },
      { id: "inventory", label: "حركات المخزون", icon: TrendingUp, href: "/inventory" },
      { id: "warehouse-transfer", label: "التحويلات", icon: ArrowRightLeft, href: "/warehouse-transfer/new" },
      { id: "stock-count", label: "الجرد", icon: ClipboardCheck, href: "/stock-count/new" },
      { id: "priceLists", label: "قوائم الأسعار", icon: Tag, href: "/price-lists" },
      { id: "stock-card", label: "كارت الصنف", icon: FileText, href: "/stock-card" },
      { id: "item-movement-card", label: "حركة الصنف", icon: TrendingUp, href: "/item-movement-card" },
      { id: "disposal", label: "مذكرات الإتلاف", icon: Trash2, href: "/disposal" },
    ],
  },
  {
    id: "accounting",
    label: "المحاسبة",
    icon: BookOpen,
    items: [
      { id: "accounting", label: "القيود اليومية", icon: BookOpen, href: "/accounting" },
      { id: "receipt-voucher-acc", label: "سندات القبض", icon: Receipt, href: "/receipt-voucher" },
      { id: "payments", label: "سندات الدفع", icon: CreditCard, href: "/payments" },
      { id: "general-ledger", label: "الأستاذ العام", icon: BookOpen, href: "/general-ledger" },
      { id: "trial-balance", label: "ميزان المراجعة", icon: Scale, href: "/trial-balance" },
      { id: "journal-report", label: "تقرير اليومية", icon: FileText, href: "/journal-report" },
      { id: "cash-book", label: "دفتر النقدية والبنك", icon: Wallet, href: "/cash-book" },
      { id: "financial-reports", label: "التقارير المالية", icon: BarChart3, href: "/financial-reports" },
    ],
  },
  {
    id: "settings",
    label: "الإعدادات",
    icon: Settings,
    items: [
      { id: "settings", label: "شجرة الحسابات (COA)", icon: BookOpen, href: "/settings?tab=coa" },
      { id: "vat-zatca", label: "ضريبة القيمة المضافة", icon: ShieldCheck, href: "/vat-zatca" },
      { id: "zatca", label: "الفوترة الإلكترونية ZATCA", icon: QrCode, href: "/zatca" },
      { id: "users", label: "إدارة المستخدمين", icon: UserCog, href: "/users" },
      { id: "settings-main", label: "إعدادات النظام", icon: Settings, href: "/settings" },
      { id: "go-live", label: "تهيئة الإنتاج", icon: Rocket, href: "/go-live" },
      { id: "reports", label: "التقارير والتحليلات", icon: BarChart3, href: "/reports" },
      { id: "audit-log", label: "سجل المراجعة", icon: Shield, href: "/audit-log" },
      { id: "approvals", label: "الموافقات المعلقة", icon: CheckCircle2, href: "/approvals" },
    ],
  },
];

const SIDEBAR_COLLAPSED_KEY = "erp-sidebar-collapsed";

// --- Interfaces ---
export interface ActionBarConfig {
  onNew?: () => void;
  onSave?: () => void;
  onEdit?: () => void;
  onPrint?: () => void;
  onSearch?: () => void;
  onDelete?: () => void;
  newLabel?: string;
  saveLabel?: string;
  editLabel?: string;
  printLabel?: string;
  searchLabel?: string;
  isEditing?: boolean;
  isSaving?: boolean;
  extraActions?: React.ReactNode;
}

interface ERPLayoutProps {
  children: React.ReactNode;
  title?: string;
  actions?: ActionBarConfig;
}

// --------- Unified Action Bar ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function ERPActionBar({
  onNew, onSave, onEdit, onPrint, onSearch, onDelete,
  newLabel = "جديد", saveLabel = "حفظ", editLabel = "تعديل",
  printLabel = "طباعة", searchLabel = "بحث",
  isEditing = false, isSaving = false, extraActions,
}: ActionBarConfig) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {onNew && (
        <Button size="sm" onClick={onNew} className="h-8 gap-1.5 text-xs font-medium bg-primary hover:bg-primary/90" title="Ctrl+N">
          <Plus className="w-3.5 h-3.5" />{newLabel}
        </Button>
      )}
      {onSave && (
        <Button size="sm" variant="outline" onClick={onSave} disabled={isSaving} className="h-8 gap-1.5 text-xs font-medium" title="Ctrl+S">
          <CheckCircle2 className="w-3.5 h-3.5" />{isSaving ? "جاري الحفظ..." : saveLabel}
        </Button>
      )}
      {onEdit && (
        <Button size="sm" variant="outline" onClick={onEdit} className={cn("h-8 gap-1.5 text-xs font-medium", isEditing && "bg-amber-50 border-amber-300 text-amber-700")} title="Ctrl+E">
          <ClipboardList className="w-3.5 h-3.5" />{editLabel}
        </Button>
      )}
      {onPrint && (
        <Button size="sm" variant="outline" onClick={onPrint} className="h-8 gap-1.5 text-xs font-medium" title="Ctrl+P">
          <FileText className="w-3.5 h-3.5" />{printLabel}
        </Button>
      )}
      {onSearch && (
        <Button size="sm" variant="outline" onClick={onSearch} className="h-8 gap-1.5 text-xs font-medium" title="F2">
          <ClipboardList className="w-3.5 h-3.5" />{searchLabel}
        </Button>
      )}
      {onDelete && (
        <Button size="sm" variant="outline" onClick={onDelete} className="h-8 gap-1.5 text-xs font-medium text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5">
          <Trash2 className="w-3.5 h-3.5" />حذف
        </Button>
      )}
      {extraActions}
    </div>
  );
}

// --------- Collapsed Group Popover ------------------------------------------------------------------------------------------------------------------------------------------------------
function CollapsedGroupPopover({
  group,
  isActive,
  onNavigate,
  unreadCount,
}: {
  group: (typeof NAV_GROUPS)[number];
  isActive: (href: string) => boolean;
  onNavigate: (href: string) => void;
  unreadCount: number;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const GroupIcon = group.icon;
  const hasActiveChild = group.items.some(i => isActive(i.href));

  const handleMouseEnter = useCallback(() => setOpen(true), []);
  const handleMouseLeave = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Group icon trigger */}
      <button
        className={cn(
          "flex items-center justify-center w-10 h-10 rounded-lg mx-auto transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          hasActiveChild
            ? "bg-sidebar-primary text-sidebar-primary-foreground"
            : "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
        aria-haspopup="true"
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
        }}
        tabIndex={0}
      >
        <GroupIcon className="w-[18px] h-[18px]" />
      </button>

      {/* Popover panel */}
      {open && (
        <div
          className={cn(
            "absolute top-0 right-full mr-2 z-50",
            "bg-popover border border-border rounded-lg shadow-lg py-1.5 min-w-[180px]",
            "animate-in fade-in-0 slide-in-from-right-2 duration-150"
          )}
          role="menu"
        >
          {/* Group title */}
          <div className="px-3 py-1.5 mb-0.5 border-b border-border/50">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              {group.label}
            </span>
          </div>
          {/* Items */}
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <button
                key={item.id}
                role="menuitem"
                onClick={() => { onNavigate(item.href); setOpen(false); }}
                className={cn(
                  "flex items-center gap-2.5 w-full px-3 py-1.5 text-sm transition-colors text-right",
                  active
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                )}
              >
                <Icon className="w-[15px] h-[15px] shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === "approvals" && unreadCount > 0 && (
                  <Badge variant="destructive" className="mr-auto text-[10px] px-1.5 py-0 h-4 min-w-[16px]">
                    {unreadCount}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --------- Main ERPLayout ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export default function ERPLayout({ children, title, actions }: ERPLayoutProps) {
  const [location, setLocation] = useLocation();
  const { user, loading, isAuthenticated, logout } = useAuth();
  const commandPalette = useCommandPalette();
  const shortcutsHelp = useKeyboardShortcutsHelp();

  // ------ Collapse state - persisted in localStorage ------
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [mobileOpen, setMobileOpen] = useState(false);

  // Expanded groups (only relevant in expanded mode)
  const [expandedGroups, setExpandedGroups] = useState<string[]>(
    NAV_GROUPS.map(g => g.id)
  );

  // Persist collapse state
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "true" : "false");
    } catch { /* ignore */ }
  }, [collapsed]);

  // Auto-expand active group when navigating
  useEffect(() => {
    const activeGroup = NAV_GROUPS.find(g =>
      g.items.some(i => {
        const path = i.href.split("?")[0];
        return path !== "/" && path !== "/dashboard"
          ? location.startsWith(path)
          : location === path;
      })
    );
    if (activeGroup && !expandedGroups.includes(activeGroup.id)) {
      setExpandedGroups(prev => [...prev, activeGroup.id]);
    }
  }, [location]);

  // Close mobile on navigation
  useEffect(() => { setMobileOpen(false); }, [location]);

  // Global keyboard shortcut: Ctrl+K
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        commandPalette.toggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [commandPalette]);

  // Global keyboard shortcut: ? — show keyboard shortcuts help
  // Guard: skip when focus is inside an input/textarea so typing "?" is not intercepted
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
        e.preventDefault();
        shortcutsHelp.toggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shortcutsHelp]);

  const { data: notifData } = trpc.notifications.getUnreadCount.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 30000,
  });
  const unreadCount = notifData?.count ?? 0;

  // ------ Helpers ------
  const isActive = useCallback((href: string) => {
    const path = href.split("?")[0];
    if (path === "/dashboard") return location === "/dashboard";
    if (path === "/") return location === "/";
    return location.startsWith(path);
  }, [location]);

  const toggleGroup = useCallback((id: string) => {
    setExpandedGroups(prev =>
      prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]
    );
  }, []);

  const handleNavigate = useCallback((href: string) => {
    setLocation(href);
  }, [setLocation]);

  // ------ Loading / Auth states ------
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-muted-foreground text-lg font-medium">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-6 max-w-md p-8">
          <div className="w-20 h-20 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto">
            <Building2 className="w-10 h-10 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2">نظام ERP المتكامل</h1>
            <p className="text-muted-foreground">نظام إدارة الأعمال المحاسبي الشامل</p>
          </div>
          <Button size="lg" className="w-full text-lg" asChild>
            <a href={getLoginUrl()}>تسجيل الدخول</a>
          </Button>
        </div>
      </div>
    );
  }

  const activeItem = NAV_GROUPS.flatMap(g => g.items).find(i => isActive(i.href));
  const pageTitle = title || activeItem?.label || "لوحة التحكم";

  // ------ Sidebar Nav (shared between desktop and mobile) ------
  const SidebarNav = ({ forMobile = false }: { forMobile?: boolean }) => (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Logo + Toggle */}
      <div className={cn(
        "flex items-center border-b border-sidebar-border shrink-0 h-14",
        collapsed && !forMobile ? "justify-center px-2" : "gap-2.5 px-3"
      )}>
        <div className="w-8 h-8 bg-sidebar-primary rounded-md flex items-center justify-center shrink-0">
          <Building2 className="w-4.5 h-4.5 text-sidebar-primary-foreground" />
        </div>
        {(!collapsed || forMobile) && (
          <div className="flex-1 min-w-0">
            <h1 className="text-sidebar-foreground font-bold text-sm leading-tight truncate">نظام ERP</h1>
            <p className="text-sidebar-foreground/55 text-[11px] truncate">المحاسبي المتكامل</p>
          </div>
        )}
        {!forMobile && (
          <button
            onClick={() => setCollapsed(c => !c)}
            className={cn(
              "flex items-center justify-center w-7 h-7 rounded-md text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              collapsed ? "mx-auto" : ""
            )}
            title={collapsed ? "توسيع الشريط الجانبي" : "طي الشريط الجانبي"}
          >
            {collapsed
              ? <PanelLeftOpen className="w-4 h-4" />
              : <PanelLeftClose className="w-4 h-4" />
            }
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-2 scrollbar-thin">
        {collapsed && !forMobile ? (
          /* ------ COLLAPSED MODE ------ */
          <div className="flex flex-col items-center gap-0.5 px-1.5">
            {NAV_GROUPS.map((group) => (
              <CollapsedGroupPopover
                key={group.id}
                group={group}
                isActive={isActive}
                onNavigate={handleNavigate}
                unreadCount={unreadCount}
              />
            ))}
          </div>
        ) : (
          /* ------ EXPANDED MODE ------ */
          <div className="px-2 space-y-0.5">
            {NAV_GROUPS.map((group) => {
              const GroupIcon = group.icon;
              const isExpanded = expandedGroups.includes(group.id);
              const hasActiveChild = group.items.some(i => isActive(i.href));

              return (
                <div key={group.id} className="mb-0.5">
                  {/* Group header */}
                  <button
                    onClick={() => toggleGroup(group.id)}
                    className={cn(
                      "w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[11px] font-semibold uppercase tracking-wider transition-colors",
                      hasActiveChild
                        ? "text-sidebar-foreground bg-sidebar-accent/30"
                        : "text-sidebar-foreground/45 hover:text-sidebar-foreground/70 hover:bg-sidebar-accent/15"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <GroupIcon className={cn("w-[15px] h-[15px] shrink-0", hasActiveChild ? "text-primary" : "")} />
                      <span>{group.label}</span>
                    </div>
                    {isExpanded
                      ? <ChevronUp className="w-3 h-3 opacity-50" />
                      : <ChevronDown className="w-3 h-3 opacity-50" />
                    }
                  </button>

                  {/* Group items */}
                  {isExpanded && (
                    <div className="mt-0.5 mb-1 space-y-px">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.href);
                        return (
                          <Link key={item.id} href={item.href}>
                            <div className={cn(
                              "flex items-center gap-2.5 px-2.5 py-1.5 rounded-md cursor-pointer transition-all text-[13px] relative",
                              active
                                ? "bg-sidebar-primary text-sidebar-primary-foreground font-medium"
                                : "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                            )}>
                              {/* Active indicator */}
                              {active && (
                                <span className="absolute right-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-sidebar-primary-foreground/60 rounded-full" />
                              )}
                              <Icon className={cn("w-[15px] h-[15px] shrink-0", active ? "" : "opacity-70")} />
                              <span className="truncate flex-1">{item.label}</span>
                              {item.id === "approvals" && unreadCount > 0 && (
                                <Badge variant="destructive" className="mr-auto text-[10px] px-1.5 py-0 h-4 min-w-[16px]">
                                  {unreadCount}
                                </Badge>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {/* User Profile */}
      <div className={cn(
        "border-t border-sidebar-border p-2 shrink-0",
        collapsed && !forMobile ? "flex justify-center" : ""
      )}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={cn(
              "flex items-center rounded-lg hover:bg-sidebar-accent transition-colors w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              collapsed && !forMobile ? "justify-center p-2" : "gap-2.5 p-2"
            )}>
              <Avatar className="w-7 h-7 shrink-0">
                <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-xs font-bold">
                  {user?.name?.charAt(0) || "م"}
                </AvatarFallback>
              </Avatar>
              {(!collapsed || forMobile) && (
                <div className="flex-1 text-right overflow-hidden">
                  <p className="text-sidebar-foreground text-[13px] font-medium truncate leading-tight">{user?.name || "مستخدم"}</p>
                  <p className="text-sidebar-foreground/50 text-[11px] truncate">
                    {user?.role === "admin" ? "مدير النظام" :
                     user?.role === "accountant" ? "محاسب" :
                     user?.role === "sales" ? "مبيعات" :
                     user?.role === "warehouse" ? "مستودع" : "مستخدم"}
                  </p>
                </div>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <User className="w-4 h-4 ml-2" />الإعدادات
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
              <LogOut className="w-4 h-4 ml-2" />تسجيل الخروج
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  return (
    <>
      <CommandPalette open={commandPalette.open} onClose={commandPalette.close} />
      <KeyboardShortcutsHelp open={shortcutsHelp.open} onClose={shortcutsHelp.close} />
      <div className="flex h-screen bg-background overflow-hidden" dir="rtl">

        {/* ------ Desktop Sidebar (CSS transition - no remount) ------ */}
        <aside
          className={cn(
            "hidden lg:flex flex-col bg-sidebar border-l border-sidebar-border shrink-0 overflow-hidden",
            "transition-[width] duration-200 ease-in-out"
          )}
          style={{ width: collapsed ? "70px" : "240px" }}
        >
          <SidebarNav />
        </aside>

        {/* ------ Mobile Sidebar Overlay ------ */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
            <aside className="absolute right-0 top-0 bottom-0 w-60 bg-sidebar flex flex-col border-l border-sidebar-border">
              <div className="flex items-center justify-between px-3 py-2.5 border-b border-sidebar-border">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 bg-sidebar-primary rounded-md flex items-center justify-center">
                    <Building2 className="w-4 h-4 text-sidebar-primary-foreground" />
                  </div>
                  <span className="text-sidebar-foreground font-bold text-sm">نظام ERP</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="text-sidebar-foreground/60 hover:text-sidebar-foreground p-1 rounded-md hover:bg-sidebar-accent">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <SidebarNav forMobile />
            </aside>
          </div>
        )}

        {/* ------ Main Content (never remounts) ------ */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">

          {/* ------ Top Header ------ */}
          <header className="h-14 bg-card border-b border-border flex items-center justify-between px-4 shrink-0 gap-3">
            {/* Left: Mobile toggle + Page title */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
              <h2 className="text-foreground font-semibold text-sm truncate hidden sm:block">
                {pageTitle}
              </h2>
            </div>

            {/* Center: Action Bar */}
            {actions && (
              <div className="flex-1 flex justify-center">
                <ERPActionBar {...actions} />
              </div>
            )}

            {/* Right: Tools */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={commandPalette.toggle}
                className="hidden sm:flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted transition-colors"
                title="لوحة الأوامر (Ctrl+K)"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>بحث سريع</span>
                <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono text-[10px]">Ctrl K</kbd>
              </button>
              <button
                onClick={commandPalette.toggle}
                className="sm:hidden flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors"
              >
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
              </button>

              <Link href="/alerts-center">
                <button className="relative flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors">
                  <Bell className="w-4 h-4 text-muted-foreground" />
                  {unreadCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-destructive text-destructive-foreground text-[10px] rounded-full flex items-center justify-center font-bold">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>
              </Link>

              <div className="hidden lg:flex items-center gap-1 text-muted-foreground text-xs bg-muted/50 rounded-lg px-2.5 py-1.5 border border-border/50">
                <Clock className="w-3 h-3" />
                <span>{new Date().toLocaleDateString("ar-SA", { weekday: "short", year: "numeric", month: "short", day: "numeric" })}</span>
              </div>
            </div>
          </header>

          {/* ------ Page Content ------ */}
          <main className="flex-1 overflow-hidden bg-background">
            {children}
          </main>
        </div>
      </div>
    </>
  );
}
