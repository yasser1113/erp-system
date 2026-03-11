import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";
import { TrendingUp, TrendingDown, DollarSign, ShoppingCart, Package, Users, BarChart3, FileText, ChevronRight } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { cn } from "@/lib/utils";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useLocation } from "wouter";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

export default function Reports() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [period, setPeriod] = useState("month");
  const [fromDate, setFromDate] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0]);
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);
  const [, navigate] = useLocation();

  useKeyboardShortcuts({ onEsc: () => navigate("/"), enabled: true });

  const { data: stats } = trpc.dashboard.getStats.useQuery();
  const { data: salesReportRaw } = trpc.reports.getSalesSummary.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    groupBy: period === "month" ? "day" : "month",
  });
  const salesReport = {
    data: (salesReportRaw as any[])?.map(r => ({ period: r.label, totalSales: Number(r.totalSales), totalProfit: Number(r.grossProfit) })) || [],
    totals: {
      totalSales: (salesReportRaw as any[])?.reduce((s, r) => s + Number(r.totalSales), 0) || 0,
      totalProfit: (salesReportRaw as any[])?.reduce((s, r) => s + Number(r.grossProfit), 0) || 0,
    }
  };
  const { data: topProductsRaw } = trpc.reports.getSalesSummary.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    groupBy: "product",
  });
  const topProducts = (topProductsRaw as any[])?.map(r => ({ productName: r.label, totalRevenue: Number(r.totalSales), totalProfit: Number(r.grossProfit), totalQty: Number(r.invoiceCount) }));
  const { data: inventoryReport } = trpc.reports.getInventoryReport.useQuery();
  const { data: customerReportRaw } = trpc.reports.getSalesSummary.useQuery({
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    groupBy: "customer",
  });
  const customerReport = (customerReportRaw as any[])?.map(r => ({ customerName: r.label, invoiceCount: r.invoiceCount, totalSales: Number(r.totalSales), totalPaid: Number(r.totalSales) - 0, totalRemaining: 0 }));

  const kpis = [
    {
      title: "مبيعات الشهر",
      value: formatCurrency(Number(stats?.salesMonth?.total || 0)),
      change: "+12%",
      positive: true,
      icon: ShoppingCart,
      color: "text-blue-600",
      bg: "bg-blue-50",
    },
    {
      title: "الربح الصافي",
      value: formatCurrency(Number(stats?.salesMonth?.profit || 0)),
      change: "+8%",
      positive: true,
      icon: TrendingUp,
      color: "text-green-600",
      bg: "bg-green-50",
    },
    {
      title: "المديونيات",
      value: formatCurrency(Number(stats?.unpaidInvoices?.total || 0)),
      change: "-3%",
      positive: false,
      icon: DollarSign,
      color: "text-orange-600",
      bg: "bg-orange-50",
    },
    {
      title: "قيمة المخزون",
      value: formatCurrency(0), // inventory value
      change: "+5%",
      positive: true,
      icon: Package,
      color: "text-purple-600",
      bg: "bg-purple-50",
    },
  ];

  return (
    <ERPLayout title="التقارير ولوحة BI">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="التقارير ولوحة المؤشرات"
          subtitle="تحليل شامل لأداء الأعمال"
          onPrint={() => window.print()}
        >
          <div className="flex items-center gap-2">
            <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36 text-sm h-8" />
            <span className="text-muted-foreground text-sm">إلى</span>
            <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36 text-sm h-8" />
          </div>
        </PageHeader>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi, i) => (
            <Card key={i} className="overflow-hidden">
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-muted-foreground text-xs mb-1">{kpi.title}</p>
                    <p className={cn("text-xl font-bold", kpi.color)}>{kpi.value}</p>
                    <div className={cn("flex items-center gap-1 mt-1 text-xs", kpi.positive ? "text-green-600" : "text-red-600")}>
                      {kpi.positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      <span>{kpi.change}</span>
                    </div>
                  </div>
                  <div className={cn("p-2 rounded-lg", kpi.bg)}>
                    <kpi.icon className={cn("w-5 h-5", kpi.color)} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="dashboard">لوحة التحكم</TabsTrigger>
            <TabsTrigger value="sales">تقرير المبيعات</TabsTrigger>
            <TabsTrigger value="products">الأصناف الأكثر مبيعاً</TabsTrigger>
            <TabsTrigger value="inventory">تقرير المخزون</TabsTrigger>
            <TabsTrigger value="customers">تقرير العملاء</TabsTrigger>
            <TabsTrigger value="bundle-breakdown">تفصيل الباقات</TabsTrigger>
          </TabsList>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Sales Chart */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">اتجاه المبيعات</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={salesReport?.data || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v: any) => formatCurrency(Number(v))} />
                      <Line type="monotone" dataKey="totalSales" stroke="#3b82f6" strokeWidth={2} dot={false} name="المبيعات" />
                      <Line type="monotone" dataKey="totalProfit" stroke="#10b981" strokeWidth={2} dot={false} name="الربح" />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Top Products Pie */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">توزيع المبيعات بالأصناف</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={topProducts?.slice(0, 6) || []}
                        cx="50%"
                        cy="50%"
                        outerRadius={90}
                        dataKey="totalRevenue"
                        nameKey="productName"
                        label={({ name, percent }) => `${name?.substring(0, 8)} ${(percent * 100).toFixed(0)}%`}
                        labelLine={false}
                      >
                        {topProducts?.slice(0, 6).map((_: any, index: number) => (
                          <Cell key={index} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatCurrency(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>

            {/* Additional Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card><CardContent className="p-4">
                <p className="text-xs text-muted-foreground">فواتير الشهر</p>
                <p className="text-2xl font-bold text-blue-600">{stats?.salesMonth?.count || 0}</p>
              </CardContent></Card>
              <Card><CardContent className="p-4">
                <p className="text-xs text-muted-foreground">تنبيهات المخزون</p>
                <p className="text-2xl font-bold text-red-600">{stats?.lowStockCount || 0}</p>
              </CardContent></Card>
              <Card><CardContent className="p-4">
                <p className="text-xs text-muted-foreground">إجمالي العملاء</p>
                <p className="text-2xl font-bold">{stats?.customersCount || 0}</p>
              </CardContent></Card>
              <Card><CardContent className="p-4">
                <p className="text-xs text-muted-foreground">إجمالي الموردين</p>
                <p className="text-2xl font-bold">{stats?.productsCount || 0}</p>
              </CardContent></Card>
            </div>
          </TabsContent>

          {/* Sales Report Tab */}
          <TabsContent value="sales">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">تقرير المبيعات التفصيلي</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={salesReport?.data || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: any) => formatCurrency(Number(v))} />
                    <Legend />
                    <Bar dataKey="totalSales" fill="#3b82f6" name="المبيعات" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="totalProfit" fill="#10b981" name="الربح" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="mt-4 grid grid-cols-3 gap-4">
                  <div className="text-center p-3 bg-blue-50 rounded-lg">
                    <p className="text-xs text-muted-foreground">إجمالي المبيعات</p>
                    <p className="text-lg font-bold text-blue-600">{formatCurrency(salesReport?.totals?.totalSales || 0)}</p>
                  </div>
                  <div className="text-center p-3 bg-green-50 rounded-lg">
                    <p className="text-xs text-muted-foreground">إجمالي الربح</p>
                    <p className="text-lg font-bold text-green-600">{formatCurrency(salesReport?.totals?.totalProfit || 0)}</p>
                  </div>
                  <div className="text-center p-3 bg-orange-50 rounded-lg">
                    <p className="text-xs text-muted-foreground">هامش الربح</p>
                    <p className="text-lg font-bold text-orange-600">
                      {salesReport?.totals?.totalSales ? `${((salesReport.totals.totalProfit / salesReport.totals.totalSales) * 100).toFixed(1)}%` : "0%"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Top Products Tab */}
          <TabsContent value="products">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">الأصناف الأكثر مبيعاً</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {topProducts?.map((p: any, i: number) => (
                    <div key={i} className="flex items-center gap-3 cursor-pointer hover:bg-muted/20 rounded-lg px-2 py-1 -mx-2 transition-colors" onClick={() => navigate(`/products`)} title="انقر لعرض بطاقة الصنف">
                      <div className={cn("w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold", i < 3 ? "bg-yellow-500" : "bg-muted-foreground")}>
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{p.productName}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <div className="flex-1 bg-muted rounded-full h-1.5">
                            <div
                              className="bg-blue-500 h-1.5 rounded-full"
                              style={{ width: `${topProducts[0] ? (p.totalRevenue / topProducts[0].totalRevenue) * 100 : 0}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground w-20 text-left">{p.totalQty} وحدة</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm text-blue-600">{formatCurrency(Number(p.totalRevenue))}</p>
                        <p className="text-xs text-green-600">ربح: {formatCurrency(Number(p.totalProfit))}</p>
                      </div>
                    </div>
                  ))}
                  {!topProducts?.length && (
                    <div className="text-center py-12 text-muted-foreground">
                      <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>لا توجد بيانات مبيعات</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Inventory Report Tab */}
          <TabsContent value="inventory">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">تقرير المخزون</CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50">
                      <th className="text-right p-3 font-medium">الصنف</th>
                      <th className="text-right p-3 font-medium">الكمية</th>
                      <th className="text-right p-3 font-medium">الحد الأدنى</th>
                      <th className="text-right p-3 font-medium">سعر التكلفة</th>
                      <th className="text-right p-3 font-medium">القيمة الإجمالية</th>
                      <th className="text-right p-3 font-medium">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventoryReport?.map((item: any, i: number) => {
                      const isLow = Number(item.totalQty) <= Number(item.minStock);
                      return (
                        <tr key={i} className={cn("border-b hover:bg-muted/30 cursor-pointer", isLow && "bg-red-50/30")} onClick={() => navigate(`/products`)}>
                          <td className="p-3 font-medium">
                            <span className="flex items-center gap-1">{item.nameAr}<ChevronRight className="w-3 h-3 text-muted-foreground" /></span>
                          </td>
                          <td className="p-3">{Number(item.totalQty).toFixed(2)}</td>
                          <td className="p-3 text-muted-foreground">{item.minStock || 0}</td>
                          <td className="p-3">{formatCurrency(Number(item.costPrice))}</td>
                          <td className="p-3 font-medium text-blue-600">{formatCurrency(Number(item.totalQty) * Number(item.costPrice))}</td>
                          <td className="p-3">
                            <Badge variant={isLow ? "destructive" : "default"} className="text-xs">
                              {isLow ? "مخزون منخفض" : "طبيعي"}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                    {!inventoryReport?.length && (
                      <tr>
                        <td colSpan={6} className="text-center py-12 text-muted-foreground">
                          <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>لا توجد بيانات مخزون</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* Customer Report Tab */}
          <TabsContent value="customers">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">تقرير العملاء</CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50">
                      <th className="text-right p-3 font-medium">العميل</th>
                      <th className="text-right p-3 font-medium">عدد الفواتير</th>
                      <th className="text-right p-3 font-medium">إجمالي المبيعات</th>
                      <th className="text-right p-3 font-medium">المدفوع</th>
                      <th className="text-right p-3 font-medium">المتبقي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerReport?.map((c: any, i: number) => (
                      <tr key={i} className="border-b hover:bg-muted/30 cursor-pointer" onClick={() => navigate(`/customers`)} title="انقر لعرض كشف حساب العميل">
                        <td className="p-3 font-medium">
                          <span className="flex items-center gap-1">{c.customerName}<ChevronRight className="w-3 h-3 text-muted-foreground" /></span>
                        </td>
                        <td className="p-3">{c.invoiceCount}</td>
                        <td className="p-3 font-medium text-blue-600">{formatCurrency(Number(c.totalSales))}</td>
                        <td className="p-3 text-green-600">{formatCurrency(Number(c.totalPaid))}</td>
                        <td className="p-3 text-orange-600 font-medium">{formatCurrency(Number(c.totalRemaining))}</td>
                      </tr>
                    ))}
                    {!customerReport?.length && (
                      <tr>
                        <td colSpan={5} className="text-center py-12 text-muted-foreground">
                          <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>لا توجد بيانات عملاء</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>
          {/* Bundle Breakdown Tab */}
          <TabsContent value="bundle-breakdown">
            <BundleBreakdownTab />
          </TabsContent>
        </Tabs>
      </div>
    </ERPLayout>
  );
}

function BundleBreakdownTab() {
  const [expanded, setExpanded] = useState<number | null>(null);
  const { data, isLoading } = trpc.reports.getBundleBreakdown.useQuery({ limit: 50 });

  if (isLoading) return <div className="py-12 text-center text-muted-foreground">جاري التحميل...</div>;
  if (!data?.length) return (
    <div className="py-16 text-center text-muted-foreground">
      <p className="text-lg font-medium">لا توجد باقات مباعة بعد</p>
      <p className="text-sm mt-1">سيظهر هنا تفصيل كل باقة مباعة مع مكوناتها وتكاليفها</p>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-lg">تقرير تفصيل الباقات المباعة</h3>
        <p className="text-sm text-muted-foreground">للمراجعين الداخليين — لا يظهر في فاتورة العميل</p>
      </div>
      {data.map((row: any, idx: number) => (
        <div key={idx} className="border rounded-lg overflow-hidden">
          <button
            className="w-full text-right p-4 hover:bg-muted/30 transition-colors"
            onClick={() => setExpanded(expanded === idx ? null : idx)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-medium">{row.bundleName}</span>
                <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded">باقة</span>
                <span className="text-sm text-muted-foreground">{row.invoiceNumber}</span>
              </div>
              <div className="flex items-center gap-6 text-sm">
                <span>كمية: <strong>{row.bundleQtySold}</strong></span>
                <span>إيراد: <strong className="text-blue-600">{Number(row.bundleRevenue).toFixed(2)}</strong></span>
                <span>تكلفة: <strong className="text-orange-600">{Number(row.totalComponentCost).toFixed(2)}</strong></span>
                <span>ربح: <strong className={Number(row.bundleProfit) >= 0 ? 'text-green-600' : 'text-red-600'}>{Number(row.bundleProfit).toFixed(2)}</strong></span>
                <span className="text-muted-foreground">{row.profitMargin}%</span>
              </div>
            </div>
          </button>
          {expanded === idx && (
            <div className="border-t bg-muted/10 p-4">
              <p className="text-sm font-medium mb-2 text-muted-foreground">المكونات المخصومة من المخزون:</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="text-right p-2">الصنف</th>
                    <th className="text-right p-2">الكود</th>
                    <th className="text-center p-2">الكمية المخصومة</th>
                    <th className="text-left p-2">تكلفة الوحدة</th>
                    <th className="text-left p-2">إجمالي التكلفة</th>
                  </tr>
                </thead>
                <tbody>
                  {row.components.length === 0 ? (
                    <tr><td colSpan={5} className="text-center py-4 text-muted-foreground text-xs">لا توجد حركات مخزون مسجلة</td></tr>
                  ) : row.components.map((c: any, i: number) => (
                    <tr key={i} className="border-b">
                      <td className="p-2">{c.componentName}</td>
                      <td className="p-2 text-muted-foreground">{c.componentCode}</td>
                      <td className="p-2 text-center">{c.qtyDeducted}</td>
                      <td className="p-2 text-left">{c.unitCost.toFixed(2)}</td>
                      <td className="p-2 text-left font-medium">{c.totalCost.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
