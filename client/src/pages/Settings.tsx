import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Settings as SettingsIcon, Users, Shield, Bell, Building, Save, Plus, Edit, Warehouse } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useForm } from "react-hook-form";
import { useAuth } from "@/_core/hooks/useAuth";

export default function Settings() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("company");
  const [showUserForm, setShowUserForm] = useState(false);
  const [showWarehouseForm, setShowWarehouseForm] = useState(false);

  const { data: settingsList } = trpc.settings.getAll.useQuery();
  const { data: warehouses, refetch: refetchWarehouses } = trpc.settings.getWarehouses.useQuery();
  const { data: auditLogs } = trpc.audit.list.useQuery({ limit: 50 });

  const updateSettingMutation = trpc.settings.update.useMutation({
    onSuccess: () => toast.success("تم حفظ الإعداد"),
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const createWarehouseMutation = trpc.settings.createWarehouse.useMutation({
    onSuccess: () => { toast.success("تم إضافة المستودع"); setShowWarehouseForm(false); refetchWarehouses(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const { register: registerWarehouse, handleSubmit: handleWarehouseSubmit, reset: resetWarehouse } = useForm({
    defaultValues: { code: "", nameAr: "", nameEn: "", address: "", isDefault: false }
  });

  const onSubmitWarehouse = (data: any) => createWarehouseMutation.mutate(data);

  const settingsMap = settingsList?.reduce((acc: any, s: any) => {
    acc[s.key] = s.value;
    return acc;
  }, {}) || {};

  const actionLabels: Record<string, string> = {
    create: "إنشاء", update: "تعديل", delete: "حذف", login: "تسجيل دخول", logout: "تسجيل خروج",
    post: "ترحيل", cancel: "إلغاء", approve: "موافقة", reject: "رفض",
  };

  return (
    <ERPLayout title="الإعدادات">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="إعدادات النظام"
          subtitle="إدارة إعدادات الشركة والمستخدمين والصلاحيات"
          onPrint={() => window.print()}
        />

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="company"><Building className="w-4 h-4 ml-1" />الشركة</TabsTrigger>
            <TabsTrigger value="warehouses"><Warehouse className="w-4 h-4 ml-1" />المستودعات</TabsTrigger>
            <TabsTrigger value="audit"><Shield className="w-4 h-4 ml-1" />سجل التدقيق</TabsTrigger>
          </TabsList>

          {/* Company Settings */}
          <TabsContent value="company">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Building className="w-4 h-4" />
                    بيانات الشركة
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {[
                    { key: "company_name", label: "اسم الشركة" },
                    { key: "company_name_en", label: "اسم الشركة (إنجليزي)" },
                    { key: "tax_number", label: "الرقم الضريبي" },
                    { key: "cr_number", label: "السجل التجاري" },
                    { key: "phone", label: "الهاتف" },
                    { key: "email", label: "البريد الإلكتروني" },
                    { key: "address", label: "العنوان" },
                    { key: "city", label: "المدينة" },
                  ].map(s => (
                    <div key={s.key} className="space-y-1.5">
                      <Label className="text-sm">{s.label}</Label>
                      <div className="flex gap-2">
                        <Input
                          defaultValue={settingsMap[s.key] || ""}
                          onBlur={e => {
                            if (e.target.value !== settingsMap[s.key]) {
                              updateSettingMutation.mutate({ key: s.key, value: e.target.value });
                            }
                          }}
                          className="flex-1"
                        />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <SettingsIcon className="w-4 h-4" />
                    إعدادات النظام
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {[
                    { key: "default_tax_rate", label: "نسبة الضريبة الافتراضية (%)" },
                    { key: "invoice_prefix", label: "بادئة رقم الفاتورة" },
                    { key: "currency", label: "العملة" },
                    { key: "fiscal_year_start", label: "بداية السنة المالية" },
                  ].map(s => (
                    <div key={s.key} className="space-y-1.5">
                      <Label className="text-sm">{s.label}</Label>
                      <Input
                        defaultValue={settingsMap[s.key] || ""}
                        onBlur={e => {
                          if (e.target.value !== settingsMap[s.key]) {
                            updateSettingMutation.mutate({ key: s.key, value: e.target.value });
                          }
                        }}
                      />
                    </div>
                  ))}

                  <div className="space-y-3 pt-2">
                    {[
                      { key: "enable_tax", label: "تفعيل الضريبة" },
                      { key: "require_approval_for_sales", label: "طلب موافقة للمبيعات" },
                      { key: "allow_negative_stock", label: "السماح بالمخزون السالب" },
                      { key: "auto_post_invoices", label: "ترحيل الفواتير تلقائياً" },
                    ].map(s => (
                      <div key={s.key} className="flex items-center justify-between">
                        <Label className="text-sm">{s.label}</Label>
                        <Switch
                          defaultChecked={settingsMap[s.key] === "true"}
                          onCheckedChange={v => updateSettingMutation.mutate({ key: s.key, value: String(v) })}
                        />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Warehouses */}
          <TabsContent value="warehouses">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base">المستودعات</CardTitle>
                <Button size="sm" onClick={() => { resetWarehouse(); setShowWarehouseForm(true); }} className="gap-1">
                  <Plus className="w-3.5 h-3.5" />
                  مستودع جديد
                </Button>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">الكود</TableHead>
                      <TableHead className="text-right">الاسم</TableHead>
                      <TableHead className="text-right">العنوان</TableHead>
                      <TableHead className="text-right">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {warehouses?.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          لا توجد مستودعات
                        </TableCell>
                      </TableRow>
                    ) : (
                      warehouses?.map((w: any) => (
                        <TableRow key={w.id} className="hover:bg-muted/30">
                          <TableCell className="font-mono text-sm">{w.code}</TableCell>
                          <TableCell className="font-medium text-sm">{w.nameAr}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{w.address || "-"}</TableCell>
                          <TableCell>
                            <Badge variant={w.isActive ? "default" : "secondary"} className="text-xs">
                              {w.isActive ? "نشط" : "موقوف"}
                            </Badge>
                            {w.isDefault && <Badge variant="outline" className="text-xs mr-1">افتراضي</Badge>}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          {/* Audit Log */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">سجل التدقيق والمراجعة</CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="text-right">التاريخ</TableHead>
                      <TableHead className="text-right">المستخدم</TableHead>
                      <TableHead className="text-right">الإجراء</TableHead>
                      <TableHead className="text-right">الجدول</TableHead>
                      <TableHead className="text-right">المعرف</TableHead>
                      <TableHead className="text-right">التفاصيل</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditLogs?.data?.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                          <Shield className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>لا توجد سجلات تدقيق</p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      auditLogs?.data?.map((log: any) => (
                        <TableRow key={log.id} className="hover:bg-muted/30">
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(log.createdAt).toLocaleString("ar-SA")}
                          </TableCell>
                          <TableCell className="text-sm font-medium">{log.userName || log.userId}</TableCell>
                          <TableCell>
                            <Badge
                              variant={log.action === "delete" ? "destructive" : log.action === "create" ? "default" : "secondary"}
                              className="text-xs"
                            >
                              {actionLabels[log.action] || log.action}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm font-mono">{log.tableName}</TableCell>
                          <TableCell className="text-sm">{log.recordId}</TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-xs truncate">{log.description || "-"}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Warehouse Form */}
      <Dialog open={showWarehouseForm} onOpenChange={setShowWarehouseForm}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة مستودع جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleWarehouseSubmit(onSubmitWarehouse)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>الكود *</Label>
                <Input {...registerWarehouse("code", { required: true })} placeholder="WH-002" />
              </div>
              <div className="space-y-1.5">
                <Label>الاسم بالعربية *</Label>
                <Input {...registerWarehouse("nameAr", { required: true })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>الاسم بالإنجليزية</Label>
              <Input {...registerWarehouse("nameEn")} />
            </div>
            <div className="space-y-1.5">
              <Label>العنوان</Label>
              <Input {...registerWarehouse("address")} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowWarehouseForm(false)}>إلغاء</Button>
              <Button type="submit" disabled={createWarehouseMutation.isPending}>إضافة</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
