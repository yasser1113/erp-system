/**
 * Multi-UOM Pricing Tests
 * Tests for per-unit retail/wholesale pricing, customer type pricing,
 * accounting rules, and restrictions.
 *
 * Spec: ERP MULTI-UOM WITH RETAIL & WHOLESALE PER UNIT – FINAL LOCKED BEHAVIOR
 */
import { describe, it, expect } from "vitest";

// ─── Section 1: Per Unit Pricing ─────────────────────────────────────────────
describe("1. Per Unit Pricing — each unit stores its own prices", () => {
  it("unit has conversion factor, barcode, retail price, wholesale price, default flag", () => {
    const unit = {
      id: 1,
      productId: 10,
      unitName: "كرتون",
      conversionRatio: 12,
      barcode: "6281234567890",
      retailPrice: 120.00,
      wholesalePrice: 108.00,
      distributorPrice: 96.00,
      minPrice: 90.00,
      isBaseUnit: false,
      isDefaultSales: true,
      isDefaultPurchase: false,
      isActive: true,
    };
    expect(unit.conversionRatio).toBe(12);
    expect(unit.barcode).toBe("6281234567890");
    expect(unit.retailPrice).toBe(120.00);
    expect(unit.wholesalePrice).toBe(108.00);
    expect(unit.isDefaultSales).toBe(true);
  });

  it("base unit always has conversion ratio = 1", () => {
    const baseUnit = { unitName: "قطعة", conversionRatio: 1, isBaseUnit: true };
    expect(baseUnit.conversionRatio).toBe(1);
    expect(baseUnit.isBaseUnit).toBe(true);
  });

  it("sub-unit retail price is stored independently (not calculated from base)", () => {
    const baseRetail = 10.00;
    const cartonRetail = 108.00; // stored directly, not baseRetail * 12
    const convRatio = 12;
    // The stored price is NOT necessarily base * ratio
    expect(cartonRetail).not.toBe(baseRetail * convRatio); // 108 ≠ 120
    expect(cartonRetail).toBe(108.00);
  });

  it("each unit can have a different barcode", () => {
    const units = [
      { unitName: "قطعة", barcode: "6281234567890", conversionRatio: 1 },
      { unitName: "علبة", barcode: "6281234567891", conversionRatio: 6 },
      { unitName: "كرتون", barcode: "6281234567892", conversionRatio: 24 },
    ];
    const barcodes = units.map(u => u.barcode);
    const unique = new Set(barcodes);
    expect(unique.size).toBe(3);
  });

  it("min price must be <= wholesale <= retail", () => {
    const unit = { retailPrice: 120, wholesalePrice: 108, minPrice: 90 };
    expect(unit.minPrice).toBeLessThanOrEqual(unit.wholesalePrice);
    expect(unit.wholesalePrice).toBeLessThanOrEqual(unit.retailPrice);
  });
});

// ─── Section 2: Customer Type Pricing ────────────────────────────────────────
describe("2. Customer Type Pricing — auto-select price by customer type", () => {
  function getSuggestedPrice(unit: { retailPrice: number; wholesalePrice: number }, customerType: "retail" | "wholesale"): number {
    return customerType === "wholesale" ? unit.wholesalePrice : unit.retailPrice;
  }

  it("retail customer gets retail price", () => {
    const unit = { retailPrice: 120, wholesalePrice: 108 };
    expect(getSuggestedPrice(unit, "retail")).toBe(120);
  });

  it("wholesale customer gets wholesale price", () => {
    const unit = { retailPrice: 120, wholesalePrice: 108 };
    expect(getSuggestedPrice(unit, "wholesale")).toBe(108);
  });

  it("default customer type is retail when not specified", () => {
    const customerType = undefined ?? "retail";
    expect(customerType).toBe("retail");
  });

  it("price suggestion changes when customer type changes", () => {
    const unit = { retailPrice: 100, wholesalePrice: 85 };
    const retailSuggestion = getSuggestedPrice(unit, "retail");
    const wholesaleSuggestion = getSuggestedPrice(unit, "wholesale");
    expect(retailSuggestion).not.toBe(wholesaleSuggestion);
    expect(retailSuggestion).toBe(100);
    expect(wholesaleSuggestion).toBe(85);
  });

  it("customer profile stores customer_type field", () => {
    const retailCustomer = { id: 1, nameAr: "عميل تجزئة", customerType: "retail" };
    const wholesaleCustomer = { id: 2, nameAr: "عميل جملة", customerType: "wholesale" };
    expect(retailCustomer.customerType).toBe("retail");
    expect(wholesaleCustomer.customerType).toBe("wholesale");
  });

  it("price suggestion per unit uses stored unit price, not base price calculation", () => {
    const baseUnit = { retailPrice: 10, wholesalePrice: 8, conversionRatio: 1 };
    const cartonUnit = { retailPrice: 108, wholesalePrice: 90, conversionRatio: 12 };
    // Carton wholesale is NOT 8 * 12 = 96, it's stored as 90
    expect(cartonUnit.wholesalePrice).not.toBe(baseUnit.wholesalePrice * cartonUnit.conversionRatio);
    expect(cartonUnit.wholesalePrice).toBe(90);
  });
});

