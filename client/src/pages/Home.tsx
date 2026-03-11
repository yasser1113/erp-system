import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { Button } from "@/components/ui/button";
import { Loader2, BarChart3, Package, ShoppingCart, Users, BookOpen, TrendingUp } from "lucide-react";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && isAuthenticated) {
      navigate("/dashboard");
    }
  }, [loading, isAuthenticated, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <Loader2 className="w-10 h-10 animate-spin text-blue-400 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
        <div className="text-center">
          <Loader2 className="w-10 h-10 animate-spin text-blue-400 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">جاري التوجيه...</p>
        </div>
      </div>
    );
  }

  const features = [
    { icon: ShoppingCart, title: "المبيعات ونقطة البيع", desc: "فواتير، POS، مرتجعات، خصومات" },
    { icon: Package, title: "إدارة المخزون", desc: "مستودعات متعددة، تتبع الحركات، تنبيهات" },
    { icon: BookOpen, title: "المحاسبة الشاملة", desc: "شجرة الحسابات، قيود، ميزانية، قوائم مالية" },
    { icon: Users, title: "العملاء والموردين", desc: "إدارة الائتمان، المدفوعات، السجل الكامل" },
    { icon: BarChart3, title: "التقارير ولوحة BI", desc: "KPIs، رسوم بيانية، تحليلات الأداء" },
    { icon: TrendingUp, title: "سير العمل والموافقات", desc: "RBAC، موافقات، سجل تدقيق كامل" },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 text-white" dir="rtl">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-500 rounded-xl flex items-center justify-center">
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-lg leading-none">نظام ERP</h1>
              <p className="text-xs text-slate-400">المحاسبي المتكامل</p>
            </div>
          </div>
          <Button
            onClick={() => window.location.href = getLoginUrl()}
            className="bg-blue-500 hover:bg-blue-600 text-white gap-2"
          >
            تسجيل الدخول
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 py-20 text-center">
        <div className="inline-flex items-center gap-2 bg-blue-500/20 border border-blue-500/30 rounded-full px-4 py-1.5 text-sm text-blue-300 mb-6">
          <span className="w-2 h-2 bg-blue-400 rounded-full animate-pulse" />
          نظام ERP متكامل للمنشآت التجارية
        </div>
        <h2 className="text-4xl lg:text-5xl font-bold mb-6 leading-tight">
          إدارة أعمالك بكفاءة
          <br />
          <span className="text-blue-400">من مكان واحد</span>
        </h2>
        <p className="text-slate-400 text-lg mb-8 max-w-2xl mx-auto">
          نظام ERP محاسبي متكامل يغطي المبيعات، المخزون، المحاسبة، العملاء والموردين
          مع تقارير BI ديناميكية وواجهة عربية كاملة
        </p>
        <Button
          size="lg"
          onClick={() => window.location.href = getLoginUrl()}
          className="bg-blue-500 hover:bg-blue-600 text-white text-base px-8 py-3 h-auto"
        >
          ابدأ الآن مجاناً
        </Button>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f, i) => (
            <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-6 hover:bg-white/10 transition-colors">
              <div className="w-12 h-12 bg-blue-500/20 rounded-xl flex items-center justify-center mb-4">
                <f.icon className="w-6 h-6 text-blue-400" />
              </div>
              <h3 className="font-bold text-lg mb-2">{f.title}</h3>
              <p className="text-slate-400 text-sm">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-6 text-center text-slate-500 text-sm">
        <p>نظام ERP المحاسبي المتكامل &copy; {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}
