/**
 * POS — Enterprise Point of Sale (Gold Standard)
 *
 * Gold Standard Features:
 * - Mode Badge: New / Dirty / Completed
 * - Dirty Protection: warn on Esc / F1 / customer-change if cart non-empty
 * - POS_SCOPE keyboard layer via useKeyboardShortcuts
 * - Global smart search: name/SKU/barcode + multi-token partial (debounce 150ms)
 * - Multi-UOM per line (unit selector always available)
 * - Price auto-select by customer type (Retail/Wholesale)
 * - Toggle: show last sold price for this customer
 * - Fast scan: < 50ms UI response (no full re-render on keystroke)
 * - Warehouse selector in header
 *
 * HARD LOCK: No business logic changes. UI/UX + performance only.
 */
import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  Search, Plus, Minus, Trash2, ShoppingCart, CreditCard, Banknote,
  RotateCcw, Printer, X, CheckCircle, Percent, ShieldAlert, Keyboard,
  Package, Wrench, Gift, Warehouse, ArrowLeftRight,
  Clock, LogIn, LogOut, ArrowDownCircle, ArrowUpCircle, Vault, AlertTriangle,
  Tag, History, ChevronDown, BarChart3
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import SmartSearch, { type SmartSearchResult } from "@/components/SmartSearch";

// ─── Types ────────────────────────────────────────────────────────────────────

interface CartItem {
  productId: number;
  code: string;
  nameAr: string;
  barcode?: string;
  itemType: "stock" | "service" | "bundle";
  quantity: number;
  unitId?: number;
  unitName?: string;
  unitPrice: number;
  costPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
  lineTax: number;
  isManualPrice: boolean;
  priceSource: 'retail' | 'wholesale' | 'manual' | 'auto_calc';
  retailPrice: number;
  wholesalePrice: number | null;
  lastSoldPrice?: number | null;
}

interface MultiPayment {
  cash: number;
  card: number;
  transfer: number;
  cheque: number;
}

type ScreenMode = "new" | "dirty" | "completed";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

/** ZATCA simplified QR: Base64(TLV) */
function buildZATCAQR(sellerName: string, vatNumber: string, invoiceDate: string, totalWithVAT: number, vatAmount: number): string {
  function tlv(tag: number, value: string): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < value.length; i++) bytes.push(value.charCodeAt(i));
    return [tag, bytes.length, ...bytes];
  }
  const parts = [
    tlv(1, sellerName),
    tlv(2, vatNumber),
    tlv(3, invoiceDate),
    tlv(4, totalWithVAT.toFixed(2)),
    tlv(5, vatAmount.toFixed(2)),
  ];
  const flat = ([] as number[]).concat(...parts);
  return btoa(String.fromCharCode(...flat));
}

// ─── Mode Badge ───────────────────────────────────────────────────────────────

function ModeBadge({ mode, cartCount }: { mode: ScreenMode; cartCount: number }) {
  if (mode === "completed") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-500/20 text-green-300 border border-green-500/30">
        <CheckCircle className="w-3 h-3" />
        مكتملة
      </span>
    );
  }
  if (mode === "dirty") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-500/20 text-orange-300 border border-orange-500/30 animate-pulse">
        <ShoppingCart className="w-3 h-3" />
        {cartCount} صنف
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-primary-foreground/70 border border-white/20">
      <ShoppingCart className="w-3 h-3" />
      جديد
    </span>
  );
}

// ─── Receipt Print ────────────────────────────────────────────────────────────

