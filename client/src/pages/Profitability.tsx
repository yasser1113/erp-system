/**
 * Profitability – Enterprise Analytics Mode
 * ──────────────────────────────────────────
 * 10 tabs: Item / Customer / SalesRep / CostCenter / Department / Period /
 *          Top-Bottom / Discount Impact / Proof Report / GL Reconciliation
 * All COGS values use cost_snapshot frozen at posting time.
 */
import { useState, useMemo, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  TrendingUp, TrendingDown, DollarSign, BarChart3, Users, Package,
  UserCheck, Building2, Calendar, Trophy, AlertTriangle, ChevronRight,
  RefreshCw, Eye, ShieldCheck, Percent,
} from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const fmt = (n: number) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const pct = (n: number) => `${n.toFixed(2)}%`;

function MarginBadge({ value }: { value: number }) {
  if (value >= 30) return <Badge className="bg-green-100 text-green-800 border-0">{pct(value)}</Badge>;
  if (value >= 15) return <Badge className="bg-yellow-100 text-yellow-800 border-0">{pct(value)}</Badge>;
  if (value >= 0)  return <Badge className="bg-orange-100 text-orange-800 border-0">{pct(value)}</Badge>;
  return <Badge className="bg-red-100 text-red-800 border-0">{pct(value)}</Badge>;
}

function GrowthBadge({ value }: { value: number }) {
  if (value > 0) return (
    <span className="flex items-center gap-1 text-green-600 text-xs font-medium">
      <TrendingUp className="w-3 h-3" />+{pct(value)}
    </span>
  );
  if (value < 0) return (
    <span className="flex items-center gap-1 text-red-600 text-xs font-medium">
      <TrendingDown className="w-3 h-3" />{pct(value)}
    </span>
  );
  return <span className="text-muted-foreground text-xs">—</span>;
}

function formatDate(d: any) {
  if (!d) return "—";
  const s = typeof d === "string" ? d : new Date(d).toISOString();
  return s.substring(0, 10);
}

