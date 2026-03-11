/**
 * Inventory Adjustment — Enterprise
 * تسويات المخزون: إضافة / إصدار / إتلاف مع قيود محاسبية
 * Keyboard: Ctrl+S = Save Draft, Ctrl+Enter = Post, Esc = Cancel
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Sliders, Save, CheckCircle, RotateCcw, Plus, Trash2,
  Package, ChevronLeft, Keyboard, AlertTriangle
} from "lucide-react";

interface AdjLine {
  id: string;
  productId: number;
  productName: string;
  productCode: string;
  unitId: number;
  unitName: string;
  quantity: number;
  notes: string;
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
const typeLabels: Record<string, string> = {
  add: "إضافة مخزون",
  issue: "إصدار مخزون",
  disposal: "إتلاف / هالك",
};
const typeColors: Record<string, string> = {
  add: "text-green-700 bg-green-50 border-green-200",
  issue: "text-orange-700 bg-orange-50 border-orange-200",
  disposal: "text-red-700 bg-red-50 border-red-200",
};

export default function InventoryAdjustment() {
  const params = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const adjId = params.id ? Number(params.id) : undefined;
  const isNew = !adjId;

  // ── Header State ─────────────────────────────────────────────────────────
  const [warehouseId, setWarehouseId] = useState("");
  const [adjustmentDate, setAdjustmentDate] = useState(new Date().toISOString().split("T")[0]);
  const [type, setType] = useState<"add" | "issue" | "disposal">("add");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"draft" | "posted" | "reversed">("draft");
  const [adjustmentNumber, setAdjustmentNumber] = useState("");
  const [lines, setLines] = useState<AdjLine[]>([]);

  // ── Search State ──────────────────────────────────────────────────────────
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<any[]>([]);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);

  // ── Dialog State ──────────────────────────────────────────────────────────
  const [showPostDialog, setShowPostDialog] = useState(false);
  const [showReverseDialog, setShowReverseDialog] = useState(false);
  const [showShortcutsDialog, setShowShortcutsDialog] = useState(false);

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: warehousesData } = trpc.inventory.getWarehouses.useQuery();
  const warehouses = warehousesData ?? [];
  // Warehouse mode: hide selector in single-warehouse mode
  const { data: warehouseMode } = trpc.inventoryControl.getWarehouseMode.useQuery();
  const showWarehouseSelector = warehouseMode?.showMultiWarehouseUI ?? true;
  // Auto-select default warehouse in single-warehouse mode
  useEffect(() => {
    if (adjId) return;
    if (warehouseMode && !warehouseMode.showMultiWarehouseUI && warehouseMode.defaultWarehouseId) {
      setWarehouseId(String(warehouseMode.defaultWarehouseId));
    }
  }, [warehouseMode, adjId]);

  const { data: existingAdj, refetch } = trpc.inventoryControl.getAdjustment.useQuery(
    { id: adjId! },
    { enabled: !!adjId }
  );

  const { data: productsData } = trpc.products.list.useQuery(
    { search: productSearch, limit: 10 },
    { enabled: productSearch.length >= 1 }
  );

  // ── Load existing adjustment ──────────────────────────────────────────────
  useEffect(() => {
    if (existingAdj) {
      setWarehouseId(String(existingAdj.warehouseId));
      setAdjustmentDate(new Date(existingAdj.adjustmentDate).toISOString().split("T")[0]);
      setType(existingAdj.type);
      setReason(existingAdj.reason ?? "");
      setNotes(existingAdj.notes ?? "");
      setStatus(existingAdj.status);
      setAdjustmentNumber(existingAdj.adjustmentNumber);
      setLines((existingAdj.lines ?? []).map((l: any) => ({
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
  }, [existingAdj]);

  // ── Product search results ────────────────────────────────────────────────
  useEffect(() => {
    if (productsData?.items) setProductResults(productsData.items);
  }, [productsData]);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const saveDraftMutation = trpc.inventoryControl.saveDraftAdjustment.useMutation({
    onSuccess: (data) => {
      toast.success("تم حفظ المسودة");
      if (isNew && data.id) setLocation(`/inventory-adjustment/${data.id}`);
      else refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const postMutation = trpc.inventoryControl.postAdjustment.useMutation({
    onSuccess: (data) => {
      toast.success(`تم ترحيل التسوية — القيمة الإجمالية: ${data.totalValue?.toFixed(2) ?? 0} ريال`);
      setShowPostDialog(false);
      refetch();
    },
    onError: (e) => { toast.error(e.message); setShowPostDialog(false); },
  });

  const reverseMutation = trpc.inventoryControl.reverseAdjustment.useMutation({
    onSuccess: () => {
      toast.success("تم عكس التسوية");
      setShowReverseDialog(false);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  // ── Helpers ───────────────────────────────────────────────────────────────
  const buildPayload = useCallback(() => ({
    id: adjId,
    warehouseId: Number(warehouseId),
    adjustmentDate: new Date(adjustmentDate).getTime(),
    type,
    reason,
    notes: notes || undefined,
    lines: lines.map(l => ({
      productId: l.productId,
      unitId: l.unitId,
      quantity: l.quantity,
      notes: l.notes || undefined,
    })),
  }), [adjId, warehouseId, adjustmentDate, type, reason, notes, lines]);

  const handleSaveDraft = useCallback(() => {
    if (!warehouseId) return toast.error("اختر المستودع");
    if (!reason.trim()) return toast.error("أدخل سبب التسوية");
    if (lines.length === 0) return toast.error("أضف صنفاً واحداً على الأقل");
    saveDraftMutation.mutate(buildPayload());
  }, [buildPayload, warehouseId, reason, lines, saveDraftMutation]);

  const handlePost = useCallback(() => {
    if (!adjId) return toast.error("احفظ المسودة أولاً");
    setShowPostDialog(true);
  }, [adjId]);

  const addLine = () => {
    setLines(prev => [...prev, {
      id: `new-${Date.now()}`,
      productId: 0, productName: "", productCode: "",
      unitId: 0, unitName: "", quantity: 1, notes: "",
    }]);
  };

  const removeLine = (id: string) => setLines(prev => prev.filter(l => l.id !== id));

  const updateLine = (id: string, field: keyof AdjLine, value: any) => {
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
                <Sliders className="h-5 w-5 text-orange-600" />
                {isNew ? "تسوية مخزون جديدة" : `تسوية ${adjustmentNumber}`}
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                {!isNew && <Badge className={statusColors[status]}>{statusLabels[status]}</Badge>}
                {type && <Badge variant="outline" className={typeColors[type]}>{typeLabels[type]}</Badge>}
              </div>
            </div>
          </div>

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
            {status === "draft" && adjId && (
              <Button size="sm" onClick={handlePost} disabled={postMutation.isPending}
                className="bg-orange-600 hover:bg-orange-700 text-white">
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
            <CardTitle className="text-base">بيانات التسوية</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {showWarehouseSelector && (
                <div className="space-y-1">
                  <Label>المستودع *</Label>
                  <Select value={warehouseId} onValueChange={setWarehouseId} disabled={isLocked}>
                    <SelectTrigger><SelectValue placeholder="اختر المستودع" /></SelectTrigger>
                    <SelectContent>
                      {warehouses.map((w: any) => (
                        <SelectItem key={w.id} value={String(w.id)}>{w.nameAr}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1">
                <Label>نوع التسوية *</Label>
                <Select value={type} onValueChange={(v: any) => setType(v)} disabled={isLocked}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="add">إضافة مخزون</SelectItem>
                    <SelectItem value="issue">إصدار مخزون</SelectItem>
                    <SelectItem value="disposal">إتلاف / هالك</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>تاريخ التسوية</Label>
                <Input type="date" value={adjustmentDate}
                  onChange={e => setAdjustmentDate(e.target.value)} disabled={isLocked} />
              </div>
              <div className="space-y-1">
                <Label>السبب *</Label>
                <Input value={reason} onChange={e => setReason(e.target.value)}
                  placeholder="سبب التسوية" disabled={isLocked} />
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
            <CardTitle className="text-base">الأصناف</CardTitle>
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

        {/* ── Post Confirmation ── */}
        <AlertDialog open={showPostDialog} onOpenChange={setShowPostDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد ترحيل التسوية</AlertDialogTitle>
              <AlertDialogDescription>
                <div className="space-y-2">
                  <p>نوع التسوية: <strong>{typeLabels[type]}</strong></p>
                  <p>عدد الأصناف: <strong>{lines.length}</strong></p>
                  <p>السبب: <strong>{reason}</strong></p>
                  <div className="flex items-center gap-2 text-amber-700 bg-amber-50 p-2 rounded">
                    <AlertTriangle className="h-4 w-4" />
                    سيتم إنشاء قيد محاسبي لا يمكن تعديله بعد الترحيل
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={() => postMutation.mutate({ id: adjId! })}
                className="bg-orange-600 hover:bg-orange-700">
                تأكيد الترحيل
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Reverse Confirmation ── */}
        <AlertDialog open={showReverseDialog} onOpenChange={setShowReverseDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد عكس التسوية</AlertDialogTitle>
              <AlertDialogDescription>
                سيتم عكس جميع حركات المخزون المرتبطة بهذه التسوية.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={() => reverseMutation.mutate({ id: adjId! })}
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