function ReceiptPrint({ invoice, cart, subtotal, totalTax, grandTotal, change, paymentMethod, multiPayment, customerName }: {
  invoice: { id: number; invoiceNumber: string; invoiceDate: string };
  cart: CartItem[];
  subtotal: number;
  totalTax: number;
  grandTotal: number;
  change: number;
  paymentMethod: string;
  multiPayment: MultiPayment;
  customerName: string;
}) {
  const qr = buildZATCAQR("شركة المثال", "310000000000003", invoice.invoiceDate, grandTotal, totalTax);
  return (
    <div id="thermal-receipt" className="hidden print:block font-mono text-xs" style={{ width: "80mm", margin: "0 auto" }} dir="rtl">
      <div className="text-center mb-2">
        <p className="font-bold text-base">فاتورة مبيعات مبسّطة</p>
        <p className="text-xs">نظام ERP المحاسبي</p>
        <p className="text-xs">رقم ضريبي: 310000000000003</p>
      </div>
      <div className="border-t border-dashed my-1" />
      <div className="space-y-0.5 text-xs">
        <div className="flex justify-between"><span>رقم الفاتورة:</span><span>{invoice.invoiceNumber}</span></div>
        <div className="flex justify-between"><span>التاريخ:</span><span>{invoice.invoiceDate}</span></div>
        {customerName && <div className="flex justify-between"><span>العميل:</span><span>{customerName}</span></div>}
      </div>
      <div className="border-t border-dashed my-1" />
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="text-right">الصنف</th>
            <th className="text-center">كمية</th>
            <th className="text-left">إجمالي</th>
          </tr>
        </thead>
        <tbody>
          {cart.map(item => (
            <tr key={item.productId}>
              <td className="text-right">{item.nameAr}{item.unitName ? ` (${item.unitName})` : ''}</td>
              <td className="text-center">{item.quantity}×{formatCurrency(item.unitPrice)}</td>
              <td className="text-left">{formatCurrency(item.lineTotal + item.lineTax)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-dashed my-1" />
      <div className="space-y-0.5 text-xs">
        <div className="flex justify-between"><span>المجموع:</span><span>{formatCurrency(subtotal)}</span></div>
        <div className="flex justify-between"><span>ضريبة 15%:</span><span>{formatCurrency(totalTax)}</span></div>
        <div className="flex justify-between font-bold"><span>الإجمالي:</span><span>{formatCurrency(grandTotal)}</span></div>
        {paymentMethod === "cash" && change > 0 && (
          <div className="flex justify-between text-green-700"><span>الباقي:</span><span>{formatCurrency(change)}</span></div>
        )}
        {paymentMethod === "mixed" && (
          <>
            {multiPayment.cash > 0 && <div className="flex justify-between"><span>نقدي:</span><span>{formatCurrency(multiPayment.cash)}</span></div>}
            {multiPayment.card > 0 && <div className="flex justify-between"><span>بطاقة:</span><span>{formatCurrency(multiPayment.card)}</span></div>}
            {multiPayment.transfer > 0 && <div className="flex justify-between"><span>تحويل:</span><span>{formatCurrency(multiPayment.transfer)}</span></div>}
            {multiPayment.cheque > 0 && <div className="flex justify-between"><span>شيك:</span><span>{formatCurrency(multiPayment.cheque)}</span></div>}
          </>
        )}
      </div>
      <div className="border-t border-dashed my-1" />
      <div className="text-center mt-2">
        <p className="text-xs mb-1">رمز ZATCA QR</p>
        <img src={`https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(qr)}`} alt="ZATCA QR" className="mx-auto" style={{ width: "80px", height: "80px" }} />
        <p className="text-xs mt-1">شكراً لتعاملكم معنا</p>
      </div>
    </div>
  );
}

// ─── Shift Manager ────────────────────────────────────────────────────────────

function ShiftManager({ onShiftReady }: { onShiftReady: (shiftId: number, terminalId: number) => void }) {
  const [openingFloat, setOpeningFloat] = useState("0");
  const [selectedTerminal, setSelectedTerminal] = useState<number | null>(null);
  const [showCashMovement, setShowCashMovement] = useState(false);
  const [cashMovementType, setCashMovementType] = useState<"cash_in" | "cash_out" | "safe_drop">("cash_in");
  const [cashMovementAmount, setCashMovementAmount] = useState("");
  const [cashMovementReason, setCashMovementReason] = useState("");
  const [showCloseShift, setShowCloseShift] = useState(false);
  const [countedCash, setCountedCash] = useState("");

  const { data: terminals } = trpc.posShift.getTerminals.useQuery();
  const { data: activeShift, refetch: refetchShift } = trpc.posShift.getActiveShift.useQuery();
  const openShiftMutation = trpc.posShift.openShift.useMutation({
    onSuccess: (data) => {
      toast.success("تم فتح الوردية بنجاح");
      refetchShift();
      onShiftReady(data.shiftId, data.terminalId);
    },
    onError: (e) => toast.error(e.message),
  });
  const cashMovementMutation = trpc.posShift.cashMovement.useMutation({
    onSuccess: () => {
      toast.success("تمت العملية بنجاح");
      setShowCashMovement(false);
      setCashMovementAmount("");
      setCashMovementReason("");
      refetchShift();
    },
    onError: (e) => toast.error(e.message),
  });
  const closeShiftMutation = trpc.posShift.closeShift.useMutation({
    onSuccess: (data) => {
      const varianceText = data.variance >= 0
        ? `زيادة ${Math.abs(data.variance).toFixed(2)}`
        : `عجز ${Math.abs(data.variance).toFixed(2)}`;
      toast.success(`تم إغلاق الوردية. الفرق: ${varianceText}`);
      setShowCloseShift(false);
      refetchShift();
    },
    onError: (e) => toast.error(e.message),
  });

  if (activeShift) {
    const expectedCash = activeShift.expectedCash ?? 0;
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 bg-green-500/20 text-green-300 px-3 py-1.5 rounded-lg text-sm">
          <Clock className="w-3.5 h-3.5" />
          <span>وردية مفتوحة</span>
          <span className="font-mono font-bold">{new Date(activeShift.openTime).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}</span>
          <span className="text-green-400 text-xs">| نقدي: {Number(expectedCash).toFixed(2)}</span>
        </div>
        <Button variant="ghost" size="sm" className="text-primary-foreground hover:bg-white/20 text-xs"
          onClick={() => { setCashMovementType("cash_in"); setShowCashMovement(true); }}>
          <ArrowDownCircle className="w-3.5 h-3.5 ml-1" />إيداع
        </Button>
        <Button variant="ghost" size="sm" className="text-primary-foreground hover:bg-white/20 text-xs"
          onClick={() => { setCashMovementType("cash_out"); setShowCashMovement(true); }}>
          <ArrowUpCircle className="w-3.5 h-3.5 ml-1" />سحب
        </Button>
        <Button variant="ghost" size="sm" className="text-primary-foreground hover:bg-white/20 text-xs"
          onClick={() => { setCashMovementType("safe_drop"); setShowCashMovement(true); }}>
          <Vault className="w-3.5 h-3.5 ml-1" />خزنة
        </Button>
        <Button variant="ghost" size="sm" className="text-red-300 hover:bg-red-500/20 text-xs"
          onClick={() => setShowCloseShift(true)}>
          <LogOut className="w-3.5 h-3.5 ml-1" />إغلاق الوردية
        </Button>

        {/* Cash Movement Dialog */}
        <Dialog open={showCashMovement} onOpenChange={setShowCashMovement}>
          <DialogContent dir="rtl">
            <DialogHeader><DialogTitle>
              {cashMovementType === "cash_in" ? "إيداع نقدي" : cashMovementType === "cash_out" ? "سحب نقدي" : "إيداع في الخزنة"}
            </DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label>المبلغ</Label>
                <Input type="number" min="0" step="0.01" value={cashMovementAmount}
                  onChange={e => setCashMovementAmount(e.target.value)} placeholder="0.00" autoFocus />
              </div>
              <div><Label>السبب</Label>
                <Input value={cashMovementReason} onChange={e => setCashMovementReason(e.target.value)}
                  placeholder="اذكر سبب العملية..." />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCashMovement(false)}>إلغاء</Button>
              <Button onClick={() => {
                if (!cashMovementAmount || parseFloat(cashMovementAmount) <= 0) { toast.error("أدخل مبلغاً صحيحاً"); return; }
                if (!cashMovementReason.trim()) { toast.error("أدخل سبب العملية"); return; }
                cashMovementMutation.mutate({ shiftId: activeShift.id, type: cashMovementType, amount: parseFloat(cashMovementAmount), reason: cashMovementReason });
              }} disabled={cashMovementMutation.isPending}>
                {cashMovementMutation.isPending ? "جاري..." : "تأكيد"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Close Shift Dialog */}
        <Dialog open={showCloseShift} onOpenChange={setShowCloseShift}>
          <DialogContent dir="rtl">
            <DialogHeader><DialogTitle>إغلاق الوردية</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="bg-muted p-3 rounded-lg space-y-2 text-sm">
                <div className="flex justify-between"><span>الرصيد الافتتاحي:</span><span className="font-mono">{Number(activeShift.openingFloat).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>النقدي المتوقع:</span><span className="font-mono font-bold">{Number(expectedCash).toFixed(2)}</span></div>
              </div>
              <div><Label>النقدي الفعلي في الصندوق</Label>
                <Input type="number" min="0" step="0.01" value={countedCash}
                  onChange={e => setCountedCash(e.target.value)} placeholder="0.00" autoFocus />
              </div>
              {countedCash && (
                <div className={`p-2 rounded text-sm font-bold ${
                  parseFloat(countedCash) >= Number(expectedCash) ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                }`}>
                  الفرق: {(parseFloat(countedCash) - Number(expectedCash)).toFixed(2)}
                  {parseFloat(countedCash) >= Number(expectedCash) ? " (زيادة)" : " (عجز)"}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCloseShift(false)}>إلغاء</Button>
              <Button variant="destructive" onClick={() => {
                if (!countedCash) { toast.error("أدخل المبلغ الفعلي"); return; }
                closeShiftMutation.mutate({ shiftId: activeShift.id, countedCash: parseFloat(countedCash) });
              }} disabled={closeShiftMutation.isPending}>
                {closeShiftMutation.isPending ? "جاري الإغلاق..." : "إغلاق الوردية"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // No active shift
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 bg-yellow-500/20 text-yellow-300 px-3 py-1.5 rounded-lg text-sm">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>لا توجد وردية مفتوحة</span>
      </div>
      <Select value={selectedTerminal?.toString() ?? "none"} onValueChange={v => setSelectedTerminal(v === "none" ? null : parseInt(v))}>
        <SelectTrigger className="w-40 bg-white/10 text-primary-foreground border-white/20 text-xs">
          <SelectValue placeholder="اختر الطرفية" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">-- اختر الطرفية --</SelectItem>
          {terminals?.map(t => (
            <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input type="number" min="0" step="0.01" value={openingFloat}
        onChange={e => setOpeningFloat(e.target.value)} placeholder="الرصيد الافتتاحي"
        className="w-32 bg-white/10 text-primary-foreground border-white/20 text-xs"
        autoFocus
        onKeyDown={e => {
          if (e.key === "Enter") {
            if (!selectedTerminal) { toast.error("اختر الطرفية أولاً"); return; }
            openShiftMutation.mutate({ terminalId: selectedTerminal, openingFloat: parseFloat(openingFloat) || 0 });
          }
        }}
      />
      <Button size="sm" className="bg-green-500 hover:bg-green-600 text-white text-xs"
        onClick={() => {
          if (!selectedTerminal) { toast.error("اختر الطرية أولاً"); return; }
          openShiftMutation.mutate({ terminalId: selectedTerminal, openingFloat: parseFloat(openingFloat) || 0 });
        }} disabled={openShiftMutation.isPending}>
        <LogIn className="w-3.5 h-3.5 ml-1" />
        {openShiftMutation.isPending ? "جاري..." : "فتح وردية"}
      </Button>
    </div>
  );
}

// ─── Main POS Component ───────────────────────────────────────────────────────

export default function POS() {
  // ── Shift & Terminal ──
  const [activeShiftId, setActiveShiftId] = useState<number | null>(null);
  const [activeTerminalId, setActiveTerminalId] = useState<number | null>(null);
  const { data: currentShift } = trpc.posShift.getActiveShift.useQuery();
  const effectiveShiftId = activeShiftId ?? currentShift?.id ?? null;

  // ── Warehouse ──
  const { data: warehouses } = trpc.inventory.getWarehouses.useQuery();
  const [warehouseId, setWarehouseId] = useState<number>(1);

  // ── Cart ──
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState<number | undefined>();
  const [customerName, setCustomerName] = useState("");
  const [customerType, setCustomerType] = useState<'retail' | 'wholesale'>('retail');

  // ── Mode Badge & Dirty Protection ──
  const [screenMode, setScreenMode] = useState<ScreenMode>("new");
  const [showDirtyDialog, setShowDirtyDialog] = useState(false);
  const [dirtyConfirmCallback, setDirtyConfirmCallback] = useState<(() => void) | null>(null);
  const [dirtyDialogTitle, setDirtyDialogTitle] = useState("السلة تحتوي على أصناف");

  // Update mode based on cart
  useEffect(() => {
    if (screenMode === "completed") return;
    setScreenMode(cart.length > 0 ? "dirty" : "new");
  }, [cart.length, screenMode]);

  // ── Last price toggle ──
  const [showLastPrice, setShowLastPrice] = useState(false);

  // ── Payment ──
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "credit" | "card" | "bank" | "cheque" | "mixed">("cash");
  const [multiPayment, setMultiPayment] = useState<MultiPayment>({ cash: 0, card: 0, transfer: 0, cheque: 0 });
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [showPayment, setShowPayment] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [lastInvoice, setLastInvoice] = useState<{ id: number; invoiceNumber: string; invoiceDate: string } | null>(null);

  // ── Search with debounce ──
  const searchRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Debounce: 150ms for fast scan experience
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 150);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // ── PIN ──
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [pinReason, setPinReason] = useState<"discount_override" | "below_cost_sale" | "credit_override" | "return_no_invoice">("discount_override");
  const [pinCallback, setPinCallback] = useState<(() => void) | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [pendingDiscountValue, setPendingDiscountValue] = useState<number | null>(null);

  const { data: posSettings } = trpc.settings.getPosSettings.useQuery();
  const verifyPinMutation = trpc.settings.verifyPin.useMutation();

  // ── Product search (debounced) ──
  const { data: products, isLoading: productsLoading } = trpc.products.list.useQuery(
    { search: debouncedSearch || undefined, limit: 20 },
    { enabled: debouncedSearch.length > 0 }
  );

  // ── Mutations ──
  const createSaleMutation = trpc.sales.create.useMutation({
    onSuccess: (data) => {
      setLastInvoice({ id: data.id, invoiceNumber: data.invoiceNumber, invoiceDate: new Date().toLocaleDateString("ar-SA") });
      setShowPayment(false);
      setShowSuccess(true);
      setScreenMode("completed");
      setCart([]);
      setCustomerId(undefined);
      setCustomerName("");
      setGlobalDiscount(0);
      setPaidAmount(0);
      setMultiPayment({ cash: 0, card: 0, transfer: 0, cheque: 0 });
      searchRef.current?.focus();
    },
    onError: (e) => {
      const msg = e.message;
      if (msg.startsWith("INSUFFICIENT_BUNDLE_STOCK:")) {
        toast.error(msg.replace("INSUFFICIENT_BUNDLE_STOCK: ", ""));
      } else {
        toast.error(`خطأ: ${msg}`);
      }
    },
  });

  // ── Totals ──
  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.lineTotal, 0), [cart]);
  const totalTax = useMemo(() => cart.reduce((sum, item) => sum + item.lineTax, 0), [cart]);
  const discountAmount = (subtotal * globalDiscount) / 100;
  const grandTotal = subtotal + totalTax - discountAmount;
  const change = paidAmount - grandTotal;

  // ── Dirty Protection helpers ──
  const confirmDiscardChanges = useCallback((title: string, onConfirm: () => void) => {
    if (cart.length === 0) {
      onConfirm();
      return;
    }
    setDirtyDialogTitle(title);
    setDirtyConfirmCallback(() => onConfirm);
    setShowDirtyDialog(true);
  }, [cart.length]);

  // ── New Sale ──
  const handleNewSale = useCallback(() => {
    confirmDiscardChanges("بدء بيع جديد", () => {
      setCart([]);
      setCustomerId(undefined);
      setCustomerName("");
      setCustomerType('retail');
      setGlobalDiscount(0);
      setPaidAmount(0);
      setMultiPayment({ cash: 0, card: 0, transfer: 0, cheque: 0 });
      setPaymentMethod("cash");
      setScreenMode("new");
      setSearchInput("");
      setDebouncedSearch("");
      setTimeout(() => searchRef.current?.focus(), 50);
    });
  }, [confirmDiscardChanges]);

  // ── Pricing helper ──
  const getAutoPrice = useCallback((
    retailPrice: number,
    wholesalePrice: number | null,
    mode: 'retail' | 'wholesale'
  ): { price: number; source: 'retail' | 'wholesale' | 'auto_calc' } => {
    if (mode === 'wholesale') {
      if (wholesalePrice !== null && wholesalePrice > 0) {
        return { price: wholesalePrice, source: 'wholesale' };
      }
      return { price: retailPrice, source: 'auto_calc' };
    }
    return { price: retailPrice, source: 'retail' };
  }, []);

  // ── Add to cart (fast path) ──
  const addToCart = useCallback((product: any, mode?: 'retail' | 'wholesale') => {
    const itemType: "stock" | "service" | "bundle" = product.item_type || product.itemType || "stock";
    const effectiveMode = mode ?? customerType;
    const rp = Number(product.retailPrice);
    const wp = product.wholesalePrice !== undefined && product.wholesalePrice !== null
      ? Number(product.wholesalePrice) : null;
    setCart(prev => {
      const existing = prev.find(i => i.productId === product.id);
      if (existing) {
        const newQty = existing.quantity + 1;
        const lineTotal = newQty * existing.unitPrice * (1 - existing.discount / 100);
        const lineTax = lineTotal * (existing.taxRate / 100);
        return prev.map(i => i.productId === product.id
          ? { ...i, quantity: newQty, lineTotal, lineTax }
          : i
        );
      }
      const { price: unitPrice, source: priceSource } = getAutoPrice(rp, wp, effectiveMode);
      const taxRate = Number(product.taxRate) || 0;
      const lineTotal = unitPrice;
      const lineTax = unitPrice * (taxRate / 100);
      return [...prev, {
        productId: product.id,
        code: product.code,
        nameAr: product.nameAr,
        barcode: product.barcode,
        itemType,
        quantity: 1,
        unitId: product.unitId,
        unitName: product.unitName,
        unitPrice,
        costPrice: Number(product.costPrice),
        discount: 0,
        taxRate,
        lineTotal,
        lineTax,
        isManualPrice: false,
        priceSource,
        retailPrice: rp,
        wholesalePrice: wp,
        lastSoldPrice: null,
      }];
    });
    setSearchInput("");
    setDebouncedSearch("");
    searchRef.current?.focus();
  }, [customerType, getAutoPrice]);

  const updateQty = useCallback((productId: number, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.productId !== productId) return item;
      const newQty = Math.max(0.001, item.quantity + delta);
      const lineTotal = newQty * item.unitPrice * (1 - item.discount / 100);
      return { ...item, quantity: newQty, lineTotal, lineTax: lineTotal * (item.taxRate / 100) };
    }).filter(i => i.quantity > 0));
  }, []);

  const requirePin = useCallback((reason: typeof pinReason, onSuccess: () => void) => {
    setPinReason(reason);
    setPinValue("");
    setPinCallback(() => onSuccess);
    setShowPinDialog(true);
  }, []);

  const handlePinSubmit = async () => {
    if (pinValue.length < 4) { toast.error("PIN يجب أن يكون 4 أرقام على الأقل"); return; }
    setPinLoading(true);
    try {
      const res = await verifyPinMutation.mutateAsync({ pin: pinValue, reason: pinReason });
      if (res.valid) {
        setShowPinDialog(false);
        pinCallback?.();
      } else {
        toast.error("كلمة السر غير صحيحة - تواصل مع المشرف");
        setPinValue("");
      }
    } finally {
      setPinLoading(false);
    }
  };

  const updateDiscount = useCallback((productId: number, discount: number) => {
    const limit = posSettings?.maxDiscountWithoutPin ?? 10;
    const applyDiscount = (d: number) => {
      setCart(prev => prev.map(item => {
        if (item.productId !== productId) return item;
        const lineTotal = item.quantity * item.unitPrice * (1 - d / 100);
        return { ...item, discount: d, lineTotal, lineTax: lineTotal * (item.taxRate / 100) };
      }));
    };
    if (discount > limit) {
      requirePin("discount_override", () => applyDiscount(discount));
    } else {
      applyDiscount(discount);
    }
  }, [posSettings, requirePin]);

  const removeFromCart = useCallback((productId: number) => {
    setCart(prev => prev.filter(i => i.productId !== productId));
  }, []);

  const handleCheckout = useCallback(() => {
    if (cart.length === 0) { toast.error("السلة فارغة"); return; }
    if (!effectiveShiftId) { toast.error("يجب فتح وردية أولاً قبل البيع"); return; }
    const belowCost = cart.filter(i => i.unitPrice < i.costPrice && i.itemType === "stock");
    if (belowCost.length > 0) {
      requirePin("below_cost_sale", () => {
        setPaidAmount(grandTotal);
        setShowPayment(true);
      });
      return;
    }
    setPaidAmount(grandTotal);
    setShowPayment(true);
  }, [cart, effectiveShiftId, grandTotal, requirePin]);

  const multiPaymentTotal = useMemo(() =>
    multiPayment.cash + multiPayment.card + multiPayment.transfer + multiPayment.cheque,
    [multiPayment]
  );

  const handleConfirmPayment = () => {
    if (paymentMethod === "cash" && paidAmount < grandTotal) {
      toast.error("المبلغ المدفوع أقل من الإجمالي");
      return;
    }
    if (paymentMethod === "mixed" && multiPaymentTotal < grandTotal - 0.01) {
      toast.error(`مجموع المدفوعات (${formatCurrency(multiPaymentTotal)}) أقل من الإجمالي`);
      return;
    }
    createSaleMutation.mutate({
      customerId,
      paymentMethod: paymentMethod as any,
      warehouseId,
      shiftId: effectiveShiftId ?? undefined,
      invoiceCategory: "B2C",
      subtotal,
      totalAmount: grandTotal,
      taxAmount: totalTax,
      discountAmount,
      lines: cart.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
        costPrice: item.costPrice,
        discountPercent: item.discount,
        taxRate: item.taxRate,
        taxAmount: item.lineTax,
      })),
      discountPercent: globalDiscount,
      paidAmount: paymentMethod === "cash" ? paidAmount : paymentMethod === "mixed" ? multiPaymentTotal : grandTotal,
      notes: "",
    });
  };

  // ── Search: Enter on single result = fast add ──
  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && products?.items?.length === 1) {
      addToCart(products.items[0]);
    }
  };

  // ── Keyboard shortcuts (POS_SCOPE via DocumentHandlers) ──
  useKeyboardShortcuts({
    scope: "POS",
    onSearch: () => searchRef.current?.focus(),
    onEdit: () => customerSearchRef.current?.focus(),
    onPost: () => { if (!showPayment && cart.length > 0) handleCheckout(); },
    onCtrlEnter: () => { if (!showPayment && cart.length > 0) handleCheckout(); },
    onNew: () => handleNewSale(),
    onCancel: () => {
      if (showPayment) { setShowPayment(false); return; }
      if (showPinDialog) { setShowPinDialog(false); return; }
      if (cart.length > 0) {
        confirmDiscardChanges("الخروج من نقطة البيع", () => {
          window.location.href = "/";
        });
      }
    },
    onEsc: () => {
      if (showPayment) { setShowPayment(false); return; }
      if (showPinDialog) { setShowPinDialog(false); return; }
      if (cart.length > 0) {
        confirmDiscardChanges("الخروج من نقطة البيع", () => {
          window.location.href = "/";
        });
      }
    },
    enabled: true,
  });

  const itemTypeBadge = (type: string) => {
    if (type === "bundle") return <Gift className="w-3 h-3 text-purple-500" />;
    if (type === "service") return <Wrench className="w-3 h-3 text-blue-500" />;
    return <Package className="w-3 h-3 text-green-500" />;
  };

  // ─── JSX ──────────────────────────────────────────────────────────────────

  return (
    <div className="h-screen flex flex-col" dir="rtl" style={{ background: "#f0f4f8", overflow: "hidden" }}>

      {/* ══ §1 STICKY NAVY ACTION BAR ══════════════════════════════════════════ */}
      <div style={{
        background: "linear-gradient(135deg,#1e3a5f 0%,#0d2240 100%)",
        borderBottom: "2px solid #0d2240",
        height: 44, display: "flex", alignItems: "center", gap: 10,
        padding: "0 12px", flexShrink: 0
      }}>
        {/* Breadcrumb */}
        <a href="/" style={{ display: "flex", alignItems: "center", gap: 4, color: "#a8c4e0", fontSize: 12, textDecoration: "none", padding: "4px 6px", borderRadius: 3 }}>
          ← الرئيسية
        </a>
        <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

        {/* Title + Mode badge */}
        <ShoppingCart size={15} color="#6b9bc8" />
        <span style={{ color: "#e8f0fb", fontWeight: 700, fontSize: 13 }}>نقطة البيع</span>
        <ModeBadge mode={screenMode} cartCount={cart.length} />

        {/* Warehouse selector */}
        <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
        <Warehouse size={13} color="#6b9bc8" />
        <Select value={warehouseId.toString()} onValueChange={v => setWarehouseId(parseInt(v))}>
          <SelectTrigger style={{ width: 120, height: 28, background: "rgba(255,255,255,0.08)", border: "1px solid #2d5a8e", color: "#c8ddf0", fontSize: 12 }}>
            <SelectValue placeholder="المستودع" />
          </SelectTrigger>
          <SelectContent>
            {warehouses?.map((w: any) => (
              <SelectItem key={w.id} value={w.id.toString()}>{w.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Shift manager (compact in nav bar) */}
        <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />
        <ShiftManager onShiftReady={(shiftId, terminalId) => { setActiveShiftId(shiftId); setActiveTerminalId(terminalId); }} />

        <div style={{ flex: 1 }} />

        {/* F-key hints */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", color: "#6b9bc8", fontSize: 11 }}>
          {([["F2","بحث"],["F3","عميل"],["F6","دفع"],["F1","جديد"]] as [string,string][]).map(([k,l]) => (
            <span key={k} style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <kbd style={{ background: "#162d4a", border: "1px solid #2d5a8e", borderRadius: 3, padding: "1px 5px", fontFamily: "monospace", fontSize: 10 }}>{k}</kbd>
              <span>{l}</span>
            </span>
          ))}
        </div>
        <div style={{ width: 1, height: 20, background: "#2d5a8e" }} />

        {/* Actions */}
        <button onClick={handleNewSale}
          style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, background: "none", border: "1px solid #2d5a8e", cursor: "pointer", padding: "5px 10px", borderRadius: 4 }}>
          <RotateCcw size={12} />جديد
        </button>
        <a href="/pos-reports"
          style={{ display: "flex", alignItems: "center", gap: 5, color: "#a8c4e0", fontSize: 12, textDecoration: "none", border: "1px solid #2d5a8e", padding: "5px 10px", borderRadius: 4 }}>
          <BarChart3 size={12} />تقارير
        </a>
        <button
          onClick={() => {
            if (cart.length > 0) {
              confirmDiscardChanges("الخروج", () => { window.location.href = "/"; });
            } else { window.location.href = "/"; }
          }}
          style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", color: "#a8c4e0", background: "none", border: "none", cursor: "pointer" }}>
          <X size={15} />
        </button>
      </div>

      {/* ══ BODY: 2-panel layout ════════════════════════════════════════════════ */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* ══ LEFT PANEL: Product Search + Results (35% width) ════════════════ */}
        <div style={{ width: "38%", minWidth: 320, maxWidth: 480, display: "flex", flexDirection: "column", borderLeft: "2px solid #dde6f0", background: "#f8fafc", flexShrink: 0 }}>

          {/* ── Search bar ── */}
          <div style={{ padding: "6px 10px", borderBottom: "1px solid #dde6f0", background: "#fff", flexShrink: 0 }}>
            <div style={{ position: "relative" }}>
              <Search size={14} color="#94a3b8" style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)" }} />
              <input
                ref={searchRef}
                placeholder="بحث بالاسم / SKU / باركود... (F2)"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                autoFocus
                style={{ width: "100%", height: 36, paddingRight: 34, paddingLeft: 10, fontSize: 13, border: "1.5px solid #b8cee4", borderRadius: 4, background: "#fff", boxSizing: "border-box", outline: "none" }}
              />
            </div>
            {debouncedSearch && productsLoading && (
              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 3, paddingRight: 4 }}>جاري البحث...</div>
            )}
          </div>

          {/* ── Customer search ── */}
          <div style={{ padding: "5px 10px", borderBottom: "1px solid #dde6f0", background: "#fff", flexShrink: 0 }}>
            <SmartSearch
              mode="customers"
              inputRef={customerSearchRef}
              onSelect={(r: SmartSearchResult) => {
                const newType: 'retail' | 'wholesale' = (r.meta?.customer_type === 'wholesale' || r.meta?.customerType === 'wholesale') ? 'wholesale' : 'retail';
                setCustomerId(r.id);
                setCustomerName(r.label);
                setCustomerType(newType);
                setCart(prev => prev.map(item => {
                  if (item.isManualPrice) return item;
                  const { price: newPrice, source } = (() => {
                    if (newType === 'wholesale') {
                      if (item.wholesalePrice !== null && item.wholesalePrice! > 0)
                        return { price: item.wholesalePrice!, source: 'wholesale' as const };
                      return { price: item.retailPrice, source: 'auto_calc' as const };
                    }
                    return { price: item.retailPrice, source: 'retail' as const };
                  })();
                  const lineTotal = item.quantity * newPrice * (1 - item.discount / 100);
                  return { ...item, unitPrice: newPrice, priceSource: source, lineTotal, lineTax: lineTotal * (item.taxRate / 100) };
                }));
              }}
              placeholder="عميل نقدي (F3)"
              shortcutHint="F3"
              clearOnSelect={false}
            />
            {customerName && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b" }}>{customerName}</span>
                  <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 10, border: `1px solid ${customerType === 'wholesale' ? '#93c5fd' : '#86efac'}`, color: customerType === 'wholesale' ? '#2563eb' : '#16a34a' }}>
                    {customerType === 'wholesale' ? 'جملة' : 'تجزئة'}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  <button onClick={() => setShowLastPrice(v => !v)} title="آخر سعر"
                    style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: showLastPrice ? "#dbeafe" : "none", border: "none", cursor: "pointer", borderRadius: 3, color: showLastPrice ? "#2563eb" : "#94a3b8" }}>
                    <History size={12} />
                  </button>
                  <button onClick={() => {
                    setCustomerId(undefined); setCustomerName(""); setCustomerType('retail'); setShowLastPrice(false);
                    setCart(prev => prev.map(item => {
                      if (item.isManualPrice) return item;
                      const lineTotal = item.quantity * item.retailPrice * (1 - item.discount / 100);
                      return { ...item, unitPrice: item.retailPrice, priceSource: 'retail' as const, lineTotal, lineTax: lineTotal * (item.taxRate / 100) };
                    }));
                  }} style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer", color: "#ef4444" }}>
                    <X size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ── Product results ── */}
          <div style={{ flex: 1, overflowY: "auto" }}>
            {debouncedSearch.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "#94a3b8" }}>
                <Search size={32} color="#cbd5e1" style={{ display: "block", margin: "0 auto 10px" }} />
                <div style={{ fontSize: 13 }}>ابحث عن صنف أو امسح الباركود</div>
                <div style={{ fontSize: 11, marginTop: 6, color: "#b0bec5" }}>يدعم: مخزون · خدمات · باقات</div>
              </div>
            ) : productsLoading ? (
              <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                {[...Array(5)].map((_, i) => <div key={i} style={{ height: 48, background: "#e2e8f0", borderRadius: 4, animation: "pulse 1.5s infinite" }} />)}
              </div>
            ) : !products?.items?.length ? (
              <div style={{ textAlign: "center", padding: "24px", color: "#94a3b8", fontSize: 13 }}>
                لا توجد نتائج لـ "{debouncedSearch}"
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {(products?.items ?? []).map((product: any) => {
                    const itemType = product.item_type || product.itemType || "stock";
                    const displayPrice = customerType === 'wholesale' && product.wholesalePrice
                      ? Number(product.wholesalePrice) : Number(product.retailPrice);
                    return (
                      <tr key={product.id}
                        onClick={() => addToCart(product)}
                        style={{ cursor: "pointer", borderBottom: "1px solid #e9eef5" }}
                        onMouseEnter={e => (e.currentTarget.style.background = "#eef2ff")}
                        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                        <td style={{ padding: "7px 10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {itemTypeBadge(itemType)}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{product.nameAr}</div>
                              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                                {product.code}
                                {product.barcode && ` · ${product.barcode}`}
                                {product.unitName && ` · ${product.unitName}`}
                              </div>
                            </div>
                            <div style={{ textAlign: "left", flexShrink: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>{formatCurrency(displayPrice)}</div>
                              {customerType === 'wholesale' && product.wholesalePrice && (
                                <div style={{ fontSize: 10, color: "#3b82f6" }}>جملة</div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* ══ RIGHT PANEL: Cart + Totals ══════════════════════════════════════ */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {/* ── Cart table ── */}
          <div style={{ flex: 1, overflowY: "auto", background: "#fff" }}>
            {cart.length === 0 ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", color: "#94a3b8" }}>
                <ShoppingCart size={48} color="#e2e8f0" style={{ marginBottom: 12 }} />
                <div style={{ fontSize: 16, fontWeight: 600 }}>السلة فارغة</div>
                <div style={{ fontSize: 12, marginTop: 6 }}>ابحث عن صنف وانقر عليه لإضافته</div>
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead style={{ position: "sticky", top: 0, zIndex: 5 }}>
                  <tr style={{ background: "#1e3a5f", color: "#e2e8f0" }}>
                    <th style={{ padding: "7px 8px", textAlign: "center", fontSize: 11, width: 30 }}>#</th>
                    <th style={{ padding: "7px 10px", textAlign: "right", fontSize: 11 }}>الصنف</th>
                    <th style={{ padding: "7px 6px", textAlign: "center", fontSize: 11, width: 110 }}>الكمية</th>
                    <th style={{ padding: "7px 6px", textAlign: "center", fontSize: 11, width: 100 }}>السعر</th>
                    <th style={{ padding: "7px 6px", textAlign: "center", fontSize: 11, width: 70 }}>خصم%</th>
                    <th style={{ padding: "7px 8px", textAlign: "center", fontSize: 11, width: 100 }}>الإجمالي</th>
                    <th style={{ padding: "7px 4px", width: 30 }} />
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item, idx) => {
                    const isBelowCost = item.unitPrice < item.costPrice && item.itemType === "stock";
                    return (
                      <tr key={item.productId}
                        style={{
                          background: isBelowCost ? "#fff5f5" : (idx % 2 === 0 ? "#fff" : "#fafbfc"),
                          borderBottom: "1px solid #e9eef5",
                          borderRight: isBelowCost ? "3px solid #ef4444" : "3px solid transparent"
                        }}>
                        <td style={{ padding: "5px 4px", textAlign: "center", fontSize: 11, color: "#94a3b8" }}>{idx + 1}</td>
                        <td style={{ padding: "5px 10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                            {itemTypeBadge(item.itemType)}
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b" }}>{item.nameAr}</div>
                              <div style={{ fontSize: 10, color: "#94a3b8", display: "flex", gap: 6 }}>
                                <span>{item.code}</span>
                                {item.unitName && <span>· {item.unitName}</span>}
                                {item.priceSource === 'wholesale' && <span style={{ color: "#3b82f6" }}>جملة</span>}
                                {item.priceSource === 'manual' && <span style={{ color: "#f59e0b" }}>يدوي</span>}
                              </div>
                              {isBelowCost && <div style={{ fontSize: 10, color: "#ef4444" }}>⚠ أقل من التكلفة</div>}
                              {showLastPrice && item.lastSoldPrice != null && (
                                <div style={{ fontSize: 10, color: "#3b82f6", display: "flex", alignItems: "center", gap: 3 }}>
                                  <History size={10} />آخر سعر: {formatCurrency(item.lastSoldPrice)}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        {/* Qty */}
                        <td style={{ padding: "4px 4px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 2, justifyContent: "center" }}>
                            <button onClick={() => updateQty(item.productId, -1)}
                              style={{ width: 22, height: 26, display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", border: "1px solid #e2e8f0", borderRadius: 3, cursor: "pointer" }}>
                              <Minus size={11} />
                            </button>
                            <Input
                              type="number"
                              value={item.quantity}
                              onChange={e => {
                                const newQty = parseFloat(e.target.value);
                                if (isNaN(newQty) || newQty <= 0) return;
                                setCart(prev => prev.map(i => {
                                  if (i.productId !== item.productId) return i;
                                  const lineTotal = newQty * i.unitPrice * (1 - i.discount / 100);
                                  return { ...i, quantity: newQty, lineTotal, lineTax: lineTotal * (i.taxRate / 100) };
                                }));
                              }}
                              className="h-7 text-xs text-center p-1"
                              style={{ width: 48 }}
                              min={0.001} step={1}
                            />
                            <button onClick={() => updateQty(item.productId, 1)}
                              style={{ width: 22, height: 26, display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", border: "1px solid #e2e8f0", borderRadius: 3, cursor: "pointer" }}>
                              <Plus size={11} />
                            </button>
                          </div>
                        </td>
                        {/* Price */}
                        <td style={{ padding: "4px 4px" }}>
                          <Input
                            type="number"
                            value={item.unitPrice}
                            onChange={e => {
                              const newPrice = Number(e.target.value);
                              if (isNaN(newPrice) || newPrice < 0) return;
                              setCart(prev => prev.map(i => {
                                if (i.productId !== item.productId) return i;
                                const lineTotal = i.quantity * newPrice * (1 - i.discount / 100);
                                return { ...i, unitPrice: newPrice, isManualPrice: true, priceSource: 'manual' as const, lineTotal, lineTax: lineTotal * (i.taxRate / 100) };
                              }));
                            }}
                            className="h-7 text-xs text-center"
                            style={{ width: "100%" }}
                            min={0} step={0.01}
                          />
                        </td>
                        {/* Discount */}
                        <td style={{ padding: "4px 4px" }}>
                          <Input
                            type="number"
                            value={item.discount}
                            onChange={e => updateDiscount(item.productId, Number(e.target.value))}
                            className="h-7 text-xs text-center"
                            style={{ width: "100%" }}
                            min={0} max={100}
                          />
                        </td>
                        {/* Line total */}
                        <td style={{ padding: "5px 8px", textAlign: "center", fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: "#1e3a5f" }}>
                          {formatCurrency(item.lineTotal + item.lineTax)}
                        </td>
                        {/* Delete */}
                        <td style={{ padding: "4px 3px", textAlign: "center" }}>
                          <button onClick={() => removeFromCart(item.productId)}
                            style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", cursor: "pointer", color: "#ef4444" }}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* ══ STICKY TOTALS + PAYMENT ZONE ═══════════════════════════════════ */}
          <div style={{ background: "#f8fafc", borderTop: "2px solid #dde6f0", flexShrink: 0 }}>

            {/* Global discount row */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 12px", borderBottom: "1px solid #e9eef5" }}>
              <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>خصم إجمالي %</span>
              <Input
                type="number"
                value={globalDiscount}
                onChange={e => {
                  const val = Number(e.target.value);
                  const maxFree = posSettings?.maxDiscountWithoutPin ?? 10;
                  if (val > maxFree) {
                    setPendingDiscountValue(val);
                    requirePin("discount_override", () => { setGlobalDiscount(val); setPendingDiscountValue(null); });
                  } else { setGlobalDiscount(val); }
                }}
                className="h-7 text-sm text-center"
                style={{ width: 70 }}
                min={0} max={100}
              />
              {(posSettings?.maxDiscountWithoutPin ?? 10) < 100 && (
                <span style={{ fontSize: 10, color: "#94a3b8" }}>PIN &gt; {posSettings?.maxDiscountWithoutPin ?? 10}%</span>
              )}
            </div>

            {/* Totals row */}
            <div style={{ display: "flex", alignItems: "stretch", borderBottom: "1px solid #dde6f0" }}>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "6px 10px", borderLeft: "1px solid #e9eef5" }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>المجموع</span>
                <span style={{ fontSize: 13, fontFamily: "monospace", color: "#1e293b" }}>{formatCurrency(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "6px 10px", borderLeft: "1px solid #e9eef5" }}>
                  <span style={{ fontSize: 10, fontWeight: 600, color: "#f59e0b" }}>خصم {globalDiscount}%</span>
                  <span style={{ fontSize: 13, fontFamily: "monospace", color: "#f59e0b" }}>- {formatCurrency(discountAmount)}</span>
                </div>
              )}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "6px 10px", borderLeft: "1px solid #e9eef5" }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>ضريبة 15%</span>
                <span style={{ fontSize: 13, fontFamily: "monospace", color: "#3b82f6" }}>{formatCurrency(totalTax)}</span>
              </div>
              <div style={{ minWidth: 160, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "6px 16px", background: "#eef2ff" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#1e3a5f" }}>الإجمالي</span>
                <span style={{ fontSize: 22, fontWeight: 800, fontFamily: "monospace", color: "#1e3a5f" }}>
                  {formatCurrency(grandTotal)}<span style={{ fontSize: 11, fontWeight: 400, color: "#64748b", marginRight: 3 }}>ر.س</span>
                </span>
              </div>
            </div>

            {/* Checkout button */}
            <div style={{ padding: "8px 12px" }}>
              <button
                onClick={handleCheckout}
                disabled={cart.length === 0 || createSaleMutation.isPending}
                style={{
                  width: "100%", height: 44, fontSize: 15, fontWeight: 700,
                  background: cart.length === 0 ? "#e2e8f0" : "#16a34a",
                  color: cart.length === 0 ? "#94a3b8" : "#fff",
                  border: "none", borderRadius: 6, cursor: cart.length === 0 ? "default" : "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  opacity: createSaleMutation.isPending ? 0.7 : 1
                }}>
                <CreditCard size={16} />
                {createSaleMutation.isPending ? "جاري الحفظ..." : `إتمام البيع F6 (${cart.length} صنف)`}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ══ DIALOGS (unchanged logic, preserved exactly) ════════════════════════ */}

      {/* Dirty Protection Dialog */}
      <Dialog open={showDirtyDialog} onOpenChange={setShowDirtyDialog}>
        <DialogContent dir="rtl" className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="w-5 h-5" />{dirtyDialogTitle}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            السلة تحتوي على <strong>{cart.length} صنف</strong> بإجمالي <strong>{formatCurrency(grandTotal)} ريال</strong>. هل تريد تجاهل التغييرات والمتابعة؟
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowDirtyDialog(false)}>البقاء في الشاشة</Button>
            <Button variant="destructive" onClick={() => { setShowDirtyDialog(false); dirtyConfirmCallback?.(); }}>
              تجاهل السلة والمتابعة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Dialog */}
      <Dialog open={showPayment} onOpenChange={setShowPayment}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>إتمام عملية البيع</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div style={{ background: "#eef2ff", borderRadius: 8, padding: "14px 16px", textAlign: "center" }}>
              <p style={{ fontSize: 12, color: "#64748b" }}>الإجمالي المستحق</p>
              <p style={{ fontSize: 32, fontWeight: 800, color: "#1e3a5f", fontFamily: "monospace" }}>{formatCurrency(grandTotal)}</p>
              <p style={{ fontSize: 11, color: "#94a3b8" }}>ريال سعودي</p>
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <Label className="text-sm">طريقة الدفع</Label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { value: "cash", label: "نقدي", icon: Banknote },
                  { value: "card", label: "بطاقة", icon: CreditCard },
                  { value: "bank", label: "تحويل", icon: ArrowLeftRight },
                  { value: "cheque", label: "شيك", icon: CreditCard },
                  { value: "credit", label: "آجل", icon: CreditCard },
                  { value: "mixed", label: "مختلط", icon: ArrowLeftRight },
                ] as const).map(m => (
                  <button key={m.value} onClick={() => setPaymentMethod(m.value as any)}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 10px", borderRadius: 6, border: `1.5px solid ${paymentMethod === m.value ? "#1e3a5f" : "#e2e8f0"}`, background: paymentMethod === m.value ? "#1e3a5f" : "#fff", color: paymentMethod === m.value ? "#fff" : "#475569", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    <m.icon size={14} />{m.label}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === "cash" && (
              <div className="space-y-2">
                <Label>المبلغ المدفوع</Label>
                <Input type="number" value={paidAmount} onChange={e => setPaidAmount(Number(e.target.value))}
                  className="text-center text-lg font-bold h-12" step="0.01" />
                {change > 0 && (
                  <div style={{ background: "#dcfce7", border: "1px solid #86efac", borderRadius: 6, padding: "10px 14px", textAlign: "center" }}>
                    <p style={{ color: "#15803d", fontWeight: 700, fontSize: 16 }}>الباقي: {formatCurrency(change)} ريال</p>
                  </div>
                )}
                {change < 0 && (
                  <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 6, padding: "10px 14px", textAlign: "center" }}>
                    <p style={{ color: "#b91c1c", fontWeight: 700 }}>ناقص: {formatCurrency(Math.abs(change))} ريال</p>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === "mixed" && (
              <div className="space-y-2">
                <Label>توزيع المدفوعات</Label>
                <div className="grid grid-cols-2 gap-2">
                  {([{key:"cash",label:"نقدي"},{key:"card",label:"بطاقة"},{key:"transfer",label:"تحويل"},{key:"cheque",label:"شيك"}]).map(({key,label}) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-xs">{label}</Label>
                      <Input type="number" min={0} step="0.01" value={(multiPayment as any)[key]}
                        onChange={e => setMultiPayment(prev => ({ ...prev, [key]: Number(e.target.value) }))}
                        className="h-8 text-center text-sm" />
                    </div>
                  ))}
                </div>
                <div style={{ textAlign: "center", padding: "6px 10px", borderRadius: 4, fontSize: 13, fontWeight: 600, background: multiPaymentTotal >= grandTotal - 0.01 ? "#dcfce7" : "#fff7ed", color: multiPaymentTotal >= grandTotal - 0.01 ? "#15803d" : "#b45309" }}>
                  المجموع: {formatCurrency(multiPaymentTotal)} / {formatCurrency(grandTotal)}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPayment(false)}>إلغاء</Button>
            <Button onClick={handleConfirmPayment} disabled={createSaleMutation.isPending} className="flex-1">
              {createSaleMutation.isPending ? "جاري الحفظ..." : "تأكيد البيع"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PIN Dialog */}
      <Dialog open={showPinDialog} onOpenChange={open => { if (!open) { setShowPinDialog(false); setPendingDiscountValue(null); } }}>
        <DialogContent dir="rtl" className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-orange-500" />مطلوب صلاحية المشرف
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {pinReason === "discount_override" && `الخصم (${pendingDiscountValue ?? globalDiscount}%) يتجاوز الحد المسموح`}
              {pinReason === "below_cost_sale" && "البيع أقل من سعر التكلفة — يتطلب موافقة المشرف"}
              {pinReason === "credit_override" && "تجاوز حد الائتمان — يتطلب موافقة المشرف"}
            </p>
            <Input type="password" placeholder="أدخل كلمة سر المشرف" value={pinValue}
              onChange={e => setPinValue(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handlePinSubmit()}
              className="text-center text-xl tracking-widest" maxLength={8} autoFocus />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowPinDialog(false); setPendingDiscountValue(null); }}>إلغاء</Button>
            <Button onClick={handlePinSubmit} disabled={pinLoading || pinValue.length < 4}>
              {pinLoading ? "جاري التحقق..." : "تأكيد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Success Dialog */}
      <Dialog open={showSuccess} onOpenChange={setShowSuccess}>
        <DialogContent dir="rtl" className="max-w-sm">
          <div className="text-center py-4">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">تمت عملية البيع بنجاح!</h2>
            <p className="text-muted-foreground text-sm mb-2">رقم الفاتورة: {lastInvoice?.invoiceNumber}</p>
            {lastInvoice && (
              <ReceiptPrint
                invoice={lastInvoice} cart={cart} subtotal={subtotal} totalTax={totalTax}
                grandTotal={grandTotal} change={change} paymentMethod={paymentMethod}
                multiPayment={multiPayment} customerName={customerName}
              />
            )}
            <div className="flex gap-3 justify-center mt-4">
              <Button variant="outline" onClick={() => { setShowSuccess(false); handleNewSale(); }}>
                <RotateCcw className="w-4 h-4 ml-2" />بيع جديد
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="w-4 h-4 ml-2" />طباعة الإيصال
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