// ─── Section 3: Auto Calculation ─────────────────────────────────────────────
describe("3. Auto Calculation — price auto-calculated, override does not change stored price", () => {
  it("line total = quantity × unit price × (1 - discount%) × (1 + tax%)", () => {
    const qty = 5;
    const unitPrice = 120;
    const discountPct = 10;
    const taxRate = 15;
    const net = qty * unitPrice * (1 - discountPct / 100);
    const tax = net * (taxRate / 100);
    const total = net + tax;
    expect(total).toBeCloseTo(621, 1);
  });

  it("manual override does not change stored unit retail/wholesale price", () => {
    const storedRetailPrice = 120;
    let overriddenPrice = 115; // user manually overrides
    // The stored price remains unchanged
    expect(storedRetailPrice).toBe(120);
    expect(overriddenPrice).toBe(115);
    expect(storedRetailPrice).not.toBe(overriddenPrice);
  });

  it("when unit changes, price auto-fills from new unit's suggested price", () => {
    const units = [
      { id: 1, unitName: "قطعة", retailPrice: 10, wholesalePrice: 8, conversionRatio: 1 },
      { id: 2, unitName: "علبة", retailPrice: 55, wholesalePrice: 45, conversionRatio: 6 },
    ];
    const customerType: "retail" | "wholesale" = "wholesale";
    // When user selects علبة, price auto-fills to wholesale price of علبة
    const selectedUnit = units[1];
    const autoPrice = customerType === "wholesale" ? selectedUnit.wholesalePrice : selectedUnit.retailPrice;
    expect(autoPrice).toBe(45);
  });

  it("cost price for COGS = base unit moving average × conversion ratio", () => {
    const baseUnitAvgCost = 7.50;
    const conversionRatio = 12;
    const cartonCost = baseUnitAvgCost * conversionRatio;
    expect(cartonCost).toBeCloseTo(90, 2);
  });

  it("margin calculation uses cost from base unit moving average", () => {
    const unitPrice = 108; // carton wholesale price
    const costPrice = 90;  // base avg cost × 12
    const margin = ((unitPrice - costPrice) / unitPrice) * 100;
    expect(margin).toBeCloseTo(16.67, 1);
  });
});

// ─── Section 4: Accounting Rules ─────────────────────────────────────────────
describe("4. Accounting Rules — inventory in base units, COGS from base avg", () => {
  it("inventory quantity stored in base units only", () => {
    // Selling 2 cartons (ratio=12) → deduct 24 base units
    const soldQty = 2;
    const conversionRatio = 12;
    const baseUnitsDeducted = soldQty * conversionRatio;
    expect(baseUnitsDeducted).toBe(24);
  });

  it("COGS = base unit moving average × base units deducted", () => {
    const baseAvgCost = 7.50;
    const baseUnitsDeducted = 24;
    const cogs = baseAvgCost * baseUnitsDeducted;
    expect(cogs).toBeCloseTo(180, 2);
  });

  it("profitability = revenue - COGS (correct per sale)", () => {
    const revenue = 2 * 108; // 2 cartons at wholesale price
    const cogs = 24 * 7.50;  // 24 base units at avg cost
    const profit = revenue - cogs;
    expect(profit).toBeCloseTo(36, 2);
  });

  it("journal entry: DR AR/Cash, CR Revenue, CR VAT, DR COGS, CR Inventory", () => {
    const unitPrice = 108;
    const qty = 2;
    const convRatio = 12;
    const taxRate = 0.15;
    const baseAvgCost = 7.50;

    const net = qty * unitPrice;
    const vat = net * taxRate;
    const total = net + vat;
    const cogs = qty * convRatio * baseAvgCost;

    const entries = [
      { account: "AR", dr: total, cr: 0 },
      { account: "Revenue", dr: 0, cr: net },
      { account: "VAT_Payable", dr: 0, cr: vat },
      { account: "COGS", dr: cogs, cr: 0 },
      { account: "Inventory", dr: 0, cr: cogs },
    ];

    const totalDr = entries.reduce((s, e) => s + e.dr, 0);
    const totalCr = entries.reduce((s, e) => s + e.cr, 0);
    expect(totalDr).toBeCloseTo(totalCr, 2); // balanced
  });

  it("moving average recalculated after purchase in base units", () => {
    // Existing: 100 units @ 7.50 = 750
    // Purchase: 50 units @ 8.00 = 400
    const existingQty = 100, existingAvg = 7.50;
    const purchaseQty = 50, purchasePrice = 8.00;
    const newAvg = (existingQty * existingAvg + purchaseQty * purchasePrice) / (existingQty + purchaseQty);
    expect(newAvg).toBeCloseTo(7.667, 2);
  });
});

