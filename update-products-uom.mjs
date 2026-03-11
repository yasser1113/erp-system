import { readFileSync, writeFileSync } from 'fs';

const filePath = 'server/routers/products.ts';
let content = readFileSync(filePath, 'utf8');

// ── 1) Update getUnits to return pricing fields ──────────────────────────────
const oldGetUnitsMap = `      return ((rows as unknown) as any[]).map((u: any) => ({
        id: u.id,
        productId: u.product_id,
        unitName: u.unit_name,
        conversionRatio: Number(u.conversion_ratio),
        barcode: u.barcode,
        isBaseUnit: Boolean(u.is_base_unit),
        isDefaultSales: Boolean(u.is_default_sales),
        isDefaultPurchase: Boolean(u.is_default_purchase),
        isActive: Boolean(u.is_active),
      }));`;

const newGetUnitsMap = `      return ((rows as unknown) as any[]).map((u: any) => ({
        id: u.id,
        productId: u.product_id,
        unitName: u.unit_name,
        conversionRatio: Number(u.conversion_ratio),
        barcode: u.barcode,
        isBaseUnit: Boolean(u.is_base_unit),
        isDefaultSales: Boolean(u.is_default_sales),
        isDefaultPurchase: Boolean(u.is_default_purchase),
        isActive: Boolean(u.is_active),
        retailPrice: Number(u.retail_price ?? 0),
        wholesalePrice: Number(u.wholesale_price ?? 0),
        distributorPrice: Number(u.distributor_price ?? 0),
        minPrice: Number(u.min_price ?? 0),
      }));`;

if (content.includes(oldGetUnitsMap)) {
  content = content.replace(oldGetUnitsMap, newGetUnitsMap);
  console.log('✓ getUnits map updated');
} else {
  console.error('✗ getUnits map not found');
}

// ── 2) Update addUnit input schema to include pricing fields ─────────────────
const oldAddUnitInput = `  addUnit: protectedProcedure
    .input(z.object({
      productId: z.number(),
      unitName: z.string().min(1),
      conversionRatio: z.number().int().min(1),
      barcode: z.string().optional(),
      isDefaultSales: z.boolean().default(false),
      isDefaultPurchase: z.boolean().default(false),
    }))`;

const newAddUnitInput = `  addUnit: protectedProcedure
    .input(z.object({
      productId: z.number(),
      unitName: z.string().min(1),
      conversionRatio: z.number().positive(),
      barcode: z.string().optional(),
      isDefaultSales: z.boolean().default(false),
      isDefaultPurchase: z.boolean().default(false),
      retailPrice: z.number().nonnegative().default(0),
      wholesalePrice: z.number().nonnegative().default(0),
      distributorPrice: z.number().nonnegative().default(0),
      minPrice: z.number().nonnegative().default(0),
    }))`;

if (content.includes(oldAddUnitInput)) {
  content = content.replace(oldAddUnitInput, newAddUnitInput);
  console.log('✓ addUnit input schema updated');
} else {
  console.error('✗ addUnit input schema not found');
}

// ── 3) Update addUnit INSERT to include pricing columns ─────────────────────
const oldInsert = `      await db.execute(sql\`
        INSERT INTO product_units (product_id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase)
        VALUES (\${input.productId}, \${input.unitName}, \${input.conversionRatio}, \${input.barcode ?? null}, 0, \${input.isDefaultSales ? 1 : 0}, \${input.isDefaultPurchase ? 1 : 0})
      \`);
      return { success: true };
    }),
  // ─── UPDATE UNIT`;

const newInsert = `      await db.execute(sql\`
        INSERT INTO product_units (product_id, unit_name, conversion_ratio, barcode, is_base_unit, is_default_sales, is_default_purchase,
          retail_price, wholesale_price, distributor_price, min_price)
        VALUES (\${input.productId}, \${input.unitName}, \${input.conversionRatio}, \${input.barcode ?? null}, 0,
          \${input.isDefaultSales ? 1 : 0}, \${input.isDefaultPurchase ? 1 : 0},
          \${input.retailPrice}, \${input.wholesalePrice}, \${input.distributorPrice}, \${input.minPrice})
      \`);
      return { success: true };
    }),
  // ─── UPDATE UNIT`;

if (content.includes(oldInsert)) {
  content = content.replace(oldInsert, newInsert);
  console.log('✓ addUnit INSERT updated');
} else {
  console.error('✗ addUnit INSERT not found');
}

