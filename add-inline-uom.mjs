import { readFileSync, writeFileSync } from 'fs';

const filePath = 'client/src/pages/Products.tsx';
let content = readFileSync(filePath, 'utf8');

// ── 1) Add InlineUOMRow type and state in ProductForm ──────────────────────
// Find the ProductForm component state declarations
const oldFormState = `  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<ProductFormData>({`;

const newFormState = `  // ── Inline UOM rows (for new product creation) ──────────────────────────
  interface InlineUOMRow {
    _id: string;
    unitName: string;
    conversionRatio: number;
    barcode: string;
    retailPrice: number;
    wholesalePrice: number;
    minPrice: number;
    isDefaultSales: boolean;
    isDefaultPurchase: boolean;
  }
  const [inlineUOMRows, setInlineUOMRows] = useState<InlineUOMRow[]>([]);
  const addInlineUOMRow = () => setInlineUOMRows(prev => [...prev, {
    _id: Math.random().toString(36).slice(2),
    unitName: "", conversionRatio: 1, barcode: "",
    retailPrice: 0, wholesalePrice: 0, minPrice: 0,
    isDefaultSales: false, isDefaultPurchase: false,
  }]);
  const updateInlineUOMRow = (id: string, patch: Partial<InlineUOMRow>) =>
    setInlineUOMRows(prev => prev.map(r => r._id === id ? { ...r, ...patch } : r));
  const removeInlineUOMRow = (id: string) =>
    setInlineUOMRows(prev => prev.filter(r => r._id !== id));

  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<ProductFormData>({`;

if (content.includes(oldFormState)) {
  content = content.replace(oldFormState, newFormState);
  console.log('✓ InlineUOMRow state added');
} else {
  console.error('✗ ProductForm state not found');
}

// ── 2) After product creation, save inline UOM rows ───────────────────────
// Find the createMutation onSuccess
const oldCreateSuccess = `  const createMutation = trpc.products.create.useMutation({
    onSuccess: (data) => {
      toast.success(editingId ? "تم تحديث الصنف" : "تم إضافة الصنف بنجاح");
      if (saveAndNew) {
        reset({ taxRate: 15, minStock: 0, trackInventory: true, costPrice: 0, retailPrice: 0, itemType: "stock", baseUnitName: "قطعة", pricingMode: "fixed", vatType: "STANDARD_15", allowBelowCost: false, maxDiscountPercent: 100, isActive: true });
        setSaveAndNew(false);
      } else {
        onSaved(data.id);
      }
    },`;

const newCreateSuccess = `  const addUnitMutation = trpc.products.addUnit.useMutation();
  const createMutation = trpc.products.create.useMutation({
    onSuccess: async (data) => {
      // Save inline UOM rows after product creation
      if (inlineUOMRows.length > 0) {
        for (const row of inlineUOMRows) {
          if (row.unitName.trim()) {
            try {
              await addUnitMutation.mutateAsync({
                productId: data.id,
                unitName: row.unitName,
                conversionRatio: row.conversionRatio,
                barcode: row.barcode || undefined,
                isDefaultSales: row.isDefaultSales,
                isDefaultPurchase: row.isDefaultPurchase,
                retailPrice: row.retailPrice,
                wholesalePrice: row.wholesalePrice,
                minPrice: row.minPrice,
              });
            } catch (e: any) {
              toast.error(\`خطأ في حفظ وحدة "\${row.unitName}": \${e.message}\`);
            }
          }
        }
        setInlineUOMRows([]);
      }
      toast.success(editingId ? "تم تحديث الصنف" : "تم إضافة الصنف بنجاح");
      if (saveAndNew) {
        reset({ taxRate: 15, minStock: 0, trackInventory: true, costPrice: 0, retailPrice: 0, itemType: "stock", baseUnitName: "قطعة", pricingMode: "fixed", vatType: "STANDARD_15", allowBelowCost: false, maxDiscountPercent: 100, isActive: true });
        setSaveAndNew(false);
      } else {
        onSaved(data.id);
      }
    },`;

if (content.includes(oldCreateSuccess)) {
  content = content.replace(oldCreateSuccess, newCreateSuccess);
  console.log('✓ createMutation onSuccess updated to save inline UOM rows');
} else {
  console.error('✗ createMutation onSuccess not found');
}

// ── 3) Add InlineUOMEditor section in the form (for new items, stock type) ─
// Place it right before the UOM section that shows for editingId
const oldUOMSection = `      {/* ── SECTION C: UOM (stock edit only) ── */}
      {editingId && itemType === "stock" && (`;

