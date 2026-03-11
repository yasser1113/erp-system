import { useState } from "react";
import ERPLayout from "@/components/ERPLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { CheckCircle, XCircle, Clock, AlertCircle } from "lucide-react";
import PageHeader from "@/components/PageHeader";

function formatCurrency(v: number) {
  return new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2 }).format(v);
}

export default function Approvals() {
  const [activeTab, setActiveTab] = useState("pending");
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [actionType, setActionType] = useState<"approve" | "reject" | null>(null);
  const [notes, setNotes] = useState("");

  const { data: pendingRaw, refetch: refetchPending } = trpc.approvals.list.useQuery({ status: "pending" });
  const pendingRequests = pendingRaw?.data || [];
  const { data: allRaw } = trpc.approvals.list.useQuery({ limit: 50 });
  const allRequests = allRaw?.data || [];

  const approveMutation = trpc.approvals.approve.useMutation({
    onSuccess: () => { toast.success("تمت الموافقة بنجاح"); setSelectedRequest(null); refetchPending(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const rejectMutation = trpc.approvals.reject.useMutation({
    onSuccess: () => { toast.success("تم الرفض"); setSelectedRequest(null); refetchPending(); },
    onError: (e: any) => toast.error(`خطأ: ${e.message}`),
  });

  const handleAction = () => {
    if (!selectedRequest || !actionType) return;
    if (actionType === "approve") {
      approveMutation.mutate({ id: selectedRequest.id, notes });
    } else {
      rejectMutation.mutate({ id: selectedRequest.id, notes });
    }
  };

  const typeLabels: Record<string, string> = {
    sale: "فاتورة مبيعات", purchase: "أمر شراء", payment: "مدفوعات", discount: "خصم",
    credit_limit: "حد ائتمان", inventory_adjustment: "تسوية مخزون",
  };

  const statusBadge = (status: string) => {
    if (status === "pending") return <Badge variant="outline" className="text-xs gap-1"><Clock className="w-3 h-3" />قيد الانتظار</Badge>;
    if (status === "approved") return <Badge variant="default" className="text-xs gap-1"><CheckCircle className="w-3 h-3" />موافق</Badge>;
    if (status === "rejected") return <Badge variant="destructive" className="text-xs gap-1"><XCircle className="w-3 h-3" />مرفوض</Badge>;
    return <Badge variant="secondary" className="text-xs">{status}</Badge>;
  };

  const RequestsTable = ({ requests }: { requests: any[] }) => (
    <Table>
      <TableHeader>
        <TableRow className="bg-muted/50">
          <TableHead className="text-right">النوع</TableHead>
          <TableHead className="text-right">الطالب</TableHead>
          <TableHead className="text-right">المبلغ</TableHead>
          <TableHead className="text-right">الوصف</TableHead>
          <TableHead className="text-right">التاريخ</TableHead>
          <TableHead className="text-right">الحالة</TableHead>
          <TableHead className="text-right">إجراء</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {requests?.length === 0 ? (
          <TableRow>
            <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
              <CheckCircle className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>لا توجد طلبات</p>
            </TableCell>
          </TableRow>
        ) : (
          requests?.map((req: any) => (
            <TableRow key={req.id} className="hover:bg-muted/30">
              <TableCell>
                <Badge variant="outline" className="text-xs">{typeLabels[req.type] || req.type}</Badge>
              </TableCell>
              <TableCell className="text-sm font-medium">{req.requesterName || req.requesterId}</TableCell>
              <TableCell className="text-sm font-medium">{req.amount ? formatCurrency(Number(req.amount)) : "-"}</TableCell>
              <TableCell className="text-sm text-muted-foreground max-w-xs truncate">{req.description}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{new Date(req.createdAt).toLocaleDateString("ar-SA")}</TableCell>
              <TableCell>{statusBadge(req.status)}</TableCell>
              <TableCell>
                {req.status === "pending" && (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="default"
                      className="h-7 text-xs gap-1"
                      onClick={() => { setSelectedRequest(req); setActionType("approve"); setNotes(""); }}
                    >
                      <CheckCircle className="w-3 h-3" />
                      موافقة
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 text-xs gap-1"
                      onClick={() => { setSelectedRequest(req); setActionType("reject"); setNotes(""); }}
                    >
                      <XCircle className="w-3 h-3" />
                      رفض
                    </Button>
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );

  return (
    <ERPLayout title="الموافقات">
      <div className="p-4 lg:p-6 space-y-5">
        <PageHeader
          title="سير العمل والموافقات"
          subtitle={pendingRequests?.length ? `${pendingRequests.length} طلب معلق` : 'إدارة طلبات الموافقة والمراجعة'}
          onPrint={() => window.print()}
        />

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-orange-100 rounded-lg"><Clock className="w-5 h-5 text-orange-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">قيد الانتظار</p>
                <p className="text-2xl font-bold text-orange-600">{pendingRequests?.length || 0}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-green-100 rounded-lg"><CheckCircle className="w-5 h-5 text-green-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">تمت الموافقة</p>
                <p className="text-2xl font-bold text-green-600">
                  {allRequests?.filter((r: any) => r.status === "approved").length || 0}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 bg-red-100 rounded-lg"><XCircle className="w-5 h-5 text-red-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">مرفوض</p>
                <p className="text-2xl font-bold text-red-600">
                  {allRequests?.filter((r: any) => r.status === "rejected").length || 0}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="pending">
              قيد الانتظار
              {pendingRequests && pendingRequests.length > 0 && (
                <Badge variant="destructive" className="mr-1.5 text-xs h-4 min-w-4 px-1">{pendingRequests.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="all">جميع الطلبات</TabsTrigger>
          </TabsList>

          <TabsContent value="pending">
            <Card>
              <div className="overflow-x-auto">
                <RequestsTable requests={pendingRequests || []} />
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="all">
            <Card>
              <div className="overflow-x-auto">
                <RequestsTable requests={allRequests || []} />
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Action Dialog */}
      <Dialog open={!!selectedRequest} onOpenChange={() => setSelectedRequest(null)}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle className={actionType === "approve" ? "text-green-700" : "text-red-700"}>
              {actionType === "approve" ? "تأكيد الموافقة" : "تأكيد الرفض"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {selectedRequest && (
              <div className="p-3 bg-muted/50 rounded-lg text-sm space-y-1">
                <p><span className="text-muted-foreground">النوع: </span>{typeLabels[selectedRequest.type] || selectedRequest.type}</p>
                <p><span className="text-muted-foreground">الوصف: </span>{selectedRequest.description}</p>
                {selectedRequest.amount && <p><span className="text-muted-foreground">المبلغ: </span>{formatCurrency(Number(selectedRequest.amount))}</p>}
              </div>
            )}
            <div className="space-y-1.5">
              <Label>ملاحظات {actionType === "reject" ? "(مطلوبة)" : "(اختيارية)"}</Label>
              <Textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder={actionType === "reject" ? "أدخل سبب الرفض..." : "ملاحظات إضافية..."}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedRequest(null)}>إلغاء</Button>
            <Button
              variant={actionType === "approve" ? "default" : "destructive"}
              onClick={handleAction}
              disabled={approveMutation.isPending || rejectMutation.isPending}
            >
              {actionType === "approve" ? "تأكيد الموافقة" : "تأكيد الرفض"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ERPLayout>
  );
}