// ── 4) Update updateUnit input schema to include pricing fields ──────────────
const oldUpdateInput = `  updateUnit: protectedProcedure
    .input(z.object({
      id: z.number(),
      unitName: z.string().min(1).optional(),
      conversionRatio: z.number().int().min(1).optional(),
      barcode: z.string().optional().nullable(),
      isDefaultSales: z.boolean().optional(),
      isDefaultPurchase: z.boolean().optional(),
      isActive: z.boolean().optional(),
    }))`;

const newUpdateInput = `  updateUnit: protectedProcedure
    .input(z.object({
      id: z.number(),
      unitName: z.string().min(1).optional(),
      conversionRatio: z.number().positive().optional(),
      barcode: z.string().optional().nullable(),
      isDefaultSales: z.boolean().optional(),
      isDefaultPurchase: z.boolean().optional(),
      isActive: z.boolean().optional(),
      retailPrice: z.number().nonnegative().optional(),
      wholesalePrice: z.number().nonnegative().optional(),
      distributorPrice: z.number().nonnegative().optional(),
      minPrice: z.number().nonnegative().optional(),
      priceChangeReason: z.string().optional(),
    }))`;

if (content.includes(oldUpdateInput)) {
  content = content.replace(oldUpdateInput, newUpdateInput);
  console.log('✓ updateUnit input schema updated');
} else {
  console.error('✗ updateUnit input schema not found');
}

// ── 5) Update updateUnit sets builder to include pricing fields + audit log ──
const oldSets = `      const sets: string[] = [];
      if (input.unitName !== undefined) sets.push(\`unit_name = '\${input.unitName.replace(/'/g, "''")}'\`);
      if (input.conversionRatio !== undefined) sets.push(\`conversion_ratio = \${input.conversionRatio}\`);
      if (input.barcode !== undefined) sets.push(\`barcode = \${input.barcode ? \`'\${input.barcode}'\` : 'NULL'}\`);
      if (input.isDefaultSales !== undefined) sets.push(\`is_default_sales = \${input.isDefaultSales ? 1 : 0}\`);
      if (input.isDefaultPurchase !== undefined) sets.push(\`is_default_purchase = \${input.isDefaultPurchase ? 1 : 0}\`);
      if (sets.length > 0) {
        await db.execute(sql\`UPDATE product_units SET \${sql.raw(sets.join(', '))} WHERE id = \${input.id}\`);
      }
      return { success: true };
    }),`;

const newSets = `      const sets: string[] = [];
      if (input.unitName !== undefined) sets.push(\`unit_name = '\${input.unitName.replace(/'/g, "''")}'\`);
      if (input.conversionRatio !== undefined) sets.push(\`conversion_ratio = \${input.conversionRatio}\`);
      if (input.barcode !== undefined) sets.push(\`barcode = \${input.barcode ? \`'\${input.barcode}'\` : 'NULL'}\`);
      if (input.isDefaultSales !== undefined) sets.push(\`is_default_sales = \${input.isDefaultSales ? 1 : 0}\`);
      if (input.isDefaultPurchase !== undefined) sets.push(\`is_default_purchase = \${input.isDefaultPurchase ? 1 : 0}\`);
      // Pricing fields with audit log
      const priceFields: Array<{field: string; col: string; val: number | undefined}> = [
        { field: 'retailPrice', col: 'retail_price', val: input.retailPrice },
        { field: 'wholesalePrice', col: 'wholesale_price', val: input.wholesalePrice },
        { field: 'distributorPrice', col: 'distributor_price', val: input.distributorPrice },
        { field: 'minPrice', col: 'min_price', val: input.minPrice },
      ];
      for (const pf of priceFields) {
        if (pf.val !== undefined) {
          const oldVal = Number(unit[pf.col] ?? 0);
          if (oldVal !== pf.val) {
            sets.push(\`\${pf.col} = \${pf.val}\`);
            // Write price audit log
            await db.execute(sql\`
              INSERT INTO product_unit_price_log (product_unit_id, product_id, unit_name, field_changed, old_value, new_value, reason)
              VALUES (\${input.id}, \${unit.product_id}, \${unit.unit_name}, \${pf.col}, \${oldVal}, \${pf.val}, \${input.priceChangeReason ?? null})
            \`);
          }
        }
      }
      if (sets.length > 0) {
        await db.execute(sql\`UPDATE product_units SET \${sql.raw(sets.join(', '))} WHERE id = \${input.id}\`);
      }
      return { success: true };
    }),`;

if (content.includes(oldSets)) {
  content = content.replace(oldSets, newSets);
  console.log('✓ updateUnit sets builder updated with pricing + audit log');
} else {
  console.error('✗ updateUnit sets builder not found');
}

writeFileSync(filePath, content, 'utf8');
console.log('Done: products.ts updated for Multi-UOM pricing');