// ─────────────────────────────────────────────────────────────────────────────
// KPI Card
// ─────────────────────────────────────────────────────────────────────────────
function KpiCard({ title, value, sub, icon: Icon, color }: {
  title: string; value: string; sub?: string;
  icon: React.ElementType; color: string;
}) {
  return (
    <Card className="border-0 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted-foreground mb-1">{title}</p>
            <p className="text-xl font-bold">{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
          </div>
          <div className={`p-2 rounded-lg ${color}`}>
            <Icon className="w-4 h-4 text-white" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Filter Panel
// ─────────────────────────────────────────────────────────────────────────────
interface FilterState {
  fromDate: string; toDate: string; saleType: string;
  salesRepId: string; customerId: string; warehouseId: string;
  costCenterId: string; departmentTagId: string;
}

function FilterPanel({ filter, onChange, onApply }: {
  filter: FilterState;
  onChange: (f: FilterState) => void;
  onApply: () => void;
}) {
  const set = (key: keyof FilterState, val: string) => onChange({ ...filter, [key]: val });
  return (
    <Card className="border-0 shadow-sm mb-4">
      <CardContent className="p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          <div>
            <Label className="text-xs">من تاريخ</Label>
            <Input type="date" value={filter.fromDate}
              onChange={e => set("fromDate", e.target.value)} className="h-8 text-sm" />
          </div>
          <div>
            <Label className="text-xs">إلى تاريخ</Label>
            <Input type="date" value={filter.toDate}
              onChange={e => set("toDate", e.target.value)} className="h-8 text-sm" />
          </div>
          <div>
            <Label className="text-xs">نوع البيع</Label>
            <Select value={filter.saleType} onValueChange={v => set("saleType", v)}>
              <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="الكل" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">الكل</SelectItem>
                <SelectItem value="POS">نقطة بيع</SelectItem>
                <SelectItem value="wholesale">جملة</SelectItem>
                <SelectItem value="service">خدمة</SelectItem>
                <SelectItem value="bundle">حزمة</SelectItem>
                <SelectItem value="stock">مخزون</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">رقم العميل</Label>
            <Input placeholder="اختياري" value={filter.customerId}
              onChange={e => set("customerId", e.target.value)} className="h-8 text-sm" />
          </div>
          <div>
            <Label className="text-xs">رقم المندوب</Label>
            <Input placeholder="اختياري" value={filter.salesRepId}
              onChange={e => set("salesRepId", e.target.value)} className="h-8 text-sm" />
          </div>
          <div className="flex items-end">
            <Button onClick={onApply} size="sm" className="w-full h-8">تطبيق الفلتر</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Table helpers
// ─────────────────────────────────────────────────────────────────────────────
const TH = ({ children, right }: { children: React.ReactNode; right?: boolean }) => (
  <th className={`px-3 py-2 text-xs font-semibold text-muted-foreground border-b ${right ? "text-left" : "text-right"}`}>
    {children}
  </th>
);
const TD = ({ children, right, bold, className = "" }: {
  children: React.ReactNode; right?: boolean; bold?: boolean; className?: string;
}) => (
  <td className={`px-3 py-2 text-sm border-b border-border/30 ${right ? "text-left" : "text-right"} ${bold ? "font-semibold" : ""} ${className}`}>
    {children}
  </td>
);

function EmptyState() {
  return (
    <div className="text-center py-12 text-muted-foreground">
      <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-30" />
      <p className="text-sm">لا توجد بيانات. قم بترحيل فواتير أولاً أو اضغط "إعادة بناء".</p>
    </div>
  );
}
function LoadingState() {
  return <div className="text-center py-8 text-muted-foreground text-sm">جاري التحميل...</div>;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Profit by Item
// ─────────────────────────────────────────────────────────────────────────────
function ProfitByItemTable({ data, onDrilldown }: {
  data: any[];
  onDrilldown: (productId: number, productName: string) => void;
}) {
  if (!data.length) return <EmptyState />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="bg-muted/30">
          <tr>
            <TH>الصنف</TH><TH>الكمية</TH><TH>الإيراد الصافي</TH>
            <TH>التكلفة (COGS)</TH><TH>إجمالي الربح</TH>
            <TH>هامش %</TH><TH>الفواتير</TH><TH right>تفاصيل</TH>
          </tr>
        </thead>
        <tbody>
          {data.map((r, i) => (
            <tr key={r.productId} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
              <TD>
                <div className="font-medium">{r.productName}</div>
                <div className="text-xs text-muted-foreground">{r.productCode}</div>
              </TD>
              <TD>{fmt(r.totalQty)}</TD>
              <TD>{fmt(r.totalRevenue)}</TD>
              <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
              <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>
                {fmt(r.grossProfit)}
              </TD>
              <TD><MarginBadge value={r.marginPct} /></TD>
              <TD>{r.invoiceCount}</TD>
              <TD right>
                <Button variant="ghost" size="sm" className="h-7 px-2"
                  onClick={() => onDrilldown(r.productId, r.productName)}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </TD>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Profit by Customer
// ─────────────────────────────────────────────────────────────────────────────
function ProfitByCustomerTable({ data, onDrilldown }: {
  data: any[];
  onDrilldown: (customerId: number, customerName: string) => void;
}) {
  if (!data.length) return <EmptyState />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="bg-muted/30">
          <tr>
            <TH>العميل</TH><TH>الإيراد</TH><TH>التكلفة</TH>
            <TH>إجمالي الربح</TH><TH>هامش %</TH>
            <TH>الفواتير</TH><TH>آخر بيع</TH><TH right>تفاصيل</TH>
          </tr>
        </thead>
        <tbody>
          {data.map((r, i) => (
            <tr key={r.customerId} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
              <TD bold>{r.customerName || "عميل نقدي"}</TD>
              <TD>{fmt(r.totalRevenue)}</TD>
              <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
              <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>
                {fmt(r.grossProfit)}
              </TD>
              <TD><MarginBadge value={r.marginPct} /></TD>
              <TD>{r.invoiceCount}</TD>
              <TD>{formatDate(r.lastSaleDate)}</TD>
              <TD right>
                <Button variant="ghost" size="sm" className="h-7 px-2"
                  onClick={() => onDrilldown(r.customerId, r.customerName || "عميل نقدي")}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </TD>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Generic Profit Table
// ─────────────────────────────────────────────────────────────────────────────
function GenericProfitTable({ data, nameKey, nameLabel }: {
  data: any[]; nameKey: string; nameLabel: string;
}) {
  if (!data.length) return <EmptyState />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="bg-muted/30">
          <tr>
            <TH>{nameLabel}</TH><TH>الإيراد</TH><TH>التكلفة</TH>
            <TH>إجمالي الربح</TH><TH>هامش %</TH><TH>الفواتير</TH>
          </tr>
        </thead>
        <tbody>
          {data.map((r, i) => (
            <tr key={i} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
              <TD bold>{r[nameKey] || "غير محدد"}</TD>
              <TD>{fmt(r.totalRevenue)}</TD>
              <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
              <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>
                {fmt(r.grossProfit)}
              </TD>
              <TD><MarginBadge value={r.marginPct} /></TD>
              <TD>{r.invoiceCount}</TD>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Profit by Period
// ─────────────────────────────────────────────────────────────────────────────
function ProfitByPeriodTable({ data, groupBy, onGroupByChange }: {
  data: any[]; groupBy: string; onGroupByChange: (v: string) => void;
}) {
  const maxProfit = data.length ? Math.max(...data.map(r => r.grossProfit), 1) : 1;
  return (
    <div>
      <div className="flex gap-2 mb-4">
        {[["daily","يومي"],["monthly","شهري"],["quarterly","ربعي"],["yearly","سنوي"]].map(([g, l]) => (
          <Button key={g} size="sm" variant={groupBy === g ? "default" : "outline"}
            onClick={() => onGroupByChange(g)} className="h-7 text-xs">{l}</Button>
        ))}
      </div>
      {data.length > 0 && (
        <div className="mb-4 p-3 bg-muted/20 rounded-lg">
          <p className="text-xs text-muted-foreground mb-2">اتجاه الربح الإجمالي</p>
          <div className="flex items-end gap-1 h-16">
            {data.map((r, i) => {
              const h = Math.max(4, (r.grossProfit / maxProfit) * 60);
              return (
                <div key={i} className="flex flex-col items-center flex-1 min-w-0">
                  <div className={`w-full rounded-t-sm ${r.grossProfit < 0 ? "bg-red-400" : "bg-primary/70"}`}
                    style={{ height: `${h}px` }} title={`${r.periodLabel}: ${fmt(r.grossProfit)}`} />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-xs text-muted-foreground">{data[0]?.periodLabel}</span>
            <span className="text-xs text-muted-foreground">{data[data.length - 1]?.periodLabel}</span>
          </div>
        </div>
      )}
      {!data.length ? <EmptyState /> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-muted/30">
              <tr>
                <TH>الفترة</TH><TH>الإيراد</TH><TH>التكلفة</TH>
                <TH>إجمالي الربح</TH><TH>هامش %</TH><TH>نمو %</TH><TH>الفواتير</TH>
              </tr>
            </thead>
            <tbody>
              {data.map((r, i) => (
                <tr key={i} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
                  <TD bold>{r.periodLabel}</TD>
                  <TD>{fmt(r.totalRevenue)}</TD>
                  <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                  <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>
                    {fmt(r.grossProfit)}
                  </TD>
                  <TD><MarginBadge value={r.marginPct} /></TD>
                  <TD><GrowthBadge value={r.growthPct} /></TD>
                  <TD>{r.invoiceCount}</TD>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Top / Bottom
// ─────────────────────────────────────────────────────────────────────────────
function TopBottomPanel({ data }: { data: any }) {
  const [view, setView] = useState<"topItems"|"lowestMargin"|"topCustomers"|"negativeProfit"|"belowCost">("topItems");
  const views = [
    { key: "topItems",       label: "أفضل أصناف ربحاً",   icon: Trophy },
    { key: "lowestMargin",   label: "أدنى هامش",           icon: TrendingDown },
    { key: "topCustomers",   label: "أفضل عملاء إيراداً",  icon: Users },
    { key: "negativeProfit", label: "خسائر بالفاتورة",     icon: AlertTriangle },
    { key: "belowCost",      label: "بيع بأقل من التكلفة", icon: AlertTriangle },
  ] as const;

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        {views.map(({ key, label, icon: Icon }) => (
          <Button key={key} size="sm" variant={view === key ? "default" : "outline"}
            onClick={() => setView(key as any)} className="h-8 text-xs gap-1">
            <Icon className="w-3 h-3" />{label}
          </Button>
        ))}
      </div>

      {view === "topItems" && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-muted/30">
              <tr><TH>#</TH><TH>الصنف</TH><TH>الإيراد</TH><TH>التكلفة</TH><TH>الربح</TH><TH>هامش %</TH><TH>الفواتير</TH></tr>
            </thead>
            <tbody>
              {(data?.topItems || []).map((r: any, i: number) => (
                <tr key={r.productId} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
                  <TD><span className="font-bold text-primary">{i+1}</span></TD>
                  <TD bold>{r.productName}</TD>
                  <TD>{fmt(r.totalRevenue)}</TD>
                  <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                  <TD bold className="text-green-700">{fmt(r.grossProfit)}</TD>
                  <TD><MarginBadge value={r.marginPct} /></TD>
                  <TD>{r.invoiceCount}</TD>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "lowestMargin" && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-muted/30">
              <tr><TH>#</TH><TH>الصنف</TH><TH>الإيراد</TH><TH>التكلفة</TH><TH>الربح</TH><TH>هامش %</TH><TH>الفواتير</TH></tr>
            </thead>
            <tbody>
              {(data?.lowestMargin || []).map((r: any, i: number) => (
                <tr key={r.productId} className="bg-orange-50/50">
                  <TD><span className="font-bold text-orange-600">{i+1}</span></TD>
                  <TD bold>{r.productName}</TD>
                  <TD>{fmt(r.totalRevenue)}</TD>
                  <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                  <TD bold className={r.grossProfit >= 0 ? "text-yellow-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                  <TD><MarginBadge value={r.marginPct} /></TD>
                  <TD>{r.invoiceCount}</TD>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "topCustomers" && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-muted/30">
              <tr><TH>#</TH><TH>العميل</TH><TH>الإيراد</TH><TH>التكلفة</TH><TH>الربح</TH><TH>هامش %</TH><TH>الفواتير</TH></tr>
            </thead>
            <tbody>
              {(data?.topCustomers || []).map((r: any, i: number) => (
                <tr key={r.customerId} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
                  <TD><span className="font-bold text-primary">{i+1}</span></TD>
                  <TD bold>{r.customerName || "عميل نقدي"}</TD>
                  <TD>{fmt(r.totalRevenue)}</TD>
                  <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                  <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                  <TD><MarginBadge value={r.marginPct} /></TD>
                  <TD>{r.invoiceCount}</TD>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "negativeProfit" && (
        (data?.negativeProfit || []).length === 0
          ? <div className="text-center py-8 text-green-600 font-medium">✓ لا توجد فواتير بخسارة في هذه الفترة</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-red-50">
                  <tr><TH>رقم الفاتورة</TH><TH>التاريخ</TH><TH>العميل</TH><TH>المندوب</TH><TH>الإيراد</TH><TH>التكلفة</TH><TH>الخسارة</TH><TH>هامش %</TH></tr>
                </thead>
                <tbody>
                  {(data?.negativeProfit || []).map((r: any) => (
                    <tr key={r.invoiceId} className="bg-red-50/50">
                      <TD bold className="text-red-700">{r.invoiceNumber}</TD>
                      <TD>{formatDate(r.invoiceDate)}</TD>
                      <TD>{r.customerName || "—"}</TD>
                      <TD>{r.salesRepName || "—"}</TD>
                      <TD>{fmt(r.totalRevenue)}</TD>
                      <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                      <TD bold className="text-red-700">{fmt(r.grossProfit)}</TD>
                      <TD><MarginBadge value={r.marginPct} /></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
      )}

      {view === "belowCost" && (
        (data?.belowCost || []).length === 0
          ? <div className="text-center py-8 text-green-600 font-medium">✓ لا توجد مبيعات بأقل من التكلفة</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-red-50">
                  <tr><TH>الفاتورة</TH><TH>التاريخ</TH><TH>الصنف</TH><TH>العميل</TH><TH>سعر البيع</TH><TH>التكلفة/وحدة</TH><TH>الخصم</TH><TH>الخسارة</TH><TH>هامش %</TH></tr>
                </thead>
                <tbody>
                  {(data?.belowCost || []).map((r: any, i: number) => (
                    <tr key={i} className="bg-red-50/50">
                      <TD bold className="text-red-700">{r.invoiceNumber}</TD>
                      <TD>{formatDate(r.invoiceDate)}</TD>
                      <TD>{r.productName}</TD>
                      <TD>{r.customerName || "—"}</TD>
                      <TD>{fmt(r.unitPrice)}</TD>
                      <TD className="text-orange-700">{fmt(r.costPerUnit)}</TD>
                      <TD className="text-yellow-700">{fmt(r.discountAmount)}</TD>
                      <TD bold className="text-red-700">{fmt(r.grossProfit)}</TD>
                      <TD><MarginBadge value={r.marginPct} /></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Discount Impact
// ─────────────────────────────────────────────────────────────────────────────
function DiscountImpactPanel({ data }: { data: any }) {
  if (!data) return <EmptyState />;
  const s = data.summary;
  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <KpiCard title="الإيراد الإجمالي" value={fmt(s.grossRevenue)} icon={DollarSign} color="bg-blue-500" />
        <KpiCard title="إجمالي الخصومات" value={fmt(s.totalDiscount)} icon={Percent} color="bg-orange-500" />
        <KpiCard title="الإيراد الصافي" value={fmt(s.netRevenue)} icon={TrendingUp} color="bg-green-500" />
        <KpiCard title="معدل الخصم الإجمالي" value={pct(s.overallDiscountRate)} icon={BarChart3} color="bg-purple-500" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="bg-muted/30">
            <tr>
              <TH>الصنف</TH><TH>الإيراد الإجمالي</TH><TH>الخصم</TH>
              <TH>معدل الخصم %</TH><TH>الإيراد الصافي</TH>
              <TH>التكلفة</TH><TH>الربح</TH><TH>هامش %</TH><TH>الفواتير</TH>
            </tr>
          </thead>
          <tbody>
            {(data.byItem || []).map((r: any, i: number) => (
              <tr key={r.productId} className={i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
                <TD bold>{r.productName}</TD>
                <TD>{fmt(r.grossRevenue)}</TD>
                <TD className="text-orange-700">{fmt(r.totalDiscount)}</TD>
                <TD>
                  <Badge className={r.discountRatePct > 20 ? "bg-red-100 text-red-800 border-0" : "bg-yellow-100 text-yellow-800 border-0"}>
                    {pct(r.discountRatePct)}
                  </Badge>
                </TD>
                <TD>{fmt(r.netRevenue)}</TD>
                <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                <TD><MarginBadge value={r.marginPct} /></TD>
                <TD>{r.invoiceCount}</TD>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Proof Report
// ─────────────────────────────────────────────────────────────────────────────
function ProofReportPanel({ filter }: { filter: FilterState }) {
  const { data = [], isLoading } = trpc.profitability.getProofReport.useQuery({
    fromDate: filter.fromDate || undefined,
    toDate:   filter.toDate || undefined,
    limit:    100,
  });
  if (isLoading) return <LoadingState />;
  if (!data.length) return <EmptyState />;
  const inconsistent = (data as any[]).filter(r => !r.isConsistent);
  return (
    <div>
      {inconsistent.length > 0 ? (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-sm text-red-700 font-medium">⚠ تحذير: {inconsistent.length} سطر يحتوي على فارق في cost_snapshot</p>
        </div>
      ) : (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-sm text-green-700 font-medium flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            جميع سطور التكلفة متسقة مع cost_snapshot المحفوظ عند الترحيل
          </p>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="bg-muted/30">
            <tr>
              <TH>الفاتورة</TH><TH>التاريخ</TH><TH>الصنف</TH><TH>العميل</TH>
              <TH>الكمية</TH><TH>COGS/وحدة</TH><TH>costSnapshot</TH>
              <TH>الفارق</TH><TH>الربح</TH><TH>هامش %</TH><TH>سليم؟</TH>
            </tr>
          </thead>
          <tbody>
            {(data as any[]).map((r, i) => (
              <tr key={i} className={!r.isConsistent ? "bg-red-50/70" : i % 2 === 0 ? "bg-background" : "bg-muted/10"}>
                <TD bold>{r.invoiceNumber}</TD>
                <TD>{formatDate(r.invoiceDate)}</TD>
                <TD>{r.productName}</TD>
                <TD>{r.customerName || "—"}</TD>
                <TD>{fmt(r.qty)}</TD>
                <TD className="text-orange-700">{fmt(r.cogsPerUnit)}</TD>
                <TD className="text-blue-700">{fmt(r.lineCostSnapshot)}</TD>
                <TD className={r.snapshotDiff > 0.01 ? "text-red-700 font-semibold" : "text-green-700"}>
                  {r.snapshotDiff.toFixed(4)}
                </TD>
                <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                <TD><MarginBadge value={r.marginPct} /></TD>
                <TD>{r.isConsistent ? <span className="text-green-600 text-xs">✓</span> : <span className="text-red-600 text-xs font-bold">✗</span>}</TD>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. GL Reconciliation
// ─────────────────────────────────────────────────────────────────────────────
function GLReconciliation({ filter }: { filter: any }) {
  const { data, isLoading } = trpc.profitability.reconcileWithGL.useQuery(filter);
  if (isLoading) return <LoadingState />;
  if (!data) return <EmptyState />;
  return (
    <div className="grid grid-cols-2 gap-4">
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm">الإيراد</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>profit_line_facts</span><span className="font-mono">{fmt(data.profitFactsRevenue)}</span></div>
            <div className="flex justify-between"><span>دفتر الأستاذ (GL)</span><span className="font-mono">{fmt(data.glRevenue)}</span></div>
            <div className={`flex justify-between font-semibold ${data.revenueMatch ? "text-green-600" : "text-red-600"}`}>
              <span>{data.revenueMatch ? "✓ متطابق" : "✗ فارق"}</span>
              <span>{fmt(Math.abs(data.profitFactsRevenue - data.glRevenue))}</span>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm">التكلفة (COGS)</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>profit_line_facts</span><span className="font-mono">{fmt(data.profitFactsCogs)}</span></div>
            <div className="flex justify-between"><span>دفتر الأستاذ (GL)</span><span className="font-mono">{fmt(data.glCogs)}</span></div>
            <div className={`flex justify-between font-semibold ${data.cogsMatch ? "text-green-600" : "text-red-600"}`}>
              <span>{data.cogsMatch ? "✓ متطابق" : "✗ فارق"}</span>
              <span>{fmt(Math.abs(data.profitFactsCogs - data.glCogs))}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Drill-down: Customer → Invoices
// ─────────────────────────────────────────────────────────────────────────────
function CustomerDrilldownModal({ customerId, customerName, fromDate, toDate, onClose, onInvoiceClick }: {
  customerId: number; customerName: string;
  fromDate?: string; toDate?: string;
  onClose: () => void;
  onInvoiceClick: (invoiceId: number) => void;
}) {
  const { data, isLoading } = trpc.profitability.getDrilldownCustomerInvoices.useQuery({
    customerId, fromDate, toDate,
  });
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>ربحية العميل: {customerName}</DialogTitle></DialogHeader>
        {isLoading ? <LoadingState /> : !data ? <EmptyState /> : (
          <div>
            <div className="grid grid-cols-4 gap-3 mb-4">
              {[
                ["الإيراد", fmt(data.summary.totalRevenue), ""],
                ["التكلفة", fmt(data.summary.totalCogs), "text-orange-700"],
                ["الربح", fmt(data.summary.grossProfit), data.summary.grossProfit >= 0 ? "text-green-700" : "text-red-700"],
                ["هامش %", pct(data.summary.marginPct), ""],
              ].map(([label, val, cls]) => (
                <div key={label} className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className={`font-bold text-sm ${cls}`}>{val}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-muted/30">
                  <tr><TH>رقم الفاتورة</TH><TH>التاريخ</TH><TH>النوع</TH><TH>المندوب</TH><TH>الإيراد</TH><TH>التكلفة</TH><TH>الربح</TH><TH>هامش %</TH><TH right>تفاصيل</TH></tr>
                </thead>
                <tbody>
                  {data.invoices.map((r: any) => (
                    <tr key={r.invoiceId} className="hover:bg-muted/20 cursor-pointer"
                      onClick={() => onInvoiceClick(r.invoiceId)}>
                      <TD bold className="text-primary">{r.invoiceNumber}</TD>
                      <TD>{formatDate(r.invoiceDate)}</TD>
                      <TD><Badge variant={r.invoiceType === "return" ? "destructive" : "secondary"} className="text-xs">{r.invoiceType === "return" ? "مرتجع" : "بيع"}</Badge></TD>
                      <TD>{r.salesRepName || "—"}</TD>
                      <TD>{fmt(r.totalRevenue)}</TD>
                      <TD className="text-orange-700">{fmt(r.totalCogs)}</TD>
                      <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                      <TD><MarginBadge value={r.marginPct} /></TD>
                      <TD right><Button variant="ghost" size="sm" className="h-7 px-2"><Eye className="w-3 h-3" /></Button></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Drill-down: Item → Invoices
// ─────────────────────────────────────────────────────────────────────────────
function ItemDrilldownModal({ productId, productName, fromDate, toDate, onClose, onInvoiceClick }: {
  productId: number; productName: string;
  fromDate?: string; toDate?: string;
  onClose: () => void;
  onInvoiceClick: (invoiceId: number) => void;
}) {
  const { data, isLoading } = trpc.profitability.getDrilldownItemInvoices.useQuery({
    productId, fromDate, toDate,
  });
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>ربحية الصنف: {productName}</DialogTitle></DialogHeader>
        {isLoading ? <LoadingState /> : !data ? <EmptyState /> : (
          <div>
            <div className="grid grid-cols-4 gap-3 mb-4">
              {[
                ["الكمية الكلية", fmt(data.summary.totalQty), ""],
                ["الإيراد", fmt(data.summary.totalRevenue), ""],
                ["الربح", fmt(data.summary.grossProfit), data.summary.grossProfit >= 0 ? "text-green-700" : "text-red-700"],
                ["هامش %", pct(data.summary.marginPct), ""],
              ].map(([label, val, cls]) => (
                <div key={label} className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className={`font-bold text-sm ${cls}`}>{val}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-muted/30">
                  <tr><TH>رقم الفاتورة</TH><TH>التاريخ</TH><TH>النوع</TH><TH>العميل</TH><TH>المندوب</TH><TH>الكمية</TH><TH>سعر البيع</TH><TH>الإيراد</TH><TH>الربح</TH><TH>هامش %</TH><TH right>تفاصيل</TH></tr>
                </thead>
                <tbody>
                  {data.invoices.map((r: any) => (
                    <tr key={r.invoiceId} className="hover:bg-muted/20 cursor-pointer"
                      onClick={() => onInvoiceClick(r.invoiceId)}>
                      <TD bold className="text-primary">{r.invoiceNumber}</TD>
                      <TD>{formatDate(r.invoiceDate)}</TD>
                      <TD><Badge variant={r.invoiceType === "return" ? "destructive" : "secondary"} className="text-xs">{r.invoiceType === "return" ? "مرتجع" : "بيع"}</Badge></TD>
                      <TD>{r.customerName || "—"}</TD>
                      <TD>{r.salesRepName || "—"}</TD>
                      <TD>{fmt(r.qty)}</TD>
                      <TD>{fmt(r.unitPrice)}</TD>
                      <TD>{fmt(r.netRevenue)}</TD>
                      <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                      <TD><MarginBadge value={r.marginPct} /></TD>
                      <TD right><Button variant="ghost" size="sm" className="h-7 px-2"><Eye className="w-3 h-3" /></Button></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Drill-down: Invoice → Lines + cost_snapshot audit
// ─────────────────────────────────────────────────────────────────────────────
function InvoiceLinesDrilldownModal({ invoiceId, onClose }: {
  invoiceId: number; onClose: () => void;
}) {
  const { data, isLoading } = trpc.profitability.getDrilldownInvoiceLines.useQuery({ invoiceId });
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            تفاصيل الفاتورة: {data?.invoice?.invoiceNumber || `#${invoiceId}`}
            {data?.invoice?.isReversed && <Badge variant="destructive" className="mr-2 text-xs">محلولة</Badge>}
          </DialogTitle>
        </DialogHeader>
        {isLoading ? <LoadingState /> : !data ? <EmptyState /> : (
          <div>
            {data.invoice && (
              <div className="grid grid-cols-3 gap-3 mb-4 p-3 bg-muted/20 rounded-lg text-sm">
                <div><span className="text-muted-foreground">العميل: </span><span className="font-medium">{data.invoice.customerName || "—"}</span></div>
                <div><span className="text-muted-foreground">المندوب: </span><span className="font-medium">{data.invoice.salesRepName || "—"}</span></div>
                <div><span className="text-muted-foreground">المستودع: </span><span className="font-medium">{data.invoice.warehouseName || "—"}</span></div>
                <div><span className="text-muted-foreground">التاريخ: </span><span className="font-medium">{formatDate(data.invoice.invoiceDate)}</span></div>
                <div><span className="text-muted-foreground">الإجمالي: </span><span className="font-bold">{fmt(data.invoice.totalAmount)}</span></div>
                <div><span className="text-muted-foreground">الربح المحفوظ: </span><span className="font-bold text-green-700">{fmt(data.invoice.grossProfitSnapshot)}</span></div>
              </div>
            )}

            <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />سطور الربحية (محسوبة عند الترحيل)
            </h4>
            <div className="overflow-x-auto mb-4">
              <table className="w-full border-collapse">
                <thead className="bg-muted/30">
                  <tr><TH>الصنف</TH><TH>الكمية</TH><TH>سعر البيع</TH><TH>الخصم</TH><TH>الإيراد الصافي</TH><TH>COGS</TH><TH>الربح</TH><TH>هامش %</TH></tr>
                </thead>
                <tbody>
                  {data.profitLines.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/30">
                      <TD bold>{r.productName}</TD>
                      <TD>{fmt(r.qty)}</TD>
                      <TD>{fmt(r.unitPrice)}</TD>
                      <TD className="text-yellow-700">{fmt(r.discountAmt)}</TD>
                      <TD>{fmt(r.netRevenue)}</TD>
                      <TD className="text-orange-700">{fmt(r.cogs)}</TD>
                      <TD bold className={r.grossProfit >= 0 ? "text-green-700" : "text-red-700"}>{fmt(r.grossProfit)}</TD>
                      <TD><MarginBadge value={r.marginPct} /></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              تدقيق cost_snapshot (القيمة المحفوظة عند الترحيل)
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-blue-50">
                  <tr><TH>الصنف</TH><TH>الكمية</TH><TH>costPrice</TH><TH>costSnapshot</TH><TH>bundleCostSnapshot</TH><TH>الخصم</TH><TH>إجمالي السطر</TH><TH>نوع</TH></tr>
                </thead>
                <tbody>
                  {data.auditLines.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/30">
                      <TD bold>{r.productName}</TD>
                      <TD>{fmt(r.quantity)}</TD>
                      <TD className="text-muted-foreground">{fmt(r.costPrice)}</TD>
                      <TD bold className="text-blue-700">{fmt(r.costSnapshot)}</TD>
                      <TD className="text-purple-700">{r.isBundleLine ? fmt(r.bundleCostSnapshot) : "—"}</TD>
                      <TD className="text-yellow-700">{fmt(r.discountAmount)}</TD>
                      <TD>{fmt(r.lineTotal)}</TD>
                      <TD><Badge variant="outline" className="text-xs">{r.isBundleLine ? "حزمة" : "مخزون"}</Badge></TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────────
export default function Profitability() {
  const [filter, setFilter] = useState<FilterState>({
    fromDate: "", toDate: "", saleType: "all",
    salesRepId: "", customerId: "", warehouseId: "",
    costCenterId: "", departmentTagId: "",
  });
  const [appliedFilter, setAppliedFilter] = useState<FilterState>(filter);
  const [periodGroupBy, setPeriodGroupBy] = useState("monthly");

  const [drillCustomer, setDrillCustomer] = useState<{ id: number; name: string } | null>(null);
  const [drillItem, setDrillItem] = useState<{ id: number; name: string } | null>(null);
  const [drillInvoice, setDrillInvoice] = useState<number | null>(null);

  const queryInput = useMemo(() => ({
    fromDate:        appliedFilter.fromDate || undefined,
    toDate:          appliedFilter.toDate || undefined,
    saleType:        (appliedFilter.saleType !== "all" ? appliedFilter.saleType : undefined) as any,
    salesRepId:      appliedFilter.salesRepId ? Number(appliedFilter.salesRepId) : undefined,
    customerId:      appliedFilter.customerId ? Number(appliedFilter.customerId) : undefined,
    warehouseId:     appliedFilter.warehouseId ? Number(appliedFilter.warehouseId) : undefined,
    costCenterId:    appliedFilter.costCenterId ? Number(appliedFilter.costCenterId) : undefined,
    departmentTagId: appliedFilter.departmentTagId ? Number(appliedFilter.departmentTagId) : undefined,
  }), [appliedFilter]);

  const { data: kpis } = trpc.profitability.getSummaryKPIs.useQuery(queryInput);
  const { data: byItem = [], isLoading: itemLoading } = trpc.profitability.getByItem.useQuery(queryInput);
  const { data: byCustomer = [], isLoading: custLoading } = trpc.profitability.getByCustomer.useQuery(queryInput);
  const { data: bySalesRep = [], isLoading: repLoading } = trpc.profitability.getBySalesRep.useQuery(queryInput);
  const { data: byCostCenter = [], isLoading: ccLoading } = trpc.profitability.getByCostCenter.useQuery(queryInput);
  const { data: byDepartment = [] } = trpc.profitability.getByDepartment.useQuery(queryInput);
  const { data: byPeriod = [], isLoading: periodLoading } = trpc.profitability.getByPeriod.useQuery({
    ...queryInput, groupBy: periodGroupBy as any,
  });
  const { data: topBottom, isLoading: topLoading } = trpc.profitability.getTopBottom.useQuery(queryInput);
  const { data: discountData, isLoading: discountLoading } = trpc.profitability.getDiscountImpact.useQuery(queryInput);

  const utils = trpc.useUtils();
  const rebuildMutation = trpc.profitability.rebuildAll.useMutation({
    onSuccess: (r) => {
      toast.success(`تم إعادة بناء ${r.processed} فاتورة`);
      utils.profitability.getSummaryKPIs.invalidate();
      utils.profitability.getByItem.invalidate();
      utils.profitability.getByCustomer.invalidate();
      utils.profitability.getBySalesRep.invalidate();
      utils.profitability.getTopBottom.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleApply = useCallback(() => setAppliedFilter(filter), [filter]);
  const handleCustomerDrilldown = useCallback((id: number, name: string) => setDrillCustomer({ id, name }), []);
  const handleItemDrilldown = useCallback((id: number, name: string) => setDrillItem({ id, name }), []);
  const handleInvoiceClick = useCallback((id: number) => setDrillInvoice(id), []);

  return (
    <div className="p-4 space-y-4" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-primary" />
            محرك الربحية المتقدم
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Enterprise Analytics Mode — جميع قيم COGS محسوبة من cost_snapshot المحفوظ عند الترحيل
          </p>
        </div>
        <Button variant="outline" size="sm"
          onClick={() => rebuildMutation.mutate()}
          disabled={rebuildMutation.isPending}
          className="gap-2">
          <RefreshCw className={`w-4 h-4 ${rebuildMutation.isPending ? "animate-spin" : ""}`} />
          إعادة بناء البيانات
        </Button>
      </div>

      <FilterPanel filter={filter} onChange={setFilter} onApply={handleApply} />

      {/* KPI Cards */}
      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          <KpiCard title="إجمالي الإيراد" value={fmt(kpis.totalRevenue)} icon={DollarSign} color="bg-blue-500" />
          <KpiCard title="إجمالي التكلفة" value={fmt(kpis.totalCogs)} icon={Package} color="bg-orange-500" />
          <KpiCard title="إجمالي الربح" value={fmt(kpis.grossProfit)} icon={TrendingUp} color="bg-green-500" />
          <KpiCard title="هامش الربح %" value={pct(kpis.marginPct)} icon={BarChart3} color="bg-purple-500" />
          <KpiCard title="عدد الفواتير" value={String(kpis.invoiceCount)} icon={Building2} color="bg-indigo-500"
            sub={`خصومات: ${fmt(kpis.totalDiscount)}`} />
          <KpiCard title="سطور خسارة" value={String(kpis.negativeProfitLines)}
            icon={AlertTriangle} color={kpis.negativeProfitLines > 0 ? "bg-red-500" : "bg-gray-400"}
            sub={`بيع بأقل من التكلفة: ${kpis.belowCostLines}`} />
        </div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="item">
        <TabsList className="flex flex-wrap gap-1 h-auto p-1">
          <TabsTrigger value="item" className="gap-1 text-xs"><Package className="w-3 h-3" />الأصناف</TabsTrigger>
          <TabsTrigger value="customer" className="gap-1 text-xs"><Users className="w-3 h-3" />العملاء</TabsTrigger>
          <TabsTrigger value="salesrep" className="gap-1 text-xs"><UserCheck className="w-3 h-3" />المندوبين</TabsTrigger>
          <TabsTrigger value="costcenter" className="gap-1 text-xs"><Building2 className="w-3 h-3" />مراكز التكلفة</TabsTrigger>
          <TabsTrigger value="department" className="gap-1 text-xs"><Building2 className="w-3 h-3" />الأقسام</TabsTrigger>
          <TabsTrigger value="period" className="gap-1 text-xs"><Calendar className="w-3 h-3" />الفترات</TabsTrigger>
          <TabsTrigger value="topbottom" className="gap-1 text-xs"><Trophy className="w-3 h-3" />Top/Bottom</TabsTrigger>
          <TabsTrigger value="discount" className="gap-1 text-xs"><Percent className="w-3 h-3" />الخصومات</TabsTrigger>
          <TabsTrigger value="proof" className="gap-1 text-xs"><ShieldCheck className="w-3 h-3" />تدقيق التكلفة</TabsTrigger>
          <TabsTrigger value="gl" className="gap-1 text-xs"><BarChart3 className="w-3 h-3" />مطابقة GL</TabsTrigger>
        </TabsList>

        <TabsContent value="item">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">ربحية الأصناف
                <span className="text-xs font-normal text-muted-foreground mr-2">COGS = costSnapshot × الكمية بالوحدة الأساسية</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {itemLoading ? <LoadingState /> : <ProfitByItemTable data={byItem} onDrilldown={handleItemDrilldown} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="customer">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">ربحية العملاء</CardTitle></CardHeader>
            <CardContent>
              {custLoading ? <LoadingState /> : <ProfitByCustomerTable data={byCustomer} onDrilldown={handleCustomerDrilldown} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="salesrep">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">ربحية المندوبين</CardTitle></CardHeader>
            <CardContent>
              {repLoading ? <LoadingState /> : <GenericProfitTable data={bySalesRep} nameKey="salesRepName" nameLabel="المندوب" />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="costcenter">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">ربحية مراكز التكلفة</CardTitle></CardHeader>
            <CardContent>
              {ccLoading ? <LoadingState /> : <GenericProfitTable data={byCostCenter} nameKey="costCenterName" nameLabel="مركز التكلفة" />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="department">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">ربحية الأقسام
                <span className="text-xs font-normal text-muted-foreground mr-2">الفواتير بدون قسم تظهر كـ "غير محدد"</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <GenericProfitTable data={byDepartment} nameKey="departmentTagName" nameLabel="القسم" />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="period">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">تحليل الفترات الزمنية</CardTitle></CardHeader>
            <CardContent>
              {periodLoading ? <LoadingState /> : (
                <ProfitByPeriodTable data={byPeriod} groupBy={periodGroupBy} onGroupByChange={setPeriodGroupBy} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="topbottom">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">تحليل Top / Bottom</CardTitle></CardHeader>
            <CardContent>
              {topLoading ? <LoadingState /> : <TopBottomPanel data={topBottom} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="discount">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">تحليل تأثير الخصومات على الهامش</CardTitle></CardHeader>
            <CardContent>
              {discountLoading ? <LoadingState /> : <DiscountImpactPanel data={discountData} />}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="proof">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                تدقيق cost_snapshot — إثبات سلامة التكلفة التاريخية
              </CardTitle>
            </CardHeader>
            <CardContent><ProofReportPanel filter={appliedFilter} /></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="gl">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2"><CardTitle className="text-sm">مطابقة مع دفتر الأستاذ (GL Reconciliation)</CardTitle></CardHeader>
            <CardContent><GLReconciliation filter={queryInput} /></CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Drill-down Modals */}
      {drillItem && (
        <ItemDrilldownModal
          productId={drillItem.id} productName={drillItem.name}
          fromDate={appliedFilter.fromDate || undefined} toDate={appliedFilter.toDate || undefined}
          onClose={() => setDrillItem(null)}
          onInvoiceClick={(id) => { setDrillItem(null); setDrillInvoice(id); }}
        />
      )}
      {drillCustomer && (
        <CustomerDrilldownModal
          customerId={drillCustomer.id} customerName={drillCustomer.name}
          fromDate={appliedFilter.fromDate || undefined} toDate={appliedFilter.toDate || undefined}
          onClose={() => setDrillCustomer(null)}
          onInvoiceClick={(id) => { setDrillCustomer(null); setDrillInvoice(id); }}
        />
      )}
      {drillInvoice !== null && (
        <InvoiceLinesDrilldownModal invoiceId={drillInvoice} onClose={() => setDrillInvoice(null)} />
      )}
    </div>
  );
}
