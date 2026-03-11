import { readFileSync, writeFileSync } from 'fs';

const filePath = 'server/routers/sales.ts';
let content = readFileSync(filePath, 'utf8');

// Find the procedure and replace it
const startMarker = '  getProductUnitsForSale: protectedProcedure';
const endMarker = '  // Get current stock for a product in a warehouse';

const startIdx = content.indexOf(startMarker);
const endIdx = content.indexOf(endMarker);

if (startIdx === -1 || endIdx === -1) {
  console.error('Markers not found', { startIdx, endIdx });
  process.exit(1);
}

const newProcedure = `  getProductUnitsForSale: protectedProcedure
    .input(z.object({ productId: z.number(), customerType: z.enum(['retail','wholesale']).optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const [rows] = await db.execute(sql\`
        SELECT pu.id, pu.unit_name as unitName, pu.conversion_ratio as conversionRatio,
               pu.barcode, pu.is_base_unit as isBaseUnit, pu.is_default_sales as isDefaultSales,
               pu.retail_price as retailPrice, pu.wholesale_price as wholesalePrice,
               pu.distributor_price as distributorPrice, pu.min_price as minPrice,
               p.costPrice
        FROM product_units pu
        JOIN products p ON pu.product_id = p.id
        WHERE pu.product_id = \${input.productId} AND pu.is_active = 1
        ORDER BY pu.conversion_ratio ASC
      \`);
      const customerType = input.customerType ?? 'retail';
      return (rows as unknown as any[]).map(r => {
        const retailP = Number(r.retailPrice);
        const wholesaleP = Number(r.wholesalePrice);
        const convRatio = Number(r.conversionRatio);
        // Suggested price based on customer type (stored per unit, not calculated)
        const suggestedPrice = customerType === 'wholesale' ? wholesaleP : retailP;
        // Cost: base unit cost x conversion ratio (inventory always in base units)
        const costPrice = Number(r.costPrice) * convRatio;
        return {
          id: r.id,
          unitName: r.unitName,
          barcode: r.barcode ?? null,
          conversionRatio: convRatio,
          isBaseUnit: Boolean(r.isBaseUnit),
          isDefaultSales: Boolean(r.isDefaultSales),
          retailPrice: retailP,
          wholesalePrice: wholesaleP,
          distributorPrice: Number(r.distributorPrice),
          minPrice: Number(r.minPrice),
          suggestedPrice,
          costPrice,
        };
      });
    }),
  `;

const before = content.substring(0, startIdx);
const after = content.substring(endIdx);
const newContent = before + newProcedure + after;

writeFileSync(filePath, newContent, 'utf8');
console.log('SUCCESS: getProductUnitsForSale updated with per-unit retail/wholesale pricing');
