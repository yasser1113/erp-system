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
import { Tag, Plus, Star, Edit2, Save } from "lucide-react";
import { useForm } from "react-hook-form";

export default function PriceLists() {
  const [showAdd, setShowAdd] = useState(false);
  const [selectedList, setSelectedList] = useState<number | null>(null);
  const [editingPrice, setEditingPrice] = useState<{ productId: number; price: string } | null>(null);

  const { data: lists, refetch } = trpc.priceLists.list.useQuery();
  const { data: listItems, refetch: refetchItems } = trpc.priceLists.getItems.useQuery(
    { priceListId: selectedList! },
    { enabled: !!selectedList }
  );
  const { data: allProducts } = trpc.products.list.useQuery({ limit: 500 });

  const createMutation = trpc.priceLists.create.useMutation({
    onSuccess: () => { toast.success("تم إنشاء قائمة الأسعار"); setShowAdd(false); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const setPriceMutation = trpc.priceLists.setItemPrice.useMutation({
    onSuccess: () => { toast.success("تم تحديث السعر"); setEditingPrice(null); refetchItems(); },
    onError: (e) => toast.error(e.message),
  });

  const { register, handleSubmit, reset } = useForm<{ nameAr: string; nameEn: string; description: string; isDefault: boolean }>();

  const onSubmit = (data: any) => {
    createMutation.mutate({ ...data, isDefault: data.isDefault === "true" });
    reset();
  };

  const selectedListData = (lists ?? []).find((l: any) => l.id === selectedList);
  const products = allProducts?.items ?? [];
  const existingPrices = new Map((listItems ?? []).map((i: any) => [i.productId, i.price]));

  return (
    <ERPLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">قوائم الأسعار</h1>
            <p className="text-muted-foreground text-sm mt-1">إدارة أسعار التجزئة والجملة والموزع</p>
          </div>
          <Button onClick={() => setShowAdd(true)} className="gap-2">
            <Plus className="h-4 w-4" /> قائمة جديدة
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* قوائم الأسعار */}
          <div className="lg:col-span-1 space-y-2">
            <h3 className="font-semibold text-sm text-muted-foreground mb-3">القوائم المتاحة</h3>
            {(lists ?? []).map((list: any) => (
              <Card
                key={list.id}
                className={`cursor-pointer transition-all hover:shadow-md ${selectedList === list.id ? "ring-2 ring-primary" : ""}`}
                onClick={() => setSelectedList(list.id)}
              >
                <CardContent className="p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm">{list.nameAr}</p>
                      <p className="text-xs text-muted-foreground">{list.nameEn}</p>
                    </div>
                    {list.isDefault && <Star className="h-4 w-4 text-amber-500 fill-amber-500" />}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* أسعار الأصناف */}
          <div className="lg:col-span-3">
            {selectedList ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Tag className="h-5 w-5" />
                    أسعار {selectedListData?.nameAr}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="text-right py-2 px-3">الصنف</th>
                          <th className="text-right py-2 px-3">SKU</th>
                          <th className="text-right py-2 px-3">السعر الافتراضي</th>
                          <th className="text-right py-2 px-3">السعر في القائمة</th>
                          <th className="text-right py-2 px-3">إجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.slice(0, 50).map((prod: any) => {
                          const listPrice = existingPrices.get(prod.id);
                          const isEditing = editingPrice?.productId === prod.id;
                          return (
                            <tr key={prod.id} className="border-b hover:bg-muted/50">
                              <td className="py-2 px-3 font-medium">{prod.nameAr}</td>
                              <td className="py-2 px-3 text-muted-foreground">{prod.sku}</td>
                              <td className="py-2 px-3">{Number(prod.defaultPrice ?? prod.retailPrice ?? 0).toLocaleString("ar-SA")} ر.س</td>
                              <td className="py-2 px-3">
                                {isEditing ? (
                                  <Input
                                    type="number"
                                    step="0.01"
                                    value={editingPrice?.price ?? ""}
                                    onChange={e => setEditingPrice({ productId: prod.id, price: e.target.value })}
                                    className="w-28 h-7 text-sm"
                                    autoFocus
                                  />
                                ) : listPrice ? (
                                  <span className="font-medium text-green-600">{Number(listPrice).toLocaleString("ar-SA")} ر.س</span>
                                ) : (
                                  <span className="text-muted-foreground text-xs">غير محدد</span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                {isEditing ? (
                                  <div className="flex gap-1">
                                    <Button
                                      size="sm"
                                      variant="default"
                                      className="h-7 px-2"
                                      onClick={() => editingPrice && setPriceMutation.mutate({
                                        priceListId: selectedList,
                                        productId: prod.id,
                                        price: Number(editingPrice.price),
                                      })}
                                    >
                                      <Save className="h-3 w-3" />
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditingPrice(null)}>✕</Button>
                                  </div>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2"
                                    onClick={() => setEditingPrice({ productId: prod.id, price: String(listPrice != null ? listPrice : (prod.defaultPrice ?? prod.retailPrice ?? 0)) })}
                                  >
                                    <Edit2 className="h-3 w-3" />
                                  </Button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="flex items-center justify-center h-64 text-muted-foreground">
                <div className="text-center">
                  <Tag className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>اختر قائمة أسعار لعرض وتعديل الأسعار</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* نافذة إضافة قائمة */}
        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent className="max-w-md" dir="rtl">
            <DialogHeader>
              <DialogTitle>إنشاء قائمة أسعار جديدة</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label>الاسم بالعربية *</Label>
                <Input {...register("nameAr", { required: true })} placeholder="مثال: سعر الجملة" className="text-right" />
              </div>
              <div>
                <Label>الاسم بالإنجليزية</Label>
                <Input {...register("nameEn")} placeholder="e.g. Wholesale Price" />
              </div>
              <div>
                <Label>الوصف</Label>
                <Input {...register("description")} placeholder="وصف اختياري" className="text-right" />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setShowAdd(false)}>إلغاء</Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "جاري الحفظ..." : "إنشاء"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ERPLayout>
  );
}