const newUOMSection = `      {/* ── SECTION C: UOM (inline for new items, managed for existing) ── */}
      {!editingId && itemType === "stock" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b pb-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              ج — وحدات القياس الفرعية
              <span className="text-xs font-normal text-muted-foreground">(اختياري — يمكن إضافتها بعد الحفظ)</span>
            </h3>
            <Button type="button" size="sm" variant="outline" className="gap-1 h-7 text-xs"
              onClick={addInlineUOMRow}>
              <Plus className="w-3 h-3" />إضافة وحدة
            </Button>
          </div>
          {inlineUOMRows.length === 0 ? (
            <div className="text-center py-4 text-xs text-muted-foreground border border-dashed rounded-lg">
              <Layers className="w-6 h-6 mx-auto mb-1 opacity-30" />
              الوحدة الأساسية: <strong>{watch("baseUnitName") || "قطعة"}</strong> (نسبة = 1)
              <br />اضغط "إضافة وحدة" لإضافة وحدات فرعية (كرتون، علبة، إلخ)
            </div>
          ) : (
            <div className="space-y-2">
              {/* Header */}
              <div className="grid grid-cols-[1fr_80px_120px_100px_100px_80px_auto] gap-1 text-xs text-muted-foreground px-1">
                <span>اسم الوحدة *</span>
                <span>نسبة التحويل</span>
                <span>باركود</span>
                <span className="text-orange-600">سعر التجزئة</span>
                <span className="text-blue-600">سعر الجملة</span>
                <span>الحد الأدنى</span>
                <span></span>
              </div>
              {inlineUOMRows.map(row => (
                <div key={row._id} className="grid grid-cols-[1fr_80px_120px_100px_100px_80px_auto] gap-1 items-center">
                  <Input
                    value={row.unitName}
                    onChange={e => updateInlineUOMRow(row._id, { unitName: e.target.value })}
                    placeholder="مثال: كرتون"
                    className="h-8 text-sm"
                  />
                  <Input
                    type="number" min="1" step="1"
                    value={row.conversionRatio}
                    onChange={e => updateInlineUOMRow(row._id, { conversionRatio: Number(e.target.value) })}
                    className="h-8 text-sm font-mono"
                    title={\`1 \${row.unitName || "وحدة"} = \${row.conversionRatio} \${watch("baseUnitName") || "قطعة"}\`}
                  />
                  <Input
                    value={row.barcode}
                    onChange={e => updateInlineUOMRow(row._id, { barcode: e.target.value })}
                    placeholder="باركود"
                    className="h-8 text-xs font-mono"
                    dir="ltr"
                  />
                  <Input
                    type="number" min="0" step="0.01"
                    value={row.retailPrice || ""}
                    onChange={e => updateInlineUOMRow(row._id, { retailPrice: Number(e.target.value) })}
                    placeholder="0.00"
                    className="h-8 text-sm font-mono"
                  />
                  <Input
                    type="number" min="0" step="0.01"
                    value={row.wholesalePrice || ""}
                    onChange={e => updateInlineUOMRow(row._id, { wholesalePrice: Number(e.target.value) })}
                    placeholder="0.00"
                    className="h-8 text-sm font-mono"
                  />
                  <Input
                    type="number" min="0" step="0.01"
                    value={row.minPrice || ""}
                    onChange={e => updateInlineUOMRow(row._id, { minPrice: Number(e.target.value) })}
                    placeholder="0.00"
                    className="h-8 text-sm font-mono"
                  />
                  <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                    onClick={() => removeInlineUOMRow(row._id)}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex gap-4 pt-1">
                {inlineUOMRows.map(row => row.unitName.trim() && (
                  <label key={row._id} className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input type="checkbox" checked={row.isDefaultSales}
                      onChange={e => updateInlineUOMRow(row._id, { isDefaultSales: e.target.checked })}
                      className="rounded" />
                    {row.unitName}: وحدة بيع افتراضية
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-green-600" />
                جميع الحركات تُخزَّن بالوحدة الأساسية ({watch("baseUnitName") || "قطعة"})
              </p>
            </div>
          )}
        </div>
      )}
      {/* ── SECTION C: UOM (stock edit only) ── */}
      {editingId && itemType === "stock" && (`;

if (content.includes(oldUOMSection)) {
  content = content.replace(oldUOMSection, newUOMSection);
  console.log('✓ InlineUOMEditor section added before existing UOM section');
} else {
  console.error('✗ UOM section marker not found');
}

writeFileSync(filePath, content, 'utf8');
console.log('Done: InlineUOMEditor added to new product form');
