import { readFileSync, writeFileSync } from 'fs';

const filePath = 'client/src/pages/Products.tsx';
let content = readFileSync(filePath, 'utf8');

// ── 1) Replace UOMManager state declarations to add pricing fields ──────────
const oldState = `  const [unitName, setUnitName] = useState("");
  const [convRatio, setConvRatio] = useState(1);
  const [uomBarcode, setUomBarcode] = useState("");
  const [isDefaultSales, setIsDefaultSales] = useState(false);
  const [isDefaultPurchase, setIsDefaultPurchase] = useState(false);`;

const newState = `  const [unitName, setUnitName] = useState("");
  const [convRatio, setConvRatio] = useState(1);
  const [uomBarcode, setUomBarcode] = useState("");
  const [isDefaultSales, setIsDefaultSales] = useState(false);
  const [isDefaultPurchase, setIsDefaultPurchase] = useState(false);
  const [newRetailPrice, setNewRetailPrice] = useState(0);
  const [newWholesalePrice, setNewWholesalePrice] = useState(0);
  const [newMinPrice, setNewMinPrice] = useState(0);
  // Inline price editing
  const [editingUnitId, setEditingUnitId] = useState<number | null>(null);
  const [editRetail, setEditRetail] = useState(0);
  const [editWholesale, setEditWholesale] = useState(0);
  const [editMinPrice, setEditMinPrice] = useState(0);
  const [editPriceReason, setEditPriceReason] = useState("");`;

if (content.includes(oldState)) {
  content = content.replace(oldState, newState);
  console.log('✓ UOMManager state updated');
} else {
  console.error('✗ UOMManager state not found');
}

// ── 2) Replace addUnit form pricing section (after barcode field) ───────────
const oldBarcodeSection = `            <div>
              <Label className="text-xs">باركود الوحدة (اختياري)</Label>
              <Input value={uomBarcode} onChange={e => setUomBarcode(e.target.value)} placeholder="باركود خاص" className="mt-1 h-8 text-sm" dir="ltr" />
            </div>
            <div className="flex items-center gap-4">`;

const newBarcodeSection = `            <div>
              <Label className="text-xs">باركود الوحدة (اختياري)</Label>
              <Input value={uomBarcode} onChange={e => setUomBarcode(e.target.value)} placeholder="باركود خاص" className="mt-1 h-8 text-sm" dir="ltr" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs text-orange-600">سعر التجزئة</Label>
                <Input type="number" min="0" step="0.01" value={newRetailPrice || ""} onChange={e => setNewRetailPrice(Number(e.target.value))} className="mt-1 h-8 text-sm font-mono" placeholder="0.00" />
              </div>
              <div>
                <Label className="text-xs text-blue-600">سعر الجملة</Label>
                <Input type="number" min="0" step="0.01" value={newWholesalePrice || ""} onChange={e => setNewWholesalePrice(Number(e.target.value))} className="mt-1 h-8 text-sm font-mono" placeholder="0.00" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">الحد الأدنى</Label>
                <Input type="number" min="0" step="0.01" value={newMinPrice || ""} onChange={e => setNewMinPrice(Number(e.target.value))} className="mt-1 h-8 text-sm font-mono" placeholder="0.00" />
              </div>
            </div>
            <div className="flex items-center gap-4">`;

if (content.includes(oldBarcodeSection)) {
  content = content.replace(oldBarcodeSection, newBarcodeSection);
  console.log('✓ addUnit form pricing section added');
} else {
  console.error('✗ addUnit form barcode section not found');
}

// ── 3) Replace addUnit mutate call to include pricing ───────────────────────
const oldMutate = `onClick={() => addUOM.mutate({ productId, unitName, conversionRatio: convRatio, barcode: uomBarcode || undefined, isDefaultSales, isDefaultPurchase })}`;
const newMutate = `onClick={() => addUOM.mutate({ productId, unitName, conversionRatio: convRatio, barcode: uomBarcode || undefined, isDefaultSales, isDefaultPurchase, retailPrice: newRetailPrice, wholesalePrice: newWholesalePrice, minPrice: newMinPrice })}`;

if (content.includes(oldMutate)) {
  content = content.replace(oldMutate, newMutate);
  console.log('✓ addUnit mutate call updated');
} else {
  console.error('✗ addUnit mutate call not found');
}

// ── 4) Replace table headers to add pricing columns ─────────────────────────
const oldHeaders = `              <TableHead className="text-right text-xs">الوحدة</TableHead>
              <TableHead className="text-right text-xs">نسبة التحويل</TableHead>
              <TableHead className="text-right text-xs">الباركود</TableHead>
              <TableHead className="text-right text-xs">بيع</TableHead>
              <TableHead className="text-right text-xs">شراء</TableHead>
              <TableHead className="text-right text-xs">الحالة</TableHead>`;

const newHeaders = `              <TableHead className="text-right text-xs">الوحدة</TableHead>
              <TableHead className="text-right text-xs">نسبة التحويل</TableHead>
              <TableHead className="text-right text-xs">الباركود</TableHead>
              <TableHead className="text-right text-xs text-orange-600">سعر التجزئة</TableHead>
              <TableHead className="text-right text-xs text-blue-600">سعر الجملة</TableHead>
              <TableHead className="text-right text-xs">الحد الأدنى</TableHead>
              <TableHead className="text-right text-xs">بيع</TableHead>
              <TableHead className="text-right text-xs">شراء</TableHead>
              <TableHead className="text-right text-xs">إجراء</TableHead>`;

