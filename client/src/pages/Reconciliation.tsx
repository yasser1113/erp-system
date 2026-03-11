import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle, XCircle, AlertTriangle, RefreshCw, Shield } from "lucide-react";

function StatusBadge({ status }: { status: string }) {
  if (status === "ok") return <Badge className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />متطابق</Badge>;
  if (status === "discrepancy") return <Badge className="bg-red-100 text-red-800"><XCircle className="w-3 h-3 mr-1" />فرق</Badge>;
  return <Badge className="bg-yellow-100 text-yellow-800"><AlertTriangle className="w-3 h-3 mr-1" />خطأ</Badge>;
}

function IntegrityBadge({ status }: { status: string }) {
  if (status === "ok") return <Badge className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />سليم</Badge>;
  if (status === "warning") return <Badge className="bg-yellow-100 text-yellow-800"><AlertTriangle className="w-3 h-3 mr-1" />تحذير</Badge>;
  return <Badge className="bg-red-100 text-red-800"><XCircle className="w-3 h-3 mr-1" />خطأ</Badge>;
}

export default function Reconciliation() {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [runKey, setRunKey] = useState(0);

  const { data: fullRec, isLoading: recLoading } = trpc.reconciliation.runFull.useQuery(
    { fromDate, toDate },
    { enabled: runKey > 0 }
  );

  const { data: integrity, isLoading: intLoading } = trpc.reconciliation.integrity.useQuery(
    undefined,
    { enabled: runKey > 0 }
  );

  const { data: trialBalance, isLoading: tbLoading } = trpc.reconciliation.trialBalance.useQuery(
    { asOfDate: toDate },
    { enabled: runKey > 0 }
  );

  const handleRun = () => setRunKey(k => k + 1);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">المطابقة وسلامة البيانات</h1>
          <p className="text-muted-foreground text-sm">فحص تلقائي شامل للتوازن بين دفتر الأستاذ والدفاتر المساعدة</p>
        </div>
        <Shield className="w-8 h-8 text-primary" />
      </div>

      {/* Controls */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex gap-4 items-end flex-wrap">
            <div>
              <label className="text-sm font-medium block mb-1">من تاريخ</label>
              <Input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="w-40" />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">إلى تاريخ</label>
              <Input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="w-40" />
            </div>
            <Button onClick={handleRun} disabled={recLoading || intLoading}>
              <RefreshCw className={`w-4 h-4 mr-2 ${recLoading ? "animate-spin" : ""}`} />
              تشغيل المطابقة الكاملة
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Summary */}
      {fullRec && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold text-green-600">{fullRec.summary.passed}</div>
              <div className="text-sm text-muted-foreground">اختبارات ناجحة</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold text-red-600">{fullRec.summary.discrepancies}</div>
              <div className="text-sm text-muted-foreground">فروقات</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-3xl font-bold">{fullRec.summary.totalChecks}</div>
              <div className="text-sm text-muted-foreground">إجمالي الفحوصات</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className={`text-lg font-bold ${fullRec.summary.overallStatus === "clean" ? "text-green-600" : "text-red-600"}`}>
                {fullRec.summary.overallStatus === "clean" ? "✅ نظيف" : "⚠️ يوجد فروقات"}
              </div>
              <div className="text-sm text-muted-foreground">الحالة العامة</div>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs defaultValue="reconciliation">
        <TabsList>
          <TabsTrigger value="reconciliation">المطابقة</TabsTrigger>
          <TabsTrigger value="trialBalance">ميزان المراجعة</TabsTrigger>
          <TabsTrigger value="integrity">سلامة البيانات</TabsTrigger>
        </TabsList>

        {/* Reconciliation Tab */}
        <TabsContent value="reconciliation">
          {!fullRec && !recLoading && (
            <Card>
              <CardContent className="pt-8 text-center text-muted-foreground">
                اضغط "تشغيل المطابقة الكاملة" لبدء الفحص
              </CardContent>
            </Card>
          )}
          {fullRec && (
            <div className="space-y-4">
              {/* AR */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>الذمم المدينة (AR)</span>
                    <StatusBadge status={fullRec.ar.status} />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div><span className="text-muted-foreground">رصيد دفتر الأستاذ:</span> <strong>{fullRec.ar.glBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">رصيد الدفتر المساعد:</span> <strong>{fullRec.ar.subLedgerBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">الفرق:</span> <strong className={Math.abs(fullRec.ar.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.ar.variance.toFixed(2)}</strong></div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{fullRec.ar.details}</p>
                </CardContent>
              </Card>

              {/* AP */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>الذمم الدائنة (AP)</span>
                    <StatusBadge status={fullRec.ap.status} />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div><span className="text-muted-foreground">رصيد دفتر الأستاذ:</span> <strong>{fullRec.ap.glBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">رصيد الدفتر المساعد:</span> <strong>{fullRec.ap.subLedgerBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">الفرق:</span> <strong className={Math.abs(fullRec.ap.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.ap.variance.toFixed(2)}</strong></div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{fullRec.ap.details}</p>
                </CardContent>
              </Card>

              {/* Inventory */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>المخزون</span>
                    <StatusBadge status={fullRec.inventory.status} />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div><span className="text-muted-foreground">رصيد دفتر الأستاذ:</span> <strong>{fullRec.inventory.glBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">قيمة المخزون الفعلي:</span> <strong>{fullRec.inventory.subLedgerBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">الفرق:</span> <strong className={Math.abs(fullRec.inventory.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.inventory.variance.toFixed(2)}</strong></div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{fullRec.inventory.details}</p>
                </CardContent>
              </Card>

              {/* VAT */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>ضريبة القيمة المضافة (VAT)</span>
                    <StatusBadge status={fullRec.vat.status} />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div><span className="text-muted-foreground">رصيد دفتر الأستاذ:</span> <strong>{fullRec.vat.glBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">صافي الضريبة:</span> <strong>{fullRec.vat.subLedgerBalance.toFixed(2)}</strong></div>
                    <div><span className="text-muted-foreground">الفرق:</span> <strong className={Math.abs(fullRec.vat.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.vat.variance.toFixed(2)}</strong></div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{fullRec.vat.details}</p>
                </CardContent>
              </Card>

              {/* Profit */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">مطابقة الربحية مع دفتر الأستاذ</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="border rounded p-3">
                      <div className="font-medium mb-2 flex items-center justify-between">
                        الإيرادات <StatusBadge status={fullRec.profit.revenue.status} />
                      </div>
                      <div className="text-sm space-y-1">
                        <div>محرك الربحية: <strong>{fullRec.profit.revenue.subLedgerBalance.toFixed(2)}</strong></div>
                        <div>دفتر الأستاذ: <strong>{fullRec.profit.revenue.glBalance.toFixed(2)}</strong></div>
                        <div>الفرق: <strong className={Math.abs(fullRec.profit.revenue.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.profit.revenue.variance.toFixed(2)}</strong></div>
                      </div>
                    </div>
                    <div className="border rounded p-3">
                      <div className="font-medium mb-2 flex items-center justify-between">
                        تكلفة البضاعة (COGS) <StatusBadge status={fullRec.profit.cogs.status} />
                      </div>
                      <div className="text-sm space-y-1">
                        <div>محرك الربحية: <strong>{fullRec.profit.cogs.subLedgerBalance.toFixed(2)}</strong></div>
                        <div>دفتر الأستاذ: <strong>{fullRec.profit.cogs.glBalance.toFixed(2)}</strong></div>
                        <div>الفرق: <strong className={Math.abs(fullRec.profit.cogs.variance) > 0.01 ? "text-red-600" : "text-green-600"}>{fullRec.profit.cogs.variance.toFixed(2)}</strong></div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 p-3 bg-muted rounded text-sm">
                    <strong>إجمالي الربح الإجمالي:</strong>
                    <span className="mr-4">محرك الربحية: {fullRec.profit.grossProfit.engine.toFixed(2)}</span>
                    <span className="mr-4">دفتر الأستاذ: {fullRec.profit.grossProfit.gl.toFixed(2)}</span>
                    <span className={Math.abs(fullRec.profit.grossProfit.variance) > 0.01 ? "text-red-600" : "text-green-600"}>
                      فرق: {fullRec.profit.grossProfit.variance.toFixed(2)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* Trial Balance Tab */}
        <TabsContent value="trialBalance">
          {!trialBalance && !tbLoading && (
            <Card><CardContent className="pt-8 text-center text-muted-foreground">اضغط "تشغيل المطابقة الكاملة" لعرض ميزان المراجعة</CardContent></Card>
          )}
          {trialBalance && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>ميزان المراجعة</span>
                  {trialBalance.isBalanced
                    ? <Badge className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />متوازن</Badge>
                    : <Badge className="bg-red-100 text-red-800"><XCircle className="w-3 h-3 mr-1" />غير متوازن - فرق: {trialBalance.variance.toFixed(2)}</Badge>
                  }
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-auto max-h-96">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>الكود</TableHead>
                        <TableHead>الحساب</TableHead>
                        <TableHead>النوع</TableHead>
                        <TableHead className="text-right">مدين</TableHead>
                        <TableHead className="text-right">دائن</TableHead>
                        <TableHead className="text-right">الرصيد</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {trialBalance.accounts.map((acc: any) => (
                        <TableRow key={acc.id}>
                          <TableCell className="font-mono text-sm">{acc.code}</TableCell>
                          <TableCell>{acc.name}</TableCell>
                          <TableCell><Badge variant="outline">{acc.type}</Badge></TableCell>
                          <TableCell className="text-right">{acc.totalDebit > 0 ? acc.totalDebit.toFixed(2) : "-"}</TableCell>
                          <TableCell className="text-right">{acc.totalCredit > 0 ? acc.totalCredit.toFixed(2) : "-"}</TableCell>
                          <TableCell className={`text-right font-medium ${acc.balance < 0 ? "text-red-600" : ""}`}>{acc.balance.toFixed(2)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="mt-4 p-3 bg-muted rounded flex justify-between font-bold">
                  <span>الإجمالي</span>
                  <span>مدين: {trialBalance.totalDebit.toFixed(2)} | دائن: {trialBalance.totalCredit.toFixed(2)}</span>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Data Integrity Tab */}
        <TabsContent value="integrity">
          {!integrity && !intLoading && (
            <Card><CardContent className="pt-8 text-center text-muted-foreground">اضغط "تشغيل المطابقة الكاملة" لفحص سلامة البيانات</CardContent></Card>
          )}
          {integrity && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>فحص سلامة البيانات</span>
                  {!integrity.hasIssues
                    ? <Badge className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />جميع الفحوصات ناجحة</Badge>
                    : <Badge className="bg-red-100 text-red-800"><XCircle className="w-3 h-3 mr-1" />يوجد مشاكل</Badge>
                  }
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {integrity.checks.map((check: any, i: number) => (
                    <div key={i} className="flex items-center justify-between p-3 border rounded">
                      <div>
                        <div className="font-medium">{check.name}</div>
                        <div className="text-sm text-muted-foreground">{check.details}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        {check.count > 0 && (
                          <Badge variant="outline">{check.count}</Badge>
                        )}
                        <IntegrityBadge status={check.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
