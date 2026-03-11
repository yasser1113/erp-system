import { useMemo } from "react";
import { Link } from "wouter";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from "recharts";
import {
  TrendingUp, TrendingDown, ShoppingCart, Package, Users, AlertTriangle,
  Clock, DollarSign, ArrowLeft, CheckCircle2, BarChart3, Warehouse
} from "lucide-react";
import { cn } from "@/lib/utils";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("ar-SA", { style: "currency", currency: "SAR", minimumFractionDigits: 0 }).format(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("ar-SA").format(value);
}

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  color?: string;
  href?: string;
  alert?: boolean;
}

function StatCard({ title, value, subtitle, icon: Icon, trend, trendValue, color = "blue", href, alert }: StatCardProps) {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    orange: "bg-orange-50 text-orange-600",
    red: "bg-red-50 text-red-600",
    purple: "bg-purple-50 text-purple-600",
  };

  const content = (
    <Card className={cn("hover:shadow-md transition-all duration-200", alert && "border-orange-300 bg-orange-50/30")}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-muted-foreground text-sm font-medium mb-1">{title}</p>
            <p className="text-2xl font-bold text-foreground mb-1">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
            {trendValue && (
              <div className={cn("flex items-center gap-1 mt-2 text-xs font-medium",
                trend === "up" ? "text-green-600" : trend === "down" ? "text-red-600" : "text-muted-foreground"
              )}>
                {trend === "up" ? <TrendingUp className="w-3 h-3" /> : trend === "down" ? <TrendingDown className="w-3 h-3" /> : null}
                {trendValue}
              </div>
            )}
          </div>
          <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center shrink-0", colorMap[color])}>
            <Icon className="w-6 h-6" />
          </div>
        </div>
      </CardContent>
    </Card>
  );

  if (href) return <Link href={href}>{content}</Link>;
  return content;
}

