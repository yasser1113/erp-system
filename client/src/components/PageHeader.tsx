/**
 * PageHeader — Unified Screen Header Component
 * =============================================
 * Provides a consistent top action bar across all ERP modules.
 * Usage:
 *   <PageHeader
 *     title="فواتير المبيعات"
 *     subtitle="1,234 فاتورة"
 *     onNew={() => navigate('/sales/new')}
 *     onPrint={() => window.print()}
 *     onSearch={() => searchRef.current?.focus()}
 *   />
 */
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Plus,
  Save,
  Edit2,
  Printer,
  Search,
  Trash2,
  RefreshCw,
  CheckCircle2,
  X,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface PageHeaderAction {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  variant?: "default" | "outline" | "destructive" | "ghost" | "secondary";
  disabled?: boolean;
  loading?: boolean;
  shortcut?: string;
  className?: string;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** New button */
  onNew?: () => void;
  newLabel?: string;
  /** Save button */
  onSave?: () => void;
  saveLabel?: string;
  isSaving?: boolean;
  /** Edit button */
  onEdit?: () => void;
  editLabel?: string;
  isEditing?: boolean;
  /** Print button */
  onPrint?: () => void;
  printLabel?: string;
  /** Search button */
  onSearch?: () => void;
  searchLabel?: string;
  /** Delete button */
  onDelete?: () => void;
  /** Cancel / close */
  onCancel?: () => void;
  /** Extra custom actions */
  extraActions?: PageHeaderAction[];
  /** Extra React nodes (e.g. filters) placed after action buttons */
  children?: React.ReactNode;
  className?: string;
}

export default function PageHeader({
  title,
  subtitle,
  onNew,
  newLabel = "جديد",
  onSave,
  saveLabel = "حفظ",
  isSaving = false,
  onEdit,
  editLabel = "تعديل",
  isEditing = false,
  onPrint,
  printLabel = "طباعة",
  onSearch,
  searchLabel = "بحث",
  onDelete,
  onCancel,
  extraActions = [],
  children,
  className,
}: PageHeaderProps) {
  // Collect all standard actions
  const primaryActions: PageHeaderAction[] = [];
  const secondaryActions: PageHeaderAction[] = [];

  if (onNew) {
    primaryActions.push({
      label: newLabel,
      icon: Plus,
      onClick: onNew,
      variant: "default",
      shortcut: "Ctrl+N",
    });
  }
  if (onSave) {
    primaryActions.push({
      label: isSaving ? "جاري الحفظ..." : saveLabel,
      icon: CheckCircle2,
      onClick: onSave,
      variant: "outline",
      disabled: isSaving,
      loading: isSaving,
      shortcut: "Ctrl+S",
    });
  }
  if (onEdit) {
    primaryActions.push({
      label: editLabel,
      icon: Edit2,
      onClick: onEdit,
      variant: "outline",
      className: isEditing ? "bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100" : "",
      shortcut: "Ctrl+E",
    });
  }
  if (onPrint) {
    primaryActions.push({
      label: printLabel,
      icon: Printer,
      onClick: onPrint,
      variant: "outline",
      shortcut: "Ctrl+P",
    });
  }
  if (onSearch) {
    secondaryActions.push({
      label: searchLabel,
      icon: Search,
      onClick: onSearch,
      variant: "outline",
      shortcut: "F2",
    });
  }
  if (onDelete) {
    secondaryActions.push({
      label: "حذف",
      icon: Trash2,
      onClick: onDelete,
      variant: "outline",
      className: "text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5",
    });
  }
  if (onCancel) {
    secondaryActions.push({
      label: "إلغاء",
      icon: X,
      onClick: onCancel,
      variant: "ghost",
      shortcut: "Esc",
    });
  }

  // Merge extra actions
  const allSecondary = [...secondaryActions, ...extraActions];

  return (
    <div className={cn(
      "flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5",
      className
    )}>
      {/* Title + Subtitle */}
      <div className="min-w-0">
        <h1 className="text-lg font-bold text-foreground leading-tight truncate">{title}</h1>
        {subtitle && (
          <p className="text-muted-foreground text-sm mt-0.5">{subtitle}</p>
        )}
      </div>

      {/* Action Bar */}
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        {/* Primary actions */}
        {primaryActions.map((action, i) => {
          const Icon = action.icon;
          return (
            <Button
              key={i}
              size="sm"
              variant={action.variant || "outline"}
              onClick={action.onClick}
              disabled={action.disabled}
              title={action.shortcut}
              className={cn("h-8 gap-1.5 text-xs font-medium", action.className)}
            >
              {Icon && <Icon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{action.label}</span>
              <span className="sm:hidden">{action.label}</span>
            </Button>
          );
        })}

        {/* Secondary actions — show inline if ≤ 2, else in dropdown */}
        {allSecondary.length > 0 && allSecondary.length <= 2 && allSecondary.map((action, i) => {
          const Icon = action.icon;
          return (
            <Button
              key={i}
              size="sm"
              variant={action.variant || "outline"}
              onClick={action.onClick}
              disabled={action.disabled}
              title={action.shortcut}
              className={cn("h-8 gap-1.5 text-xs font-medium", action.className)}
            >
              {Icon && <Icon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{action.label}</span>
            </Button>
          );
        })}

        {allSecondary.length > 2 && (
          <>
            {/* Show first secondary inline */}
            {allSecondary.slice(0, 1).map((action, i) => {
              const Icon = action.icon;
              return (
                <Button
                  key={i}
                  size="sm"
                  variant={action.variant || "outline"}
                  onClick={action.onClick}
                  disabled={action.disabled}
                  title={action.shortcut}
                  className={cn("h-8 gap-1.5 text-xs font-medium", action.className)}
                >
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{action.label}</span>
                </Button>
              );
            })}
            {/* Rest in dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="h-8 w-8 p-0">
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {allSecondary.slice(1).map((action, i) => {
                  const Icon = action.icon;
                  return (
                    <DropdownMenuItem
                      key={i}
                      onClick={action.onClick}
                      disabled={action.disabled}
                      className={cn(action.className)}
                    >
                      {Icon && <Icon className="w-4 h-4 ml-2" />}
                      {action.label}
                      {action.shortcut && (
                        <span className="mr-auto text-xs text-muted-foreground">{action.shortcut}</span>
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        {/* Extra children (e.g. filter dropdowns) */}
        {children}
      </div>
    </div>
  );
}