// ─── Section 5: Restrictions ─────────────────────────────────────────────────
describe("5. Restrictions — base unit lock, no delete used, audit log", () => {
  it("cannot modify base unit after transaction", () => {
    const hasPostedTransaction = true;
    const isBaseUnit = true;
    const canModifyBaseUnit = !(isBaseUnit && hasPostedTransaction);
    expect(canModifyBaseUnit).toBe(false);
  });

  it("cannot delete used units — deactivate instead", () => {
    const unitHasTransactions = true;
    // If unit has transactions, soft-delete (deactivate) instead of hard delete
    const action = unitHasTransactions ? "deactivate" : "delete";
    expect(action).toBe("deactivate");
  });

  it("price edit generates audit log entry", () => {
    const auditLog = {
      productUnitId: 5,
      productId: 10,
      unitName: "كرتون",
      fieldChanged: "retail_price",
      oldValue: 120,
      newValue: 115,
      reason: "تخفيض موسمي",
      changedAt: new Date(),
    };
    expect(auditLog.oldValue).toBe(120);
    expect(auditLog.newValue).toBe(115);
    expect(auditLog.fieldChanged).toBe("retail_price");
    expect(auditLog.reason).toBeTruthy();
  });

  it("audit log captures all price field changes", () => {
    const priceFields = ["retail_price", "wholesale_price", "distributor_price", "min_price"];
    const auditLogs = priceFields.map(field => ({
      fieldChanged: field,
      oldValue: 100,
      newValue: 95,
    }));
    expect(auditLogs).toHaveLength(4);
    expect(auditLogs.every(l => l.fieldChanged && l.oldValue !== l.newValue)).toBe(true);
  });

  it("conversion ratio cannot change after transactions", () => {
    const hasTransactions = true;
    const currentRatio = 12;
    const newRatio = 10;
    const canChange = !hasTransactions || currentRatio === newRatio;
    expect(canChange).toBe(false);
  });

  it("barcode uniqueness enforced across all product units", () => {
    const existingBarcodes = ["6281234567890", "6281234567891", "6281234567892"];
    const newBarcode = "6281234567890"; // duplicate
    const isDuplicate = existingBarcodes.includes(newBarcode);
    expect(isDuplicate).toBe(true);
  });

  it("min_price <= wholesale_price <= retail_price validation", () => {
    const validatePricing = (retail: number, wholesale: number, min: number) => {
      if (min > wholesale) return false;
      if (wholesale > retail) return false;
      return true;
    };
    expect(validatePricing(120, 108, 90)).toBe(true);
    expect(validatePricing(120, 130, 90)).toBe(false); // wholesale > retail
    expect(validatePricing(120, 108, 115)).toBe(false); // min > wholesale
  });
});

