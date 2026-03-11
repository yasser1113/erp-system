import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { QrCode, RefreshCw, CheckCircle, XCircle, Clock, AlertCircle } from "lucide-react";

export default function ZATCA() {
  const [statusFilter, setStatusFilter] = useState("");

  const { data: queueData, refetch } = trpc.zatca.getQueue.useQuery({ status: statusFilter || undefined });
  const { data: stats } = trpc.zatca.getStats.useQuery();

  const retryMutation = trpc.zatca.retry.useMutation({
    onSuccess: () => { toast.success("تم إعادة الإرسال للطابور"); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; icon: any; color: string }> = {
      pending: { label: "معلق", icon: Clock, color: "text-amber-500" },
      processing: { label: "جاري الإرسال", icon: RefreshCw, color: "text-blue-500" },
      success: { label: "تم الإرسال", icon: CheckCircle, color: "text-green-500" },
      failed: { label: "فشل", icon: XCircle, color: "text-red-500" },
      retry: { label: "إعادة محاولة", icon: RefreshCw, color: "text-orange-500" },
    };
    const s = map[status] ?? { label: status, icon: AlertCircle, color: "text-gray-500" };
    const Icon = s.icon;
    return (
      <span className={`flex items-center gap-1 text-sm ${s.color}`}>
        <Icon className="h-4 w-4" />
        {s.label}
      </span>
    );
  };

  const queue = queueData?.data ?? [];

  return (
    <ERPLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">الفوترة الإلكترونية ZATCA</h1>
            <p className="text-muted-foreground text-sm mt-1">
              إدارة إرسال الفواتير لهيئة الزكاة والضريبة والجمارك
            </p>
          </div>
          <Button variant="outline" className="gap-2" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" /> تحديث
          </Button>
        </div>

        {/* إحصائيات */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4 text-center">
              <Clock className="h-6 w-6 text-amber-500 mx-auto mb-1" />
              <p className="text-2xl font-bold">{(stats as any)?.pending ?? 0}</p>
              <p className="text-xs text-muted-foreground">معلقة</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <CheckCircle className="h-6 w-6 text-green-500 mx-auto mb-1" />
              <p className="text-2xl font-bold">{(stats as any)?.success ?? 0}</p>
              <p className="text-xs text-muted-foreground">تم الإرسال</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <XCircle className="h-6 w-6 text-red-500 mx-auto mb-1" />
              <p className="text-2xl font-bold">{(stats as any)?.failed ?? 0}</p>
              <p className="text-xs text-muted-foreground">فشل</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <QrCode className="h-6 w-6 text-blue-500 mx-auto mb-1" />
              <p className="text-2xl font-bold">{(stats as any)?.total ?? 0}</p>
              <p className="text-xs text-muted-foreground">إجمالي</p>
            </CardContent>
          </Card>
        </div>

        {/* معلومات ZATCA */}
        <Card className="border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <QrCode className="h-5 w-5 text-blue-600 mt-0.5 shrink-0" />
              <div className="text-sm text-blue-800 dark:text-blue-200 space-y-1">
                <p className="font-semibold">حول تكامل ZATCA</p>
                <p>يدعم النظام توليد QR Code وفق معيار TLV لهيئة الزكاة والضريبة والجمارك.</p>
                <p>يمكن إضافة الفواتير للطابور من صفحة تفاصيل الفاتورة. الإرسال الفعلي يتطلب شهادة ZATCA الرسمية.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* فلتر الحالة */}
        <div className="flex gap-2 flex-wrap">
          {["", "pending", "success", "failed", "retry"].map(s => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
            >
              {s === "" ? "الكل" : s === "pending" ? "معلقة" : s === "success" ? "تم الإرسال" : s === "failed" ? "فشل" : "إعادة محاولة"}
            </Button>
          ))}
        </div>

        {/* جدول الطابور */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">طابور الإرسال</CardTitle>
          </CardHeader>
          <CardContent>
            {queue.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <QrCode className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>لا توجد فواتير في الطابور</p>
                <p className="text-xs mt-1">أضف الفواتير للطابور من صفحة المبيعات</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="text-right py-2 px-3">رقم الفاتورة</th>
                      <th className="text-right py-2 px-3">النوع</th>
                      <th className="text-right py-2 px-3">المبلغ</th>
                      <th className="text-right py-2 px-3">الضريبة</th>
                      <th className="text-right py-2 px-3">الحالة</th>
                      <th className="text-right py-2 px-3">المحاولات</th>
                      <th className="text-right py-2 px-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.map((item: any) => (
                      <tr key={item.id} className="border-b hover:bg-muted/50">
                        <td className="py-2 px-3 font-mono">{item.invoiceNumber}</td>
                        <td className="py-2 px-3">
                          <Badge variant="outline">{item.invoiceType}</Badge>
                        </td>
                        <td className="py-2 px-3">{Number(item.totalAmount).toLocaleString("ar-SA")} ر.س</td>
                        <td className="py-2 px-3">{Number(item.vatTotal ?? 0).toLocaleString("ar-SA")} ر.س</td>
                        <td className="py-2 px-3">{statusBadge(item.status)}</td>
                        <td className="py-2 px-3 text-center">{item.retryCount}</td>
                        <td className="py-2 px-3">
                          {item.status === "failed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1 h-7"
                              onClick={() => retryMutation.mutate({ id: item.id })}
                            >
                              <RefreshCw className="h-3 w-3" /> إعادة
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </ERPLayout>
  );
}
