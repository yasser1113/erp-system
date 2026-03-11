import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Send, Trash2, BarChart3 } from "lucide-react";
import { toast } from "sonner";

function StatusBadge({ status }: { status: string }) {
  return status === "posted"
    ? <Badge className="bg-green-100 text-green-800">مرحّل</Badge>
    : <Badge variant="outline">مسودة</Badge>;
}

function CreateExpenseDialog({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    accountId: "",
    amount: "",
    taxRate: "15",
    description: "",
    expenseDate: new Date().toISOString().slice(0, 10),
    paymentMethod: "cash" as const,
  });

  const { data: accounts } = trpc.accounting.getAccounts.useQuery({ type: "expense" });
  const createMut = trpc.expensesAdv.create.useMutation({
    onSuccess: () => {
      toast.success("تم إنشاء المصروف");
      setOpen(false);
      onSuccess();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.accountId || !form.amount || !form.description) {
      toast.error("يرجى ملء جميع الحقول المطلوبة");
      return;
    }
    createMut.mutate({
      accountId: Number(form.accountId),
      amount: Number(form.amount),
      taxRate: Number(form.taxRate),
      description: form.description,
      expenseDate: form.expenseDate,
      paymentMethod: form.paymentMethod,
    });
  };

  const net = Number(form.amount) || 0;
  const tax = net * (Number(form.taxRate) / 100);
  const total = net + tax;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="w-4 h-4 mr-2" />مصروف جديد</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>إضافة مصروف جديد</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">حساب المصروف *</label>
            <Select value={form.accountId} onValueChange={v => setForm(f => ({ ...f, accountId: v }))}>
              <SelectTrigger><SelectValue placeholder="اختر الحساب" /></SelectTrigger>
              <SelectContent>
                {(accounts as any[])?.map((a: any) => (
                  <SelectItem key={a.id} value={String(a.id)}>{a.code} - {a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium">المبلغ *</label>
              <Input type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" />
            </div>
            <div>
              <label className="text-sm font-medium">نسبة الضريبة %</label>
              <Input type="number" value={form.taxRate} onChange={e => setForm(f => ({ ...f, taxRate: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium">البيان *</label>
            <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="وصف المصروف" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium">التاريخ</label>
              <Input type="date" value={form.expenseDate} onChange={e => setForm(f => ({ ...f, expenseDate: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium">طريقة الدفع</label>
              <Select value={form.paymentMethod} onValueChange={v => setForm(f => ({ ...f, paymentMethod: v as any }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">نقداً</SelectItem>
                  <SelectItem value="bank">بنك</SelectItem>
                  <SelectItem value="card">بطاقة</SelectItem>
                  <SelectItem value="credit">آجل</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {/* Summary */}
          <div className="bg-muted p-3 rounded text-sm space-y-1">
            <div className="flex justify-between"><span>صافي المبلغ:</span> <strong>{net.toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>الضريبة ({form.taxRate}%):</span> <strong>{tax.toFixed(2)}</strong></div>
            <div className="flex justify-between text-base font-bold border-t pt-1"><span>الإجمالي:</span> <span>{total.toFixed(2)}</span></div>
          </div>
          <Button className="w-full" onClick={handleSubmit} disabled={createMut.isPending}>
            {createMut.isPending ? "جاري الحفظ..." : "حفظ المصروف"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ExpensesAdvanced() {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "posted">("all");
  const [page, setPage] = useState(1);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.expensesAdv.list.useQuery({
    status: statusFilter,
    fromDate,
    toDate,
    page,
    pageSize: 20,
  });

  const postMut = trpc.expensesAdv.post.useMutation({
    onSuccess: () => { toast.success("تم ترحيل المصروف"); utils.expensesAdv.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const deleteMut = trpc.expensesAdv.delete.useMutation({
    onSuccess: () => { toast.success("تم حذف المصروف"); utils.expensesAdv.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const { data: periodReport } = trpc.expensesAdv.reportByPeriod.useQuery({
    fromDate, toDate, groupBy: "month",
  });

  const { data: ccReport } = trpc.expensesAdv.reportByCostCenter.useQuery({ fromDate, toDate });

  const handleRefresh = () => utils.expensesAdv.list.invalidate();

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">إدارة المصروفات</h1>
          <p className="text-muted-foreground text-sm">تسجيل وترحيل المصروفات مع قيود محاسبية تلقائية</p>
        </div>
        <CreateExpenseDialog onSuccess={handleRefresh} />
      </div>

      {/* Summary Cards */}
      {data?.summary && (
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-4">
              <div className="text-2xl font-bold">{Number(data.summary.totalAmount).toFixed(2)}</div>
              <div className="text-sm text-muted-foreground">صافي المصروفات</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="text-2xl font-bold">{Number(data.summary.totalTax).toFixed(2)}</div>
              <div className="text-sm text-muted-foreground">إجمالي الضريبة</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="text-2xl font-bold">{Number(data.summary.grandTotal).toFixed(2)}</div>
              <div className="text-sm text-muted-foreground">الإجمالي شامل الضريبة</div>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">قائمة المصروفات</TabsTrigger>
          <TabsTrigger value="byPeriod">تقرير الفترة</TabsTrigger>
          <TabsTrigger value="byCostCenter">تقرير مراكز التكلفة</TabsTrigger>
        </TabsList>

        <TabsContent value="list">
          {/* Filters */}
          <Card className="mb-4">
            <CardContent className="pt-4">
              <div className="flex gap-3 flex-wrap items-end">
                <div>
                  <label className="text-sm font-medium block mb-1">من</label>
                  <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-36" />
                </div>
                <div>
                  <label className="text-sm font-medium block mb-1">إلى</label>
                  <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-36" />
                </div>
                <div>
                  <label className="text-sm font-medium block mb-1">الحالة</label>
                  <Select value={statusFilter} onValueChange={v => setStatusFilter(v as any)}>
                    <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">الكل</SelectItem>
                      <SelectItem value="draft">مسودة</SelectItem>
                      <SelectItem value="posted">مرحّل</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              {isLoading ? (
                <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>الرقم</TableHead>
                      <TableHead>التاريخ</TableHead>
                      <TableHead>البيان</TableHead>
                      <TableHead>الحساب</TableHead>
                      <TableHead className="text-right">المبلغ</TableHead>
                      <TableHead className="text-right">الضريبة</TableHead>
                      <TableHead className="text-right">الإجمالي</TableHead>
                      <TableHead>الحالة</TableHead>
                      <TableHead>إجراءات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data?.expenses?.map((exp: any) => (
                      <TableRow key={exp.id}>
                        <TableCell className="font-mono text-sm">{exp.expenseNumber}</TableCell>
                        <TableCell>{new Date(exp.expenseDate).toLocaleDateString("ar-SA")}</TableCell>
                        <TableCell>{exp.description}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{exp.accountName}</TableCell>
                        <TableCell className="text-right">{Number(exp.amount).toFixed(2)}</TableCell>
                        <TableCell className="text-right">{Number(exp.taxAmount).toFixed(2)}</TableCell>
                        <TableCell className="text-right font-medium">{Number(exp.totalAmount).toFixed(2)}</TableCell>
                        <TableCell><StatusBadge status={exp.status} /></TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {exp.status === "draft" && (
                              <>
                                <Button size="sm" variant="outline" onClick={() => postMut.mutate({ id: exp.id })} disabled={postMut.isPending}>
                                  <Send className="w-3 h-3" />
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => deleteMut.mutate({ id: exp.id })} disabled={deleteMut.isPending}>
                                  <Trash2 className="w-3 h-3 text-red-500" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!data?.expenses?.length && (
                      <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-8">لا توجد مصروفات</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="byPeriod">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><BarChart3 className="w-4 h-4" />تقرير المصروفات بالفترة</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>الفترة</TableHead>
                    <TableHead className="text-right">العدد</TableHead>
                    <TableHead className="text-right">صافي المبلغ</TableHead>
                    <TableHead className="text-right">الضريبة</TableHead>
                    <TableHead className="text-right">الإجمالي</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {periodReport?.rows?.map((r: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell>{r.label}</TableCell>
                      <TableCell className="text-right">{r.count}</TableCell>
                      <TableCell className="text-right">{Number(r.totalAmount).toFixed(2)}</TableCell>
                      <TableCell className="text-right">{Number(r.totalTax).toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium">{Number(r.grandTotal).toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                  {periodReport?.rows?.length === 0 && (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">لا توجد بيانات</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
              {periodReport && (
                <div className="mt-3 p-3 bg-muted rounded flex justify-between font-bold">
                  <span>الإجمالي</span>
                  <span>{Number(periodReport.grandTotal).toFixed(2)}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="byCostCenter">
          <Card>
            <CardHeader><CardTitle>تقرير المصروفات بمراكز التكلفة</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>مركز التكلفة</TableHead>
                    <TableHead className="text-right">العدد</TableHead>
                    <TableHead className="text-right">صافي المبلغ</TableHead>
                    <TableHead className="text-right">الضريبة</TableHead>
                    <TableHead className="text-right">الإجمالي</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ccReport?.rows?.map((r: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell>{r.costCenterName}</TableCell>
                      <TableCell className="text-right">{r.count}</TableCell>
                      <TableCell className="text-right">{Number(r.totalAmount).toFixed(2)}</TableCell>
                      <TableCell className="text-right">{Number(r.totalTax).toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium">{Number(r.grandTotal).toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                  {!ccReport?.rows?.length && (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">لا توجد بيانات</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