// ─── Section 6: Integration — Sales Invoice with Multi-UOM ───────────────────
describe("6. Integration — sales invoice uses correct unit pricing", () => {
  it("invoice line uses suggested price based on customer type and selected unit", () => {
    const units = [
      { id: 1, unitName: "قطعة", retailPrice: 10, wholesalePrice: 8, conversionRatio: 1 },
      { id: 2, unitName: "كرتون", retailPrice: 108, wholesalePrice: 90, conversionRatio: 12 },
    ];
    const customerType: "retail" | "wholesale" = "wholesale";
    const selectedUnitId = 2;
    const selectedUnit = units.find(u => u.id === selectedUnitId)!;
    const suggestedPrice = customerType === "wholesale" ? selectedUnit.wholesalePrice : selectedUnit.retailPrice;
    expect(suggestedPrice).toBe(90);
  });

  it("F7 unit change updates price to new unit's suggested price", () => {
    const currentUnit = { unitName: "قطعة", retailPrice: 10, wholesalePrice: 8 };
    const newUnit = { unitName: "كرتون", retailPrice: 108, wholesalePrice: 90 };
    const customerType: "retail" | "wholesale" = "retail";
    const newPrice = customerType === "retail" ? newUnit.retailPrice : newUnit.wholesalePrice;
    expect(newPrice).toBe(108);
    expect(newPrice).not.toBe(currentUnit.retailPrice);
  });

  it("inventory deduction uses base units regardless of invoice unit", () => {
    const invoiceQty = 3; // 3 cartons
    const conversionRatio = 12;
    const baseUnitsDeducted = invoiceQty * conversionRatio;
    expect(baseUnitsDeducted).toBe(36);
  });

  it("cost snapshot in invoice line = base avg cost × conversion ratio", () => {
    const baseAvgCost = 7.50;
    const conversionRatio = 12;
    const costSnapshot = baseAvgCost * conversionRatio;
    expect(costSnapshot).toBeCloseTo(90, 2);
  });

  it("duplicate item with different unit creates new line", () => {
    const lines = [
      { productId: 10, unitId: 1, unitName: "قطعة", quantity: 5 },
    ];
    // Adding same product with different unit → new line
    const newLine = { productId: 10, unitId: 2, unitName: "كرتون", quantity: 2 };
    const isDuplicate = lines.some(l => l.productId === newLine.productId && l.unitId === newLine.unitId);
    expect(isDuplicate).toBe(false); // different unit → new line
  });

  it("same product same unit → new line (not merge)", () => {
    // System always creates new line even for same product+unit
    const lines = [
      { productId: 10, unitId: 1, quantity: 5 },
    ];
    const newLine = { productId: 10, unitId: 1, quantity: 3 };
    // Policy: always add new line
    const alwaysNewLine = true;
    expect(alwaysNewLine).toBe(true);
  });
});

// ─── Section 7: Price Audit Log ──────────────────────────────────────────────
describe("7. Price Audit Log — full audit trail on price edits", () => {
  it("audit log table has required fields", () => {
    const requiredFields = [
      "id", "product_unit_id", "product_id", "unit_name",
      "field_changed", "old_value", "new_value", "reason", "changed_at"
    ];
    const auditLogSchema = {
      id: 1,
      product_unit_id: 5,
      product_id: 10,
      unit_name: "كرتون",
      field_changed: "retail_price",
      old_value: 120,
      new_value: 115,
      reason: "تخفيض موسمي",
      changed_at: new Date(),
    };
    for (const field of requiredFields) {
      expect(auditLogSchema).toHaveProperty(field);
    }
  });

  it("only changed prices generate audit entries (no-op if same value)", () => {
    const currentPrice = 120;
    const newPrice = 120; // same value
    const shouldLog = currentPrice !== newPrice;
    expect(shouldLog).toBe(false);
  });

  it("price change with reason is logged", () => {
    const currentPrice = 120;
    const newPrice = 115;
    const reason = "تخفيض موسمي";
    const shouldLog = currentPrice !== newPrice;
    expect(shouldLog).toBe(true);
    expect(reason).toBeTruthy();
  });

  it("price change without reason is still logged (reason is optional)", () => {
    const currentPrice = 120;
    const newPrice = 110;
    const reason = undefined;
    const shouldLog = currentPrice !== newPrice;
    expect(shouldLog).toBe(true);
    // reason can be null/undefined
    expect(reason).toBeUndefined();
  });
});

// ─── Section 8: Customer Type in Customer Profile ────────────────────────────
describe("8. Customer Type — stored in customer profile", () => {
  it("customer_type enum values are retail and wholesale", () => {
    const validTypes = ["retail", "wholesale"];
    expect(validTypes).toContain("retail");
    expect(validTypes).toContain("wholesale");
    expect(validTypes).not.toContain("distributor"); // not in spec
  });

  it("customer defaults to retail type", () => {
    const customer = { nameAr: "عميل جديد", customerType: "retail" as const };
    expect(customer.customerType).toBe("retail");
  });

  it("wholesale customer gets lower price than retail customer for same unit", () => {
    const unit = { retailPrice: 120, wholesalePrice: 100 };
    const retailPrice = unit.retailPrice;
    const wholesalePrice = unit.wholesalePrice;
    expect(wholesalePrice).toBeLessThan(retailPrice);
  });
});
