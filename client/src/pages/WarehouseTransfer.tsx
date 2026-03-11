/**
 * Warehouse Transfer — Enterprise
 * إنشاء وترحيل أوامر تحويل المخزون بين المستودعات
 * Keyboard: Ctrl+S = Save Draft, Ctrl+Enter = Post, Esc = Cancel/Back
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  ArrowLeftRight, Save, CheckCircle, RotateCcw, Plus, Trash2,
  Search, Package, AlertTriangle, ChevronLeft, Keyboard
} from "lucide-react";

interface TransferLine {
  id: string;
  productId: number;
  productName: string;
  productCode: string;
  unitId: number;
  unitName: string;
  quantity: number;
  notes: string;
  availableQty?: number;
}

const statusColors: Record<string, string> = {
  draft: "bg-yellow-100 text-yellow-800",
  posted: "bg-green-100 text-green-800",
  reversed: "bg-red-100 text-red-800",
};
const statusLabels: Record<string, string> = {
  draft: "مسودة",
  posted: "مرحَّل",
  reversed: "ملغى",
};

export default function WarehouseTransfer() {
  const params = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const invoiceId = params.id ? Number(params.id) : undefined;
  const isNew = !invoiceId;

  // ── Header State ─────────────────────────────────────────────────────────
  const [fromWarehouseId, setFromWarehouseId] = useState("");
  const [toWarehouseId, setToWarehouseId] = useState("");
  const [transferDate, setTransferDate] = useState(new Date().toISOString().split("T")[0]);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"draft" | "posted" | "reversed">("draft");
  const [transferNumber, setTransferNumber] = useState("");
  const [lines, setLines] = useState<TransferLine[]>([]);

  // ── Search State ──────────────────────────────────────────────────────────
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<any[]>([]);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ── Dialog State ──────────────────────────────────────────────────────────
  const [showReverseDialog, setShowReverseDialog] = useState(false);
  const [showShortcutsDialog, setShowShortcutsDialog] = useState(false);

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: warehousesData } = trpc.inventory.getWarehouses.useQuery();
  const warehouses = warehousesData ?? [];

  const { data: existingTransfer, refetch } = trpc.inventoryControl.getTransfer.useQuery(
    { id: invoiceId! },
    { enabled: !!invoiceId }
  );

  const { data: productsData } = trpc.products.list.useQuery(
    { search: productSearch, limit: 10 },
    { enabled: productSearch.length >= 1 }
  );

  // ── Load existing transfer ────────────────────────────────────────────────
  useEffect(() => {
    if (existingTransfer) {
      setFromWarehouseId(String(existingTransfer.fromWarehouseId));
      setToWarehouseId(String(existingTransfer.toWarehouseId));
      setTransferDate(new Date(existingTransfer.transferDate).toISOString().split("T")[0]);
      setReference(existingTransfer.reference ?? "");
      setNotes(existingTransfer.notes ?? "");
      setStatus(existingTransfer.status);
      setTransferNumber(existingTransfer.transferNumber);
      setLines((existingTransfer.lines ?? []).map((l: any) => ({
        id: String(l.id),
        productId: l.productId,
        productName: l.productName,
        productCode: l.productCode,
        unitId: l.unitId,
        unitName: l.unitName ?? "",
        quantity: Number(l.quantity),
        notes: l.notes ?? "",
      })));
    }
  }, [existingTransfer]);

  // ── Product search results ────────────────────────────────────────────────
  useEffect(() => {
    if (productsData?.items) setProductResults(productsData.items);
  }, [productsData]);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const saveDraftMutation = trpc.inventoryControl.saveDraftTransfer.useMutation({
    onSuccess: (data) => {
      toast.success("تم حفظ المسودة");
      if (isNew && data.id) setLocation(`/warehouse-transfer/${data.id}`);
      else refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const postMutation = trpc.inventoryControl.postTransfer.useMutation({
    onSuccess: () => {
      toast.success("تم ترحيل أمر التحويل");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const reverseMutation = trpc.inventoryControl.reverseTransfer.useMutation({
    onSuccess: () => {
      toast.success("تم عكس أمر التحويل");
      setShowReverseDialog(false);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  // ── Helpers ───────────────────────────────────────────────────────────────
  const buildPayload = useCallback(() => ({
    id: invoiceId,
    fromWarehouseId: Number(fromWarehouseId),
    toWarehouseId: Number(toWarehouseId),
    transferDate: new Date(transferDate).getTime(),
    reference: reference || undefined,
    notes: notes || undefined,
    lines: lines.map(l => ({
      productId: l.productId,
      unitId: l.unitId,
      quantity: l.quantity,
      notes: l.notes || undefined,
    })),
  }), [invoiceId, fromWarehouseId, toWarehouseId, transferDate, reference, notes, lines]);

  const handleSaveDraft = useCallback(() => {
    if (!fromWarehouseId || !toWarehouseId) return toast.error("اختر المستودع المصدر والهدف");
    if (lines.length === 0) return toast.error("أضف صنفاً واحداً على الأقل");
    saveDraftMutation.mutate(buildPayload());
  }, [buildPayload, fromWarehouseId, toWarehouseId, lines, saveDraftMutation]);

  const handlePost = useCallback(() => {
    if (!invoiceId) return toast.error("احفظ المسودة أولاً");
    postMutation.mutate({ id: invoiceId });
  }, [invoiceId, postMutation]);

  const addLine = () => {
    setLines(prev => [...prev, {
      id: `new-${Date.now()}`,
      productId: 0, productName: "", productCode: "",
      unitId: 0, unitName: "", quantity: 1, notes: "",
    }]);
  };

  const removeLine = (id: string) => setLines(prev => prev.filter(l => l.id !== id));

  const updateLine = (id: string, field: keyof TransferLine, value: any) => {
    setLines(prev => prev.map(l => l.id === id ? { ...l, [field]: value } : l));
  };

  const selectProduct = (lineId: string, product: any) => {
    const baseUnit = product.units?.find((u: any) => u.isBaseUnit) ?? product.units?.[0];
    updateLine(lineId, "productId", product.id);
    updateLine(lineId, "productName", product.nameAr);
    updateLine(lineId, "productCode", product.code);
    updateLine(lineId, "unitId", baseUnit?.unitId ?? 0);
    updateLine(lineId, "unitName", baseUnit?.unitName ?? "");
    setShowProductSearch(false);
    setProductSearch("");
    setProductResults([]);
    setActiveLineId(null);
  };

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "s") { e.preventDefault(); handleSaveDraft(); }
      if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); if (status === "draft") handlePost(); }
      if (e.key === "Escape") setLocation("/inventory");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleSaveDraft, handlePost, status, setLocation]);

  const isPosted = status === "posted";
  const isReversed = status === "reversed";
  const isLocked = isPosted || isReversed;

  return (
    <DashboardLayout>
      <div className="p-4 space-y-4 max-w-7xl mx-auto">
        {/* ── Header Bar ── */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => setLocation("/inventory")}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <ArrowLeftRight className="h-5 w-5 text-blue-600" />
                {isNew ? "أمر تحويل جديد" : `أمر تحويل ${transferNumber}`}
              </h1>
              {!isNew && (
                <Badge className={statusColors[status]}>{statusLabels[status]}</Badge>
              )}
            </div>
          </div>

          {/* F-Key Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={() => setShowShortcutsDialog(true)}>
              <Keyboard className="h-4 w-4 mr-1" /> اختصارات
            </Button>
            {!isLocked && (
              <Button variant="outline" size="sm" onClick={handleSaveDraft}
                disabled={saveDraftMutation.isPending}>
                <Save className="h-4 w-4 mr-1" /> حفظ مسودة
                <span className="text-xs text-muted-foreground mr-1">(Ctrl+S)</span>
              </Button>
            )}
            {status === "draft" && invoiceId && (
              <Button size="sm" onClick={handlePost} disabled={postMutation.isPending}
                className="bg-green-600 hover:bg-green-700 text-white">
                <CheckCircle className="h-4 w-4 mr-1" /> ترحيل
                <span className="text-xs opacity-75 mr-1">(Ctrl+↵)</span>
              </Button>
            )}
            {isPosted && !isReversed && (
              <Button variant="destructive" size="sm" onClick={() => setShowReverseDialog(true)}>
                <RotateCcw className="h-4 w-4 mr-1" /> عكس
              </Button>
            )}
          </div>
        </div>

        {/* ── Header Fields ── */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">بيانات التحويل</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-1">
                <Label>المستودع المصدر *</Label>
                <Select value={fromWarehouseId} onValueChange={setFromWarehouseId} disabled={isLocked}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر المستودع" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w: any) => (
                      <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>المستودع الهدف *</Label>
                <Select value={toWarehouseId} onValueChange={setToWarehouseId} disabled={isLocked}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر المستودع" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.filter((w: any) => String(w.id) !== fromWarehouseId).map((w: any) => (
                      <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>تاريخ التحويل</Label>
                <Input type="date" value={transferDate}
                  onChange={e => setTransferDate(e.target.value)} disabled={isLocked} />
              </div>
              <div className="space-y-1">
                <Label>المرجع</Label>
                <Input value={reference} onChange={e => setReference(e.target.value)}
                  placeholder="رقم مرجعي اختياري" disabled={isLocked} />
              </div>
            </div>
            <div className="mt-3">
              <Label>ملاحظات</Label>
              <Textarea value={notes} onChange={e => setNotes(e.target.value)}
                rows={2} disabled={isLocked} />
            </div>
          </CardContent>
        </Card>

        {/* ── Lines Grid ── */}
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base">الأصناف المحوَّلة</CardTitle>
            {!isLocked && (
              <Button size="sm" variant="outline" onClick={addLine}>
                <Plus className="h-4 w-4 mr-1" /> إضافة صنف
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">#</TableHead>
                    <TableHead>الصنف</TableHead>
                    <TableHead className="w-24">الوحدة</TableHead>
                    <TableHead className="w-28">الكمية</TableHead>
                    <TableHead>ملاحظات</TableHead>
                    {!isLocked && <TableHead className="w-10"></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                        لا توجد أصناف — اضغط "إضافة صنف"
                      </TableCell>
                    </TableRow>
                  )}
                  {lines.map((line, idx) => (
                    <TableRow key={line.id}>
                      <TableCell className="text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell>
                        {line.productId ? (
                          <div>
                            <div className="font-medium text-sm">{line.productName}</div>
                            <div className="text-xs text-muted-foreground">{line.productCode}</div>
                          </div>
                        ) : (
                          <div className="relative">
                            <Input
                              ref={activeLineId === line.id ? searchRef : undefined}
                              placeholder="ابحث عن صنف..."
                              value={activeLineId === line.id ? productSearch : ""}
                              onChange={e => {
                                setProductSearch(e.target.value);
                                setActiveLineId(line.id);
                                setShowProductSearch(true);
                              }}
                              onFocus={() => setActiveLineId(line.id)}
                              disabled={isLocked}
                              className="h-8 text-sm"
                            />
                            {showProductSearch && activeLineId === line.id && productResults.length > 0 && (
                              <div className="absolute top-full left-0 right-0 z-50 bg-background border rounded-md shadow-lg max-h-48 overflow-y-auto">
                                {productResults.map(p => (
                                  <button key={p.id}
                                    className="w-full text-right px-3 py-2 hover:bg-accent text-sm flex items-center gap-2"
                                    onClick={() => selectProduct(line.id, p)}>
                                    <Package className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                    <span className="font-medium">{p.nameAr}</span>
                                    <span className="text-muted-foreground text-xs">{p.code}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="text-sm">{line.unitName || "—"}</span>
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number" min="0.0001" step="any"
                          value={line.quantity}
                          onChange={e => updateLine(line.id, "quantity", Number(e.target.value))}
                          disabled={isLocked}
                          className="h-8 text-sm w-24"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={line.notes}
                          onChange={e => updateLine(line.id, "notes", e.target.value)}
                          disabled={isLocked}
                          className="h-8 text-sm"
                          placeholder="ملاحظة اختيارية"
                        />
                      </TableCell>
                      {!isLocked && (
                        <TableCell>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                            onClick={() => removeLine(line.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* ── Reverse Confirmation ── */}
        <AlertDialog open={showReverseDialog} onOpenChange={setShowReverseDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد عكس أمر التحويل</AlertDialogTitle>
              <AlertDialogDescription>
                سيتم عكس جميع حركات المخزون وإعادة الكميات إلى المستودع المصدر.
                هذا الإجراء لا يمكن التراجع عنه.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={() => reverseMutation.mutate({ id: invoiceId! })}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                تأكيد العكس
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Shortcuts Dialog ── */}
        <Dialog open={showShortcutsDialog} onOpenChange={setShowShortcutsDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>اختصارات لوحة المفاتيح</DialogTitle></DialogHeader>
            <div className="space-y-2 text-sm">
              {[
                ["Ctrl + S", "حفظ مسودة"],
                ["Ctrl + Enter", "ترحيل"],
                ["Esc", "العودة للمخزون"],
              ].map(([key, desc]) => (
                <div key={key} className="flex justify-between items-center py-1 border-b last:border-0">
                  <span className="text-muted-foreground">{desc}</span>
                  <kbd className="px-2 py-0.5 bg-muted rounded text-xs font-mono">{key}</kbd>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
