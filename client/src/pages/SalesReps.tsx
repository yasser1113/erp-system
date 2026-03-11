import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Users, Plus, TrendingUp, DollarSign, Target, CheckCircle } from "lucide-react";
import { useForm } from "react-hook-form";

export default function SalesReps() {
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [selectedRep, setSelectedRep] = useState<number | null>(null);
  const [commissionFilter, setCommissionFilter] = useState({ status: "", month: "" });

  const { data: repsData, refetch } = trpc.salesReps.list.useQuery({ search });
  const { data: repDetail } = trpc.salesReps.getById.useQuery(
    { id: selectedRep! },
    { enabled: !!selectedRep }
  );
  const { data: commissions } = trpc.salesReps.getCommissions.useQuery(
    { salesRepId: selectedRep ?? undefined, ...commissionFilter },
    { enabled: true }
  );

  const createMutation = trpc.salesReps.create.useMutation({
    onSuccess: () => { toast.success("تم إضافة المندوب بنجاح"); setShowAdd(false); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const markPaidMutation = trpc.salesReps.markCommissionPaid.useMutation({
    onSuccess: () => toast.success("تم تسجيل دفع العمولات"),
    onError: (e) => toast.error(e.message),
  });

  const { register, handleSubmit, reset } = useForm<{
    nameAr: string; nameEn: string; phone: string; email: string;
    commissionRate: number; monthlyTarget: number;
  }>();

  const onSubmit = (data: any) => {
    createMutation.mutate({ ...data, commissionRate: Number(data.commissionRate), monthlyTarget: Number(data.monthlyTarget) });
    reset();
  };

  const reps = repsData?.data ?? [];
  const pendingCommissions = (commissions ?? []).filter((c: any) => c.status === "pending");

  return (
    <ERPLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">مندوبو المبيعات</h1>
            <p className="text-muted-foreground text-sm mt-1">إدارة فريق المبيعات وتتبع العمولات</p>
          </div>
          <Button onClick={() => setShowAdd(true)} className="gap-2">
            <Plus className="h-4 w-4" /> إضافة مندوب
          </Button>
        </div>

        {/* إحصائيات */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                <Users className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">إجمالي المندوبين</p>
                <p className="text-2xl font-bold">{repsData?.total ?? 0}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
                <DollarSign className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">عمولات معلقة</p>
                <p className="text-2xl font-bold">
                  {pendingCommissions.reduce((s: number, c: any) => s + Number(c.commissionAmount), 0).toLocaleString("ar-SA", { style: "currency", currency: "SAR" })}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
                <TrendingUp className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">إجمالي العمولات</p>
                <p className="text-2xl font-bold">
                  {(commissions ?? []).reduce((s: number, c: any) => s + Number(c.commissionAmount), 0).toLocaleString("ar-SA", { style: "currency", currency: "SAR" })}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* قائمة المندوبين */}
          <div className="lg:col-span-1 space-y-3">
            <Input placeholder="بحث عن مندوب..." value={search} onChange={e => setSearch(e.target.value)} className="text-right" />
            {reps.map((rep: any) => (
              <Card
                key={rep.id}
                className={`cursor-pointer transition-all hover:shadow-md ${selectedRep === rep.id ? "ring-2 ring-primary" : ""}`}
                onClick={() => setSelectedRep(rep.id)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold">{rep.nameAr}</p>
                      <p className="text-sm text-muted-foreground">{rep.nameEn}</p>
                      <p className="text-xs text-muted-foreground mt-1">{rep.phone}</p>
                    </div>
                    <div className="text-left">
                      <Badge variant="outline" className="text-xs">{rep.commissionRate}% عمولة</Badge>
                      <p className="text-xs text-muted-foreground mt-1">
                        هدف: {Number(rep.monthlyTarget).toLocaleString("ar-SA")}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* تفاصيل المندوب */}
          <div className="lg:col-span-2">
            {selectedRep && repDetail ? (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      {repDetail.nameAr}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-3 gap-4 text-center">
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-2xl font-bold text-blue-600">{repDetail.stats?.totalInvoices ?? 0}</p>
                        <p className="text-xs text-muted-foreground">فاتورة</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-2xl font-bold text-green-600">
                          {Number(repDetail.stats?.totalSales ?? 0).toLocaleString("ar-SA")}
                        </p>
                        <p className="text-xs text-muted-foreground">إجمالي المبيعات</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-2xl font-bold text-amber-600">
                          {Number(repDetail.stats?.totalCommissions ?? 0).toLocaleString("ar-SA")}
                        </p>
                        <p className="text-xs text-muted-foreground">إجمالي العمولات</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* سجل العمولات */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">سجل العمولات</CardTitle>
                      {pendingCommissions.length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-green-600"
                          onClick={() => markPaidMutation.mutate({ ids: pendingCommissions.map((c: any) => c.id) })}
                        >
                          <CheckCircle className="h-4 w-4" />
                          تسجيل دفع الكل ({pendingCommissions.length})
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-muted-foreground">
                            <th className="text-right py-2">الفاتورة</th>
                            <th className="text-right py-2">قيمة الفاتورة</th>
                            <th className="text-right py-2">العمولة</th>
                            <th className="text-right py-2">الحالة</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(repDetail.commissions ?? []).map((c: any) => (
                            <tr key={c.id} className="border-b hover:bg-muted/50">
                              <td className="py-2">{c.invoiceNumber}</td>
                              <td className="py-2">{Number(c.invoiceTotal).toLocaleString("ar-SA")}</td>
                              <td className="py-2 font-medium text-green-600">
                                {Number(c.commissionAmount).toLocaleString("ar-SA")}
                              </td>
                              <td className="py-2">
                                <Badge variant={c.status === "paid" ? "default" : "secondary"}>
                                  {c.status === "paid" ? "مدفوعة" : c.status === "pending" ? "معلقة" : "ملغاة"}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="flex items-center justify-center h-64 text-muted-foreground">
                <div className="text-center">
                  <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>اختر مندوباً لعرض تفاصيله</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* نافذة إضافة مندوب */}
        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent className="max-w-md" dir="rtl">
            <DialogHeader>
              <DialogTitle>إضافة مندوب مبيعات جديد</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>الاسم بالعربية *</Label>
                  <Input {...register("nameAr", { required: true })} placeholder="الاسم الكامل" className="text-right" />
                </div>
                <div>
                  <Label>الاسم بالإنجليزية</Label>
                  <Input {...register("nameEn")} placeholder="Full Name" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>رقم الهاتف</Label>
                  <Input {...register("phone")} placeholder="05xxxxxxxx" className="text-right" />
                </div>
                <div>
                  <Label>البريد الإلكتروني</Label>
                  <Input {...register("email")} type="email" placeholder="email@example.com" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>نسبة العمولة (%)</Label>
                  <Input {...register("commissionRate")} type="number" step="0.1" min="0" max="100" defaultValue={0} className="text-right" />
                </div>
                <div>
                  <Label>الهدف الشهري (ر.س)</Label>
                  <Input {...register("monthlyTarget")} type="number" min="0" defaultValue={0} className="text-right" />
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setShowAdd(false)}>إلغاء</Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "جاري الحفظ..." : "حفظ"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ERPLayout>
  );
}
