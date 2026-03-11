import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Users, Shield, UserCheck, UserX, RefreshCw } from "lucide-react";

const ROLE_LABELS: Record<string, string> = {
  admin: "مدير النظام",
  accountant: "محاسب",
  sales: "مبيعات",
  warehouse: "مستودع",
  user: "مستخدم عام",
};

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-red-100 text-red-800 border-red-200",
  accountant: "bg-blue-100 text-blue-800 border-blue-200",
  sales: "bg-green-100 text-green-800 border-green-200",
  warehouse: "bg-yellow-100 text-yellow-800 border-yellow-200",
  user: "bg-gray-100 text-gray-800 border-gray-200",
};

const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [
    "الوصول الكامل لجميع الوحدات",
    "إدارة المستخدمين والصلاحيات",
    "إعدادات النظام",
    "سجل التدقيق",
    "الموافقات والرفض",
  ],
  accountant: [
    "المحاسبة وشجرة الحسابات",
    "القيود اليومية",
    "القوائم المالية",
    "المدفوعات والتسويات",
    "التقارير المالية",
    "عرض المبيعات والمشتريات",
  ],
  sales: [
    "فواتير المبيعات",
    "عملاء وموردين",
    "نقطة البيع POS",
    "عروض الأسعار",
    "تقارير المبيعات",
    "عرض المخزون",
  ],
  warehouse: [
    "إدارة المخزون",
    "حركات المخزون",
    "أوامر الشراء",
    "مذكرات الإتلاف",
    "تقارير المخزون",
    "عرض الأصناف",
  ],
  user: [
    "عرض لوحة التحكم",
    "عرض التقارير الأساسية",
  ],
};

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [confirmDialog, setConfirmDialog] = useState<{
    type: "role" | "toggle";
    userId: number;
    value: string | boolean;
    userName: string;
  } | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>("");

  const { data: usersList, isLoading, refetch } = trpc.users.list.useQuery();
  const { data: stats } = trpc.users.stats.useQuery();

  const updateRoleMutation = trpc.users.updateRole.useMutation({
    onSuccess: () => {
      toast.success("تم تحديث الدور بنجاح");
      refetch();
      setConfirmDialog(null);
    },
    onError: (err) => {
      toast.error(err.message || "حدث خطأ أثناء تحديث الدور");
    },
  });

  const toggleActiveMutation = trpc.users.toggleActive.useMutation({
    onSuccess: () => {
      toast.success("تم تحديث حالة المستخدم بنجاح");
      refetch();
      setConfirmDialog(null);
    },
    onError: (err) => {
      toast.error(err.message || "حدث خطأ أثناء تحديث الحالة");
    },
  });

  const handleRoleChange = (userId: number, newRole: string, userName: string) => {
    setSelectedRole(newRole);
    setConfirmDialog({ type: "role", userId, value: newRole, userName });
  };

  const handleToggleActive = (userId: number, isActive: boolean, userName: string) => {
    setConfirmDialog({ type: "toggle", userId, value: !isActive, userName });
  };

  const handleConfirm = () => {
    if (!confirmDialog) return;
    if (confirmDialog.type === "role") {
      updateRoleMutation.mutate({
        userId: confirmDialog.userId,
        role: confirmDialog.value as any,
      });
    } else {
      toggleActiveMutation.mutate({
        userId: confirmDialog.userId,
        isActive: confirmDialog.value as boolean,
      });
    }
  };

  if (currentUser?.role !== "admin") {
    return (
      <ERPLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Shield className="h-16 w-16 text-red-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-900 mb-2">غير مصرح بالوصول</h2>
            <p className="text-gray-600">هذه الصفحة متاحة لمدير النظام فقط</p>
          </div>
        </div>
      </ERPLayout>
    );
  }

  return (
    <ERPLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">إدارة المستخدمين والصلاحيات</h1>
            <p className="text-gray-600 mt-1">إدارة حسابات المستخدمين وتعيين الأدوار والصلاحيات</p>
          </div>
          <Button variant="outline" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            تحديث
          </Button>
        </div>

        {/* Stats Cards */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-blue-700">{stats.total}</div>
                <div className="text-sm text-blue-600">إجمالي المستخدمين</div>
              </CardContent>
            </Card>
            <Card className="bg-green-50 border-green-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-green-700">{stats.active}</div>
                <div className="text-sm text-green-600">نشط</div>
              </CardContent>
            </Card>
            <Card className="bg-red-50 border-red-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-red-700">{stats.byRole.admin}</div>
                <div className="text-sm text-red-600">مدير</div>
              </CardContent>
            </Card>
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-blue-700">{stats.byRole.accountant}</div>
                <div className="text-sm text-blue-600">محاسب</div>
              </CardContent>
            </Card>
            <Card className="bg-green-50 border-green-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-green-700">{stats.byRole.sales}</div>
                <div className="text-sm text-green-600">مبيعات</div>
              </CardContent>
            </Card>
            <Card className="bg-yellow-50 border-yellow-200">
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold text-yellow-700">{stats.byRole.warehouse}</div>
                <div className="text-sm text-yellow-600">مستودع</div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Users Table */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              قائمة المستخدمين
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="text-center py-8 text-gray-500">جاري التحميل...</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">الاسم</TableHead>
                    <TableHead className="text-right">البريد الإلكتروني</TableHead>
                    <TableHead className="text-right">طريقة الدخول</TableHead>
                    <TableHead className="text-right">الدور</TableHead>
                    <TableHead className="text-right">الحالة</TableHead>
                    <TableHead className="text-right">آخر دخول</TableHead>
                    <TableHead className="text-right">الإجراءات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usersList?.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        {user.name || "—"}
                        {user.openId === currentUser?.openId && (
                          <span className="text-xs text-blue-600 mr-2">(أنت)</span>
                        )}
                      </TableCell>
                      <TableCell className="text-gray-600 text-sm">{user.email || "—"}</TableCell>
                      <TableCell>
                        <span className="text-xs bg-gray-100 px-2 py-1 rounded">
                          {user.loginMethod || "—"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={ROLE_COLORS[user.role] || ROLE_COLORS.user}
                        >
                          {ROLE_LABELS[user.role] || user.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            user.isActive
                              ? "bg-green-100 text-green-800 border-green-200"
                              : "bg-red-100 text-red-800 border-red-200"
                          }
                        >
                          {user.isActive ? "نشط" : "معطل"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-gray-600">
                        {user.lastSignedIn
                          ? new Date(user.lastSignedIn).toLocaleDateString("ar-SA", {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {/* تغيير الدور */}
                          <Select
                            value={user.role}
                            onValueChange={(val) =>
                              handleRoleChange(user.id, val, user.name || "المستخدم")
                            }
                            disabled={user.openId === currentUser?.openId}
                          >
                            <SelectTrigger className="w-32 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">مدير النظام</SelectItem>
                              <SelectItem value="accountant">محاسب</SelectItem>
                              <SelectItem value="sales">مبيعات</SelectItem>
                              <SelectItem value="warehouse">مستودع</SelectItem>
                              <SelectItem value="user">مستخدم عام</SelectItem>
                            </SelectContent>
                          </Select>

                          {/* تفعيل/تعطيل */}
                          <Button
                            variant="outline"
                            size="sm"
                            className={
                              user.isActive
                                ? "text-red-600 hover:text-red-700 hover:bg-red-50"
                                : "text-green-600 hover:text-green-700 hover:bg-green-50"
                            }
                            onClick={() =>
                              handleToggleActive(user.id, user.isActive, user.name || "المستخدم")
                            }
                            disabled={user.openId === currentUser?.openId}
                          >
                            {user.isActive ? (
                              <>
                                <UserX className="h-3 w-3 ml-1" />
                                تعطيل
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3 ml-1" />
                                تفعيل
                              </>
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!usersList?.length && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-gray-500">
                        لا يوجد مستخدمون مسجلون بعد
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Roles Description */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              وصف الأدوار والصلاحيات
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(ROLE_PERMISSIONS).map(([role, permissions]) => (
                <div
                  key={role}
                  className={`p-4 rounded-lg border ${ROLE_COLORS[role]} border-opacity-50`}
                >
                  <h3 className="font-bold mb-3 text-sm">
                    {ROLE_LABELS[role]}
                  </h3>
                  <ul className="space-y-1">
                    {permissions.map((perm, idx) => (
                      <li key={idx} className="text-xs flex items-start gap-1">
                        <span className="mt-0.5">•</span>
                        <span>{perm}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Confirmation Dialog */}
      <AlertDialog open={!!confirmDialog} onOpenChange={() => setConfirmDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد العملية</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog?.type === "role" ? (
                <>
                  هل تريد تغيير دور <strong>{confirmDialog.userName}</strong> إلى{" "}
                  <strong>{ROLE_LABELS[confirmDialog.value as string]}</strong>؟
                </>
              ) : (
                <>
                  هل تريد{" "}
                  <strong>{confirmDialog?.value ? "تفعيل" : "تعطيل"}</strong> حساب{" "}
                  <strong>{confirmDialog?.userName}</strong>؟
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction onClick={handleConfirm}>تأكيد</AlertDialogAction>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ERPLayout>
  );
}