if (content.includes(oldHeaders)) {
  content = content.replace(oldHeaders, newHeaders);
  console.log('✓ table headers updated');
} else {
  console.error('✗ table headers not found');
}

// ── 5) Replace table row to add pricing cells + inline edit ─────────────────
const oldRow = `              <TableRow key={u.id} className={cn("text-sm", !u.isActive && "opacity-50")}>
                <TableCell className="font-medium">{u.unitName} {u.isBaseUnit && <Badge variant="secondary" className="text-xs mr-1">أساسية</Badge>}</TableCell>
                <TableCell className="font-mono">{u.conversionRatio}</TableCell>
                <TableCell className="font-mono text-xs">{u.barcode || "—"}</TableCell>
                <TableCell>{u.isDefaultSales ? <Check className="w-4 h-4 text-green-600" /> : "—"}</TableCell>
                <TableCell>{u.isDefaultPurchase ? <Check className="w-4 h-4 text-blue-600" /> : "—"}</TableCell>
                <TableCell>
                  {!u.isBaseUnit && (
                    <Button size="sm" variant="ghost" className="h-6 text-xs"
                      onClick={() => toggleUOM.mutate({ id: u.id, isActive: !u.isActive, unitName: u.unitName, conversionRatio: u.conversionRatio })}>
                      {u.isActive ? "تعطيل" : "تفعيل"}
                    </Button>
                  )}
                </TableCell>
              </TableRow>`;

const newRow = `              <TableRow key={u.id} className={cn("text-sm", !u.isActive && "opacity-50")}>
                <TableCell className="font-medium">{u.unitName} {u.isBaseUnit && <Badge variant="secondary" className="text-xs mr-1">أساسية</Badge>}</TableCell>
                <TableCell className="font-mono">{u.conversionRatio}</TableCell>
                <TableCell className="font-mono text-xs">{u.barcode || "—"}</TableCell>
                {/* Pricing cells - inline editable */}
                {editingUnitId === u.id ? (
                  <>
                    <TableCell><Input type="number" min="0" step="0.01" value={editRetail} onChange={e => setEditRetail(Number(e.target.value))} className="h-7 text-xs w-24 font-mono" /></TableCell>
                    <TableCell><Input type="number" min="0" step="0.01" value={editWholesale} onChange={e => setEditWholesale(Number(e.target.value))} className="h-7 text-xs w-24 font-mono" /></TableCell>
                    <TableCell><Input type="number" min="0" step="0.01" value={editMinPrice} onChange={e => setEditMinPrice(Number(e.target.value))} className="h-7 text-xs w-24 font-mono" /></TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className="font-mono text-orange-600">{u.retailPrice > 0 ? u.retailPrice.toFixed(2) : "—"}</TableCell>
                    <TableCell className="font-mono text-blue-600">{u.wholesalePrice > 0 ? u.wholesalePrice.toFixed(2) : "—"}</TableCell>
                    <TableCell className="font-mono text-muted-foreground text-xs">{u.minPrice > 0 ? u.minPrice.toFixed(2) : "—"}</TableCell>
                  </>
                )}
                <TableCell>{u.isDefaultSales ? <Check className="w-4 h-4 text-green-600" /> : "—"}</TableCell>
                <TableCell>{u.isDefaultPurchase ? <Check className="w-4 h-4 text-blue-600" /> : "—"}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    {editingUnitId === u.id ? (
                      <>
                        <Button size="sm" variant="default" className="h-6 text-xs px-2"
                          disabled={toggleUOM.isPending}
                          onClick={() => {
                            toggleUOM.mutate({
                              id: u.id, retailPrice: editRetail, wholesalePrice: editWholesale, minPrice: editMinPrice,
                              priceChangeReason: editPriceReason || undefined,
                            }, { onSuccess: () => { setEditingUnitId(null); setEditPriceReason(""); refetch(); } });
                          }}>حفظ</Button>
                        <Button size="sm" variant="ghost" className="h-6 text-xs px-2"
                          onClick={() => setEditingUnitId(null)}>إلغاء</Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="ghost" className="h-6 text-xs px-2"
                          onClick={() => { setEditingUnitId(u.id); setEditRetail(u.retailPrice); setEditWholesale(u.wholesalePrice); setEditMinPrice(u.minPrice); }}>
                          تعديل
                        </Button>
                        {!u.isBaseUnit && (
                          <Button size="sm" variant="ghost" className="h-6 text-xs px-2"
                            onClick={() => toggleUOM.mutate({ id: u.id, isActive: !u.isActive })}>
                            {u.isActive ? "تعطيل" : "تفعيل"}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>`;

if (content.includes(oldRow)) {
  content = content.replace(oldRow, newRow);
  console.log('✓ table row updated with pricing cells');
} else {
  console.error('✗ table row not found');
}

writeFileSync(filePath, content, 'utf8');
console.log('Done: UOMManager updated with per-unit pricing');
