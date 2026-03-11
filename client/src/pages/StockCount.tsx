/**
 * Stock Count Session — Enterprise
 * جلسات الجرد الفعلي مع مقارنة الكميات وترحيل التسويات
 * Keyboard: Ctrl+S = Save, Ctrl+Enter = Post, Esc = Cancel
 */
import { useState, useEffect, useCallback } from "react";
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
  ClipboardList, Save, CheckCircle, RotateCcw, ChevronLeft,
  TrendingUp, TrendingDown, Minus, AlertTriangle, Keyboard
} from "lucide-react";

const statusColors: Record<string, string> = {
  draft: "bg-yellow-100 text-yellow-800",
  counting: "bg-blue-100 text-blue-800",
  posted: "bg-green-100 text-green-800",
  reversed: "bg-red-100 text-red-800",
};
const statusLabels: Record<string, string> = {
  draft: "مسودة",
  counting: "جارٍ الجرد",
  posted: "مرحَّل",
  reversed: "ملغى",
};

export default function StockCount() {
  const params = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const sessionId = params.id ? Number(params.id) : undefined;
  const isNew = !sessionId;

  // ── Header State ─────────────────────────────────────────────────────────
  const [warehouseId, setWarehouseId] = useState("");
  const [countDate, setCountDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [freezePosting, setFreezePosting] = useState(false);
  const [status, setStatus] = useState<"draft" | "counting" | "posted" | "reversed">("draft");
  const [sessionNumber, setSessionNumber] = useState("");
  const [lines, setLines] = useState<any[]>([]);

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
    if (!isNew) return;
    if (warehouseMode && !warehouseMode.showMultiWarehouseUI && warehouseMode.defaultWarehouseId) {
      setWarehouseId(String(warehouseMode.defaultWarehouseId));
    }
  }, [warehouseMode, isNew]);

  const { data: existingSession, refetch } = trpc.inventoryControl.getStockCount.useQuery(
    { id: sessionId! },
    { enabled: !!sessionId }
  );

  // ── Load existing session ─────────────────────────────────────────────────
  useEffect(() => {
    if (existingSession) {
      setWarehouseId(String(existingSession.warehouseId));
      setCountDate(new Date(existingSession.countDate).toISOString().split("T")[0]);
      setNotes(existingSession.notes ?? "");
      setFreezePosting(existingSession.freezePosting ?? false);
      setStatus(existingSession.status);
      setSessionNumber(existingSession.sessionNumber);
      setLines(existingSession.lines ?? []);
    }
  }, [existingSession]);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createMutation = trpc.inventoryControl.createStockCount.useMutation({
    onSuccess: (data) => {
      toast.success("تم إنشاء جلسة الجرد وتحميل الأصناف");
      setLocation(`/stock-count/${data.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const updateLineMutation = trpc.inventoryControl.updateCountLine.useMutation({
    onSuccess: () => {
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const postMutation = trpc.inventoryControl.postStockCount.useMutation({
    onSuccess: () => {
      toast.success("تم ترحيل جلسة الجرد وتسجيل التسويات");
      setShowPostDialog(false);
      refetch();
    },
    onError: (e) => { toast.error(e.message); setShowPostDialog(false); },
  });

  const reverseMutation = trpc.inventoryControl.reverseStockCount.useMutation({
    onSuccess: () => {
      toast.success("تم عكس جلسة الجرد");
      setShowReverseDialog(false);
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleCreate = useCallback(() => {
    if (!warehouseId) return toast.error("اختر المستودع");
    createMutation.mutate({
      warehouseId: Number(warehouseId),
      countDate: new Date(countDate).getTime(),
      notes: notes || undefined,
      freezePosting,
    });
  }, [warehouseId, countDate, notes, freezePosting, createMutation]);

  const handleUpdateLine = (lineId: number, physicalQty: number, reason: string) => {
    updateLineMutation.mutate({
      sessionId: sessionId!,
      lineId,
      physicalQty,
      reason: reason || undefined,
    });
    // Optimistic update
    setLines(prev => prev.map(l => l.id === lineId
      ? { ...l, physicalQty, differenceQty: physicalQty - l.systemQty, reason }
      : l
    ));
  };

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "s") { e.preventDefault(); if (isNew) handleCreate(); }
      if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); if (status === "counting") setShowPostDialog(true); }
      if (e.key === "Escape") setLocation("/inventory");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleCreate, status, isNew, setLocation]);

  const isPosted = status === "posted";
  const isReversed = status === "reversed";
  const isLocked = isPosted || isReversed;

  // ── Summary calculations ──────────────────────────────────────────────────
  const totalGain = lines.filter(l => (l.differenceQty ?? 0) > 0)
    .reduce((sum, l) => sum + Math.abs((l.differenceQty ?? 0) * l.costSnapshot), 0);
  const totalLoss = lines.filter(l => (l.differenceQty ?? 0) < 0)
    .reduce((sum, l) => sum + Math.abs((l.differenceQty ?? 0) * l.costSnapshot), 0);
  const linesWithDiff = lines.filter(l => l.physicalQty !== null && l.differenceQty !== 0).length;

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
                <ClipboardList className="h-5 w-5 text-purple-600" />
                {isNew ? "جلسة جرد جديدة" : `جلسة جرد ${sessionNumber}`}
              </h1>
              {!isNew && (
                <Badge className={statusColors[status]}>{statusLabels[status]}</Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={() => setShowShortcutsDialog(true)}>
              <Keyboard className="h-4 w-4 mr-1" /> اختصارات
            </Button>
            {isNew && (
              <Button size="sm" onClick={handleCreate} disabled={createMutation.isPending}
                className="bg-purple-600 hover:bg-purple-700 text-white">
                <Save className="h-4 w-4 mr-1" /> إنشاء الجلسة وتحميل الأصناف
              </Button>
            )}
            {(status === "counting" || status === "draft") && !isNew && (
              <Button size="sm" onClick={() => setShowPostDialog(true)} disabled={postMutation.isPending}
                className="bg-green-600 hover:bg-green-700 text-white">
                <CheckCircle className="h-4 w-4 mr-1" /> ترحيل التسويات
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
        {isNew ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">إعداد جلسة الجرد</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {showWarehouseSelector && (
                  <div className="space-y-1">
                    <Label>المستودع *</Label>
                    <Select value={warehouseId} onValueChange={setWarehouseId}>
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
                  <Label>تاريخ الجرد</Label>
                  <Input type="date" value={countDate} onChange={e => setCountDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>ملاحظات</Label>
                  <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="اختياري" />
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="p-3">
              <div className="text-xs text-muted-foreground">المستودع</div>
              <div className="font-semibold">{existingSession?.warehouseName ?? "—"}</div>
            </Card>
            <Card className="p-3">
              <div className="text-xs text-muted-foreground">تاريخ الجرد</div>
              <div className="font-semibold">{countDate}</div>
            </Card>
            <Card className={`p-3 ${totalGain > 0 ? "border-green-200 bg-green-50" : ""}`}>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-green-600" /> مكاسب الجرد
              </div>
              <div className="font-semibold text-green-700">{totalGain.toFixed(2)} ريال</div>
            </Card>
            <Card className={`p-3 ${totalLoss > 0 ? "border-red-200 bg-red-50" : ""}`}>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <TrendingDown className="h-3 w-3 text-red-600" /> خسائر الجرد
              </div>
              <div className="font-semibold text-red-700">{totalLoss.toFixed(2)} ريال</div>
            </Card>
          </div>
        )}

        {/* ── Count Lines Grid ── */}
        {!isNew && (
          <Card>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-base">
                أصناف الجرد
                {linesWithDiff > 0 && (
                  <Badge variant="outline" className="mr-2 text-xs">
                    {linesWithDiff} صنف بفرق
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8">#</TableHead>
                      <TableHead>الصنف</TableHead>
                      <TableHead className="w-24">الوحدة</TableHead>
                      <TableHead className="w-28 text-center">كمية النظام</TableHead>
                      <TableHead className="w-28 text-center">الكمية الفعلية</TableHead>
                      <TableHead className="w-28 text-center">الفرق</TableHead>
                      <TableHead className="w-28 text-center">قيمة التسوية</TableHead>
                      <TableHead>سبب الفرق</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                          لا توجد أصناف في هذا المستودع
                        </TableCell>
                      </TableRow>
                    )}
                    {lines.map((line, idx) => {
                      const diff = line.physicalQty !== null ? line.physicalQty - line.systemQty : null;
                      const adjValue = diff !== null ? diff * line.costSnapshot : 0;
                      return (
                        <TableRow key={line.id} className={
                          diff !== null && diff > 0 ? "bg-green-50/50" :
                          diff !== null && diff < 0 ? "bg-red-50/50" : ""
                        }>
                          <TableCell className="text-muted-foreground">{idx + 1}</TableCell>
                          <TableCell>
                            <div className="font-medium text-sm">{line.productName}</div>
                            <div className="text-xs text-muted-foreground">{line.productCode}</div>
                          </TableCell>
                          <TableCell className="text-sm">{line.unitName}</TableCell>
                          <TableCell className="text-center font-mono text-sm">
                            {Number(line.systemQty).toFixed(4)}
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number" min="0" step="any"
                              defaultValue={line.physicalQty ?? ""}
                              onBlur={e => {
                                const val = Number(e.target.value);
                                if (!isLocked && e.target.value !== "") {
                                  handleUpdateLine(line.id, val, line.reason ?? "");
                                }
                              }}
                              disabled={isLocked}
                              className="h-7 text-sm text-center w-24 mx-auto"
                              placeholder="أدخل الكمية"
                            />
                          </TableCell>
                          <TableCell className="text-center">
                            {diff !== null ? (
                              <span className={`font-mono text-sm font-semibold flex items-center justify-center gap-1 ${
                                diff > 0 ? "text-green-700" : diff < 0 ? "text-red-700" : "text-muted-foreground"
                              }`}>
                                {diff > 0 ? <TrendingUp className="h-3 w-3" /> :
                                 diff < 0 ? <TrendingDown className="h-3 w-3" /> :
                                 <Minus className="h-3 w-3" />}
                                {diff > 0 ? "+" : ""}{diff.toFixed(4)}
                              </span>
                            ) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="text-center">
                            {diff !== null && diff !== 0 ? (
                              <span className={`font-mono text-sm ${adjValue > 0 ? "text-green-700" : "text-red-700"}`}>
                                {adjValue > 0 ? "+" : ""}{adjValue.toFixed(2)}
                              </span>
                            ) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell>
                            {diff !== null && diff !== 0 ? (
                              <Input
                                defaultValue={line.reason ?? ""}
                                onBlur={e => {
                                  if (!isLocked) {
                                    handleUpdateLine(line.id, line.physicalQty!, e.target.value);
                                  }
                                }}
                                disabled={isLocked}
                                className="h-7 text-sm"
                                placeholder="سبب الفرق (مطلوب)"
                              />
                            ) : <span className="text-muted-foreground text-xs">لا فرق</span>}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Post Confirmation ── */}
        <AlertDialog open={showPostDialog} onOpenChange={setShowPostDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد ترحيل جلسة الجرد</AlertDialogTitle>
              <AlertDialogDescription>
                <div className="space-y-2">
                  <p>سيتم ترحيل التسويات التالية:</p>
                  {totalGain > 0 && (
                    <div className="flex items-center gap-2 text-green-700">
                      <TrendingUp className="h-4 w-4" />
                      مكاسب جرد: {totalGain.toFixed(2)} ريال
                    </div>
                  )}
                  {totalLoss > 0 && (
                    <div className="flex items-center gap-2 text-red-700">
                      <TrendingDown className="h-4 w-4" />
                      خسائر جرد: {totalLoss.toFixed(2)} ريال
                    </div>
                  )}
                  {linesWithDiff === 0 && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <AlertTriangle className="h-4 w-4" />
                      لا توجد فروقات — لن يتم إنشاء قيد محاسبي
                    </div>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={() => postMutation.mutate({ id: sessionId! })}
                className="bg-green-600 hover:bg-green-700">
                تأكيد الترحيل
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Reverse Confirmation ── */}
        <AlertDialog open={showReverseDialog} onOpenChange={setShowReverseDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد عكس جلسة الجرد</AlertDialogTitle>
              <AlertDialogDescription>
                سيتم عكس جميع تسويات المخزون المرتبطة بهذه الجلسة.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={() => reverseMutation.mutate({ id: sessionId! })}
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
                ["Ctrl + S", "إنشاء الجلسة"],
                ["Ctrl + Enter", "ترحيل التسويات"],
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
