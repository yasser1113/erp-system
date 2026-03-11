/**
 * QuickAddModal — Inline Quick Add for Customer / Supplier / Unit
 *
 * Features:
 * - Opens as a modal without leaving the current screen
 * - Auto-selects the newly created record after creation
 * - Minimal required fields only (fast entry)
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { UserPlus, Truck, Ruler } from "lucide-react";

export type QuickAddType = "customer" | "supplier" | "unit";

interface QuickAddModalProps {
  type: QuickAddType;
  open: boolean;
  onClose: () => void;
  onCreated: (id: number, name: string, meta?: any) => void;
}

// ── Customer Quick Add ──────────────────────────────────────────────────────
function CustomerForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number, name: string, meta?: any) => void }) {
  const [nameAr, setNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentTerms, setPaymentTerms] = useState(0);
  const utils = trpc.useUtils();
  const { data: nextCode } = trpc.customers.getNextCode.useQuery();
  const createMutation = trpc.customers.create.useMutation({
    onSuccess: (data: { id: number }) => {
      toast.success(`تم إضافة العميل: ${nameAr}`);
      utils.customers.list.invalidate();
      onCreated(data.id, nameAr, { id: data.id, nameAr, phone, code: nextCode });
      onClose();
    },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim()) { toast.error("اسم العميل مطلوب"); return; }
    if (!nextCode) { toast.error("جاري تحميل البيانات..."); return; }
    createMutation.mutate({
      code: nextCode,
      nameAr: nameAr.trim(),
      phone: phone || undefined,
      paymentTerms,
      creditLimit: 0,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>اسم العميل (عربي) *</Label>
        <Input value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="مثال: محمد أحمد" autoFocus dir="rtl" />
      </div>
      <div className="space-y-1.5">
        <Label>رقم الهاتف</Label>
        <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="05xxxxxxxx" dir="ltr" />
      </div>
      <div className="space-y-1.5">
        <Label>شروط الدفع</Label>
        <Select value={String(paymentTerms)} onValueChange={v => setPaymentTerms(Number(v))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">نقدي</SelectItem>
            <SelectItem value="credit_30">آجل 30 يوم</SelectItem>
            <SelectItem value="credit_60">آجل 60 يوم</SelectItem>
            <SelectItem value="credit_90">آجل 90 يوم</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>إلغاء</Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? "جاري الحفظ..." : "إضافة العميل"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ── Supplier Quick Add ──────────────────────────────────────────────────────
function SupplierForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number, name: string, meta?: any) => void }) {
  const [nameAr, setNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentTerms, setPaymentTerms] = useState(0);
  const utils = trpc.useUtils();
  const { data: nextCode } = trpc.suppliers.getNextCode.useQuery();
  const createMutation = trpc.suppliers.create.useMutation({
    onSuccess: (data: { id: number }) => {
      toast.success(`تم إضافة المورد: ${nameAr}`);
      utils.suppliers.list.invalidate();
      onCreated(data.id, nameAr, { id: data.id, nameAr, phone });
      onClose();
    },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim()) { toast.error("اسم المورد مطلوب"); return; }
    if (!nextCode) { toast.error("جاري تحميل البيانات..."); return; }
    createMutation.mutate({
      code: nextCode,
      nameAr: nameAr.trim(),
      phone: phone || undefined,
      paymentTerms,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>اسم المورد (عربي) *</Label>
        <Input value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="مثال: شركة التوريد" autoFocus dir="rtl" />
      </div>
      <div className="space-y-1.5">
        <Label>رقم الهاتف</Label>
        <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="05xxxxxxxx" dir="ltr" />
      </div>
      <div className="space-y-1.5">
        <Label>شروط الدفع</Label>
        <Select value={String(paymentTerms)} onValueChange={v => setPaymentTerms(Number(v))}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="0">نقدي</SelectItem>
            <SelectItem value="30">آجل 30 يوم</SelectItem>
            <SelectItem value="60">آجل 60 يوم</SelectItem>
            <SelectItem value="90">آجل 90 يوم</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>إلغاء</Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? "جاري الحفظ..." : "إضافة المورد"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ── Unit Quick Add ──────────────────────────────────────────────────────────
function UnitForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number, name: string, meta?: any) => void }) {
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const utils = trpc.useUtils();
  const createMutation = trpc.products.createUnit.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إضافة الوحدة: ${nameAr}`);
      utils.products.getUnits.invalidate();
      onCreated(data.id, nameAr, { id: data.id, nameAr, nameEn });
      onClose();
    },
    onError: (e) => toast.error(`خطأ: ${e.message}`),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim()) { toast.error("اسم الوحدة مطلوب"); return; }
    createMutation.mutate({ nameAr: nameAr.trim(), nameEn: nameEn || nameAr });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>اسم الوحدة (عربي) *</Label>
        <Input value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="مثال: كيلوجرام" autoFocus dir="rtl" />
      </div>
      <div className="space-y-1.5">
        <Label>اسم الوحدة (إنجليزي)</Label>
        <Input value={nameEn} onChange={e => setNameEn(e.target.value)} placeholder="e.g. Kilogram" dir="ltr" />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>إلغاء</Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? "جاري الحفظ..." : "إضافة الوحدة"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ── Main Modal ──────────────────────────────────────────────────────────────
export default function QuickAddModal({ type, open, onClose, onCreated }: QuickAddModalProps) {
  const titles: Record<QuickAddType, { title: string; icon: React.ElementType }> = {
    customer: { title: "إضافة عميل جديد", icon: UserPlus },
    supplier: { title: "إضافة مورد جديد", icon: Truck },
    unit: { title: "إضافة وحدة جديدة", icon: Ruler },
  };
  const { title, icon: Icon } = titles[type];

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-primary" />
            {title}
          </DialogTitle>
        </DialogHeader>
        {type === "customer" && <CustomerForm onClose={onClose} onCreated={onCreated} />}
        {type === "supplier" && <SupplierForm onClose={onClose} onCreated={onCreated} />}
        {type === "unit" && <UnitForm onClose={onClose} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  );
}