export default function Dashboard() {
  const { data: stats, isLoading } = trpc.dashboard.getStats.useQuery();

  const monthlyChartData = useMemo(() => {
    if (!stats?.monthlySales) return [];
    return stats.monthlySales.map(m => ({
      name: m.month,
      المبيعات: m.total,
      عدد_الفواتير: m.count,
    }));
  }, [stats?.monthlySales]);

  const topProductsData = useMemo(() => {
    if (!stats?.topProducts) return [];
    return stats.topProducts.map(p => ({
      name: p.nameAr,
      value: p.totalAmount,
    }));
  }, [stats?.topProducts]);

  if (isLoading) {
    return (
      <ERPLayout title="لوحة التحكم">
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-28 bg-muted rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
      </ERPLayout>
    );
  }

  const profitMargin = stats?.salesMonth.total
    ? ((stats.salesMonth.profit / stats.salesMonth.total) * 100).toFixed(1)
    : "0";

  return (
    <ERPLayout title="لوحة التحكم">
      <div className="p-4 lg:p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">لوحة التحكم</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {new Date().toLocaleDateString("ar-SA", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/reports"><BarChart3 className="w-4 h-4 ml-1" />التقارير</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/pos"><ShoppingCart className="w-4 h-4 ml-1" />نقطة البيع</Link>
            </Button>
          </div>
        </div>

        {/* Alerts */}
        {(stats?.lowStockCount || 0) > 0 && (
          <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
            <div className="flex-1">
              <p className="text-orange-800 font-medium text-sm">
                تنبيه: {stats?.lowStockCount} صنف وصل للحد الأدنى من المخزون
              </p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 border-orange-300 text-orange-700" asChild>
              <Link href="/inventory">عرض</Link>
            </Button>
          </div>
        )}

        {(stats?.pendingApprovalsCount || 0) > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-blue-500 shrink-0" />
            <div className="flex-1">
              <p className="text-blue-800 font-medium text-sm">
                {stats?.pendingApprovalsCount} طلب موافقة معلق يحتاج مراجعتك
              </p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 border-blue-300 text-blue-700" asChild>
              <Link href="/approvals">مراجعة</Link>
            </Button>
          </div>
        )}

        {/* KPI Cards - Row 1 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="مبيعات اليوم"
            value={formatCurrency(stats?.salesToday.total || 0)}
            subtitle={`${formatNumber(stats?.salesToday.count || 0)} فاتورة`}
            icon={ShoppingCart}
            color="blue"
            href="/sales"
          />
          <StatCard
            title="مبيعات الشهر"
            value={formatCurrency(stats?.salesMonth.total || 0)}
            subtitle={`${formatNumber(stats?.salesMonth.count || 0)} فاتورة`}
            icon={TrendingUp}
            color="green"
            href="/sales"
          />
          <StatCard
            title="صافي الربح (الشهر)"
            value={formatCurrency(stats?.salesMonth.profit || 0)}
            subtitle={`هامش الربح: ${profitMargin}%`}
            icon={DollarSign}
            color="purple"
            trend={Number(profitMargin) > 20 ? "up" : "down"}
            trendValue={`${profitMargin}% هامش`}
          />
          <StatCard
            title="مستحقات العملاء"
            value={formatCurrency(stats?.unpaidInvoices.total || 0)}
            subtitle={`${formatNumber(stats?.unpaidInvoices.count || 0)} فاتورة غير مسددة`}
            icon={Clock}
            color="orange"
            alert={(stats?.unpaidInvoices.total || 0) > 10000}
            href="/customers"
          />
        </div>

        {/* KPI Cards - Row 2 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="إجمالي العملاء"
            value={formatNumber(stats?.customersCount || 0)}
            icon={Users}
            color="blue"
            href="/customers"
          />
          <StatCard
            title="إجمالي الأصناف"
            value={formatNumber(stats?.productsCount || 0)}
            icon={Package}
            color="green"
            href="/products"
          />
          <StatCard
            title="أصناف منخفضة المخزون"
            value={formatNumber(stats?.lowStockCount || 0)}
            icon={AlertTriangle}
            color={stats?.lowStockCount ? "orange" : "green"}
            alert={!!stats?.lowStockCount}
            href="/inventory"
          />
          <StatCard
            title="موافقات معلقة"
            value={formatNumber(stats?.pendingApprovalsCount || 0)}
            icon={CheckCircle2}
            color={stats?.pendingApprovalsCount ? "red" : "green"}
            alert={!!stats?.pendingApprovalsCount}
            href="/approvals"
          />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Monthly Sales Chart */}
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold flex items-center justify-between">
                <span>المبيعات الشهرية (آخر 6 أشهر)</span>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/reports">
                    <ArrowLeft className="w-4 h-4" />
                  </Link>
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {monthlyChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={monthlyChartData} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                    <defs>
                      <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fontFamily: "Cairo" }} />
                    <YAxis tick={{ fontSize: 11, fontFamily: "Cairo" }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip
                      formatter={(value: number) => [formatCurrency(value), "المبيعات"]}
                      contentStyle={{ fontFamily: "Cairo", direction: "rtl", fontSize: 12 }}
                    />
                    <Area type="monotone" dataKey="المبيعات" stroke="#3b82f6" strokeWidth={2} fill="url(#salesGradient)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[220px] flex items-center justify-center text-muted-foreground">
                  <div className="text-center">
                    <BarChart3 className="w-12 h-12 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">لا توجد بيانات مبيعات بعد</p>
                    <Button size="sm" className="mt-3" asChild>
                      <Link href="/pos">ابدأ البيع</Link>
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Top Products */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">أكثر الأصناف مبيعاً</CardTitle>
            </CardHeader>
            <CardContent>
              {topProductsData.length > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={160}>
                    <PieChart>
                      <Pie data={topProductsData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                        {topProductsData.map((_, index) => (
                          <Cell key={index} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => [formatCurrency(value), ""]}
                        contentStyle={{ fontFamily: "Cairo", direction: "rtl", fontSize: 11 }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-1.5 mt-2">
                    {topProductsData.slice(0, 4).map((item, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                          <span className="text-foreground truncate max-w-[120px]">{item.name}</span>
                        </div>
                        <span className="text-muted-foreground font-medium">{formatCurrency(item.value)}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="h-[220px] flex items-center justify-center text-muted-foreground">
                  <div className="text-center">
                    <Package className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">لا توجد مبيعات بعد</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Quick Actions */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">الإجراءات السريعة</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: "فاتورة مبيعات", href: "/sales/new", icon: ShoppingCart, color: "bg-blue-50 text-blue-600 hover:bg-blue-100" },
                { label: "نقطة البيع", href: "/pos", icon: ShoppingCart, color: "bg-green-50 text-green-600 hover:bg-green-100" },
                { label: "فاتورة مشتريات", href: "/purchases/new", icon: Package, color: "bg-purple-50 text-purple-600 hover:bg-purple-100" },
                { label: "سند قبض", href: "/payments/new?type=receipt", icon: DollarSign, color: "bg-orange-50 text-orange-600 hover:bg-orange-100" },
                { label: "قيد محاسبي", href: "/accounting/journal/new", icon: BarChart3, color: "bg-pink-50 text-pink-600 hover:bg-pink-100" },
                { label: "صنف جديد", href: "/products/new", icon: Package, color: "bg-teal-50 text-teal-600 hover:bg-teal-100" },
              ].map((action) => (
                <Link key={action.href} href={action.href}>
                  <div className={cn("flex flex-col items-center gap-2 p-4 rounded-xl cursor-pointer transition-colors", action.color)}>
                    <action.icon className="w-6 h-6" />
                    <span className="text-xs font-medium text-center leading-tight">{action.label}</span>
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </ERPLayout>
  );
}
