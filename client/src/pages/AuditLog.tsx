import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Shield, ChevronLeft, ChevronRight } from "lucide-react";

const actionColors: Record<string, string> = {
  SALE_INVOICE:       "bg-blue-100 text-blue-800",
  PURCHASE_INVOICE:   "bg-green-100 text-green-800",
  CUSTOMER_RECEIPT:   "bg-teal-100 text-teal-800",
  SUPPLIER_PAYMENT:   "bg-purple-100 text-purple-800",
  DISCOUNT_OVERRIDE:  "bg-orange-100 text-orange-800",
  BELOW_COST_SALE:    "bg-red-100 text-red-800",
  CREDIT_OVERRIDE:    "bg-yellow-100 text-yellow-800",
  RETURN:             "bg-pink-100 text-pink-800",
  DISPOSAL:           "bg-gray-100 text-gray-800",
  USER_ROLE_CHANGE:   "bg-indigo-100 text-indigo-800",
};

const actionLabels: Record<string, string> = {
  SALE_INVOICE:       "فاتورة بيع",
  PURCHASE_INVOICE:   "فاتورة شراء",
  CUSTOMER_RECEIPT:   "قبض عميل",
  SUPPLIER_PAYMENT:   "دفع مورد",
  DISCOUNT_OVERRIDE:  "تجاوز خصم (PIN)",
  BELOW_COST_SALE:    "بيع أقل من التكلفة (PIN)",
  CREDIT_OVERRIDE:    "تجاوز حد ائتمان (PIN)",
  RETURN:             "مرتجع",
  DISPOSAL:           "إتلاف",
  USER_ROLE_CHANGE:   "تغيير صلاحية مستخدم",
};

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [action, setAction] = useState<string>("");
  const [tableName, setTableName] = useState<string>("");

  const { data, isLoading } = trpc.reports.getAuditLog.useQuery({
    page,
    limit: 50,
    fromDate: fromDate ? new Date(fromDate) : undefined,
    toDate: toDate ? new Date(toDate) : undefined,
    action: action || undefined,
    tableName: tableName || undefined,
  });

  const totalPages = Math.ceil((data?.total ?? 0) / 50);

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="h-6 w-6 text-blue-600" />
          <h1 className="text-2xl font-bold">سجل المراجعة (Audit Log)</h1>
        </div>
        <Badge variant="outline">{data?.total ?? 0} سجل</Badge>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setPage(1); }} placeholder="من تاريخ" />
            <Input type="date" value={toDate} onChange={e => { setToDate(e.target.value); setPage(1); }} placeholder="إلى تاريخ" />
            <Select value={action} onValueChange={v => { setAction(v === "all" ? "" : v); setPage(1); }}>
              <SelectTrigger>
                <SelectValue placeholder="نوع الإجراء" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">جميع الإجراءات</SelectItem>
                {Object.entries(actionLabels).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={tableName} onValueChange={v => { setTableName(v === "all" ? "" : v); setPage(1); }}>
              <SelectTrigger>
                <SelectValue placeholder="الجدول" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">جميع الجداول</SelectItem>
                <SelectItem value="sales_invoices">فواتير المبيعات</SelectItem>
                <SelectItem value="purchase_invoices">فواتير المشتريات</SelectItem>
                <SelectItem value="payments">المدفوعات</SelectItem>
                <SelectItem value="users">المستخدمون</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>سجلات المراجعة</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">جاري التحميل...</div>
          ) : !data?.data?.length ? (
            <div className="text-center py-12 text-muted-foreground">
              <Shield className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>لا توجد سجلات مراجعة بعد</p>
              <p className="text-sm mt-1">ستظهر هنا جميع العمليات المسجلة في النظام</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-muted">
                      <th className="border px-3 py-2 text-right">التاريخ والوقت</th>
                      <th className="border px-3 py-2 text-right">المستخدم</th>
                      <th className="border px-3 py-2 text-right">الإجراء</th>
                      <th className="border px-3 py-2 text-right">الجدول</th>
                      <th className="border px-3 py-2 text-right">رقم السجل</th>
                      <th className="border px-3 py-2 text-right">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data.map((row: any) => (
                      <tr key={row.id} className="hover:bg-muted/50">
                        <td className="border px-3 py-2 text-muted-foreground text-xs">
                          {new Date(row.createdAt).toLocaleString("ar-SA")}
                        </td>
                        <td className="border px-3 py-2 font-medium">{row.userName ?? `#${row.userId}`}</td>
                        <td className="border px-3 py-2">
                          <Badge className={actionColors[row.action] ?? "bg-gray-100 text-gray-800"}>
                            {actionLabels[row.action] ?? row.action}
                          </Badge>
                        </td>
                        <td className="border px-3 py-2 text-muted-foreground">{row.tableName}</td>
                        <td className="border px-3 py-2 text-center">{row.recordId}</td>
                        <td className="border px-3 py-2 text-xs text-muted-foreground max-w-xs truncate">
                          {row.newValues ? (
                            typeof row.newValues === "string"
                              ? row.newValues
                              : JSON.stringify(row.newValues).substring(0, 80)
                          ) : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-4">
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <span className="text-sm">صفحة {page} من {totalPages}</span>
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
