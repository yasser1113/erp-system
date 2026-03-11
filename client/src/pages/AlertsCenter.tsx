import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Bell, CheckCheck, AlertTriangle, XCircle, Info, Shield } from "lucide-react";
import { toast } from "sonner";

function SeverityIcon({ severity }: { severity: string }) {
  if (severity === "critical") return <XCircle className="w-4 h-4 text-red-500" />;
  if (severity === "warning") return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
  return <Info className="w-4 h-4 text-blue-500" />;
}

function SeverityBadge({ severity }: { severity: string }) {
  if (severity === "critical") return <Badge className="bg-red-100 text-red-800">حرج</Badge>;
  if (severity === "warning") return <Badge className="bg-yellow-100 text-yellow-800">تحذير</Badge>;
  return <Badge className="bg-blue-100 text-blue-800">معلومة</Badge>;
}

export default function AlertsCenter() {
  const utils = trpc.useUtils();

  const { data: summary } = trpc.alerts.summary.useQuery();
  const { data: criticalAlerts } = trpc.alerts.list.useQuery({ severity: "critical", isResolved: false, pageSize: 50 });
  const { data: warningAlerts } = trpc.alerts.list.useQuery({ severity: "warning", isResolved: false, pageSize: 50 });
  const { data: allAlerts } = trpc.alerts.list.useQuery({ pageSize: 50 });

  const markAllReadMut = trpc.alerts.markAllRead.useMutation({
    onSuccess: () => { toast.success("تم تعليم الكل كمقروء"); utils.alerts.list.invalidate(); utils.alerts.summary.invalidate(); },
  });

  const resolveMut = trpc.alerts.resolve.useMutation({
    onSuccess: () => { toast.success("تم حل التنبيه"); utils.alerts.list.invalidate(); utils.alerts.summary.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const { data: matrix } = trpc.rbac.getMatrix.useQuery();

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">مركز التنبيهات والصلاحيات</h1>
          <p className="text-muted-foreground text-sm">إدارة التنبيهات النظامية ومصفوفة الصلاحيات</p>
        </div>
        <Bell className="w-8 h-8 text-primary" />
      </div>

      {/* Summary */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold text-red-600">
                {summary.bySeverity?.find((s: any) => s.severity === "critical")?.unread ?? 0}
              </div>
              <div className="text-sm text-muted-foreground">تنبيهات حرجة غير مقروءة</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold text-yellow-600">
                {summary.bySeverity?.find((s: any) => s.severity === "warning")?.unread ?? 0}
              </div>
              <div className="text-sm text-muted-foreground">تحذيرات غير مقروءة</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold">{summary.unreadLast24h}</div>
              <div className="text-sm text-muted-foreground">تنبيهات آخر 24 ساعة</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <Button className="w-full" variant="outline" onClick={() => markAllReadMut.mutate()}>
                <CheckCheck className="w-4 h-4 mr-2" />تعليم الكل كمقروء
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs defaultValue="critical">
        <TabsList>
          <TabsTrigger value="critical">حرجة</TabsTrigger>
          <TabsTrigger value="warnings">تحذيرات</TabsTrigger>
          <TabsTrigger value="all">الكل</TabsTrigger>
          <TabsTrigger value="rbac">مصفوفة الصلاحيات</TabsTrigger>
        </TabsList>

        {/* Critical Alerts */}
        <TabsContent value="critical">
          <Card>
            <CardHeader><CardTitle className="text-red-600 flex items-center gap-2"><XCircle className="w-4 h-4" />التنبيهات الحرجة</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-3">
                {criticalAlerts?.alerts?.map((alert: any) => (
                  <div key={alert.id} className={`p-3 border rounded-lg ${!alert.isRead ? "border-red-200 bg-red-50" : ""}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-2">
                        <SeverityIcon severity={alert.severity} />
                        <div>
                          <div className="font-medium">{alert.message}</div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {new Date(alert.createdAt).toLocaleString("ar-SA")}
                            {alert.entityType && ` • ${alert.entityType} #${alert.entityId}`}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {!alert.isResolved && (
                          <Button size="sm" variant="outline" onClick={() => resolveMut.mutate({ id: alert.id })}>
                            حل
                          </Button>
                        )}
                        {alert.isResolved && <Badge variant="outline">محلول</Badge>}
                      </div>
                    </div>
                  </div>
                ))}
                {!criticalAlerts?.alerts?.length && (
                  <div className="text-center py-8 text-muted-foreground">لا توجد تنبيهات حرجة</div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Warnings */}
        <TabsContent value="warnings">
          <Card>
            <CardHeader><CardTitle className="text-yellow-600 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />التحذيرات</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-3">
                {warningAlerts?.alerts?.map((alert: any) => (
                  <div key={alert.id} className={`p-3 border rounded-lg ${!alert.isRead ? "border-yellow-200 bg-yellow-50" : ""}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-2">
                        <SeverityIcon severity={alert.severity} />
                        <div>
                          <div className="font-medium">{alert.message}</div>
                          <div className="text-xs text-muted-foreground mt-1">{new Date(alert.createdAt).toLocaleString("ar-SA")}</div>
                        </div>
                      </div>
                      {!alert.isResolved && (
                        <Button size="sm" variant="outline" onClick={() => resolveMut.mutate({ id: alert.id })}>حل</Button>
                      )}
                    </div>
                  </div>
                ))}
                {!warningAlerts?.alerts?.length && (
                  <div className="text-center py-8 text-muted-foreground">لا توجد تحذيرات</div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* All Alerts */}
        <TabsContent value="all">
          <Card>
            <CardHeader><CardTitle>جميع التنبيهات</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {allAlerts?.alerts?.map((alert: any) => (
                  <div key={alert.id} className={`p-3 border rounded flex items-center justify-between ${!alert.isRead ? "font-medium" : "opacity-70"}`}>
                    <div className="flex items-center gap-3">
                      <SeverityIcon severity={alert.severity} />
                      <div>
                        <div>{alert.message}</div>
                        <div className="text-xs text-muted-foreground">{new Date(alert.createdAt).toLocaleString("ar-SA")}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={alert.severity} />
                      {alert.isResolved && <Badge variant="outline">محلول</Badge>}
                    </div>
                  </div>
                ))}
                {!allAlerts?.alerts?.length && (
                  <div className="text-center py-8 text-muted-foreground">لا توجد تنبيهات</div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* RBAC Matrix */}
        <TabsContent value="rbac">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Shield className="w-4 h-4" />مصفوفة الصلاحيات</CardTitle>
            </CardHeader>
            <CardContent>
              {matrix && matrix.length > 0 ? (
                <div className="overflow-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-muted">
                        <th className="p-2 text-right border">الدور</th>
                        <th className="p-2 text-right border">الوحدة</th>
                        <th className="p-2 border">عرض</th>
                        <th className="p-2 border">إنشاء</th>
                        <th className="p-2 border">تعديل</th>
                        <th className="p-2 border">ترحيل</th>
                        <th className="p-2 border">عكس</th>
                        <th className="p-2 border">تجاوز</th>
                        <th className="p-2 border">التكلفة</th>
                        <th className="p-2 border">حذف</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(matrix as any[]).map((row: any, i: number) => (
                        <tr key={i} className="border-b hover:bg-muted/50">
                          <td className="p-2 border font-medium">{row.roleName}</td>
                          <td className="p-2 border">{row.module}</td>
                          {["canView","canCreate","canEdit","canPost","canReverse","canOverridePin","canViewCost","canDelete"].map(field => (
                            <td key={field} className="p-2 border text-center">
                              {row[field] ? "✅" : "❌"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  لا توجد بيانات صلاحيات. يتطلب دور المدير أو المسؤول.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
