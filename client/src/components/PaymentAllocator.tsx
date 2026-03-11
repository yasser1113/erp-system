/**
 * PaymentAllocator — Payment Screen UX
 *
 * Features:
 * - Shows customer outstanding balance
 * - Lists all unpaid/partial invoices
 * - Auto FIFO allocate button
 * - Manual allocation per invoice
 * - Immediate reconciliation preview
 */
import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import { AlertCircle, Zap, List, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
function formatDate(d: any) {
  if (!d) return "";
  return new Date(d).toLocaleDateString("ar-SA");
}

export interface AllocationLine {
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: any;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  allocatedAmount: number;
}

interface PaymentAllocatorProps {
  partyType: "customer" | "supplier";
  partyId: number;
  paymentAmount: number;
  onAllocationsChange: (allocations: AllocationLine[]) => void;
  readOnly?: boolean;
}

export default function PaymentAllocator({
  partyType,
  partyId,
  paymentAmount,
  onAllocationsChange,
  readOnly = false,
}: PaymentAllocatorProps) {
  const [allocations, setAllocations] = useState<AllocationLine[]>([]);
  const [mode, setMode] = useState<"fifo" | "manual">("fifo");

  const { data: unpaidInvoices, isLoading } = trpc.payments.getUnpaidInvoices.useQuery(
    { partyType, partyId },
    { enabled: partyId > 0, staleTime: 10_000 }
  );

  const { data: partyData } = partyType === "customer"
    ? trpc.customers.getById.useQuery(partyId, { enabled: partyId > 0 })
    : trpc.suppliers.getById.useQuery(partyId, { enabled: partyId > 0 });

  // Initialize allocations when invoices load
  useEffect(() => {
    if (!unpaidInvoices) return;
    const lines: AllocationLine[] = unpaidInvoices.map((inv: any) => ({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      totalAmount: Number(inv.totalAmount),
      paidAmount: Number(inv.paidAmount),
      remainingAmount: Number(inv.remainingAmount),
      allocatedAmount: 0,
    }));
    setAllocations(lines);
  }, [unpaidInvoices]);

  // FIFO auto-allocation
  const applyFIFO = () => {
    let remaining = paymentAmount;
    const updated = allocations.map(line => {
      if (remaining <= 0) return { ...line, allocatedAmount: 0 };
      const alloc = Math.min(remaining, line.remainingAmount);
      remaining -= alloc;
      return { ...line, allocatedAmount: Math.round(alloc * 100) / 100 };
    });
    setAllocations(updated);
    onAllocationsChange(updated.filter(l => l.allocatedAmount > 0));
  };

  // Manual allocation change
  const handleManualChange = (invoiceId: number, value: string) => {
    const num = parseFloat(value) || 0;
    const updated = allocations.map(line =>
      line.invoiceId === invoiceId
        ? { ...line, allocatedAmount: Math.min(num, line.remainingAmount) }
        : line
    );
    setAllocations(updated);
    onAllocationsChange(updated.filter(l => l.allocatedAmount > 0));
  };

  // Clear all
  const clearAll = () => {
    const updated = allocations.map(l => ({ ...l, allocatedAmount: 0 }));
    setAllocations(updated);
    onAllocationsChange([]);
  };

  const totalAllocated = useMemo(
    () => allocations.reduce((s, l) => s + l.allocatedAmount, 0),
    [allocations]
  );
  const unallocated = paymentAmount - totalAllocated;
  const outstanding = partyData ? Number((partyData as any).balance || 0) : 0;

  if (partyId <= 0) return null;

  return (
    <Card className="border-border">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold flex items-center justify-between" dir="rtl">
          <span className="flex items-center gap-2">
            <List className="w-4 h-4 text-primary" />
            توزيع الدفعة على الفواتير
          </span>
          {outstanding > 0 && (
            <Badge variant="destructive" className="text-xs">
              مديونية: {formatCurrency(outstanding)} ر.س
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent dir="rtl" className="space-y-3">
        {/* Summary row */}
        <div className="flex items-center justify-between text-sm bg-muted/50 rounded-lg p-3">
          <div className="space-y-0.5">
            <p className="text-muted-foreground text-xs">مبلغ الدفعة</p>
            <p className="font-bold text-base">{formatCurrency(paymentAmount)} ر.س</p>
          </div>
          <div className="space-y-0.5 text-center">
            <p className="text-muted-foreground text-xs">موزَّع</p>
            <p className={cn("font-bold text-base", totalAllocated > 0 ? "text-green-600" : "text-muted-foreground")}>
              {formatCurrency(totalAllocated)} ر.س
            </p>
          </div>
          <div className="space-y-0.5 text-left">
            <p className="text-muted-foreground text-xs">متبقي</p>
            <p className={cn("font-bold text-base", unallocated > 0.01 ? "text-amber-600" : "text-green-600")}>
              {formatCurrency(unallocated)} ر.س
            </p>
          </div>
        </div>

        {/* Action buttons */}
        {!readOnly && (
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={mode === "fifo" ? "default" : "outline"}
              className="flex-1 gap-1.5"
              onClick={() => { setMode("fifo"); applyFIFO(); }}
            >
              <Zap className="w-3.5 h-3.5" />
              FIFO تلقائي
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "manual" ? "default" : "outline"}
              className="flex-1 gap-1.5"
              onClick={() => setMode("manual")}
            >
              <List className="w-3.5 h-3.5" />
              توزيع يدوي
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={clearAll}
            >
              مسح
            </Button>
          </div>
        )}

        <Separator />

        {/* Invoice list */}
        {isLoading ? (
          <div className="text-center py-4 text-sm text-muted-foreground">جاري التحميل...</div>
        ) : allocations.length === 0 ? (
          <div className="text-center py-4 text-sm text-muted-foreground flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-green-500" />
            لا توجد فواتير معلقة
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {allocations.map(line => (
              <div
                key={line.invoiceId}
                className={cn(
                  "flex items-center gap-3 p-2.5 rounded-lg border transition-colors",
                  line.allocatedAmount > 0 ? "border-green-200 bg-green-50/50 dark:border-green-900 dark:bg-green-950/20" : "border-border bg-background"
                )}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-primary">{line.invoiceNumber}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(line.invoiceDate)}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground">
                      الإجمالي: {formatCurrency(line.totalAmount)}
                    </span>
                    <span className="text-xs font-medium text-destructive">
                      متبقي: {formatCurrency(line.remainingAmount)}
                    </span>
                  </div>
                </div>
                {readOnly ? (
                  <span className="text-sm font-bold text-green-600 shrink-0">
                    {formatCurrency(line.allocatedAmount)}
                  </span>
                ) : (
                  <div className="shrink-0 w-28">
                    <Input
                      type="number"
                      min="0"
                      max={line.remainingAmount}
                      step="0.01"
                      value={line.allocatedAmount || ""}
                      onChange={e => handleManualChange(line.invoiceId, e.target.value)}
                      className="h-8 text-sm text-left"
                      dir="ltr"
                      placeholder="0.00"
                    />
                  </div>
                )}
                {line.allocatedAmount >= line.remainingAmount - 0.01 && line.allocatedAmount > 0 && (
                  <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                )}
              </div>
            ))}
          </div>
        )}

        {unallocated > 0.01 && paymentAmount > 0 && (
          <div className="flex items-center gap-2 text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/20 rounded-lg p-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{formatCurrency(unallocated)} ر.س غير موزَّع — سيُضاف كرصيد مقدَّم للعميل</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
