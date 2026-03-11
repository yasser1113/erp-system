/**
 * POS Auto Wholesale Pricing Tests
 * Tests the pricing logic rules without requiring a running server.
 */
import { describe, it, expect } from "vitest";

// ── Pure pricing helper (mirrors POS.tsx getAutoPrice) ──────────────────────
function getAutoPrice(
  retailPrice: number,
  wholesalePrice: number | null,
  mode: "retail" | "wholesale"
): { price: number; source: "retail" | "wholesale" | "auto_calc" } {
  if (mode === "wholesale") {
    if (wholesalePrice !== null && wholesalePrice > 0) {
      return { price: wholesalePrice, source: "wholesale" };
    }
    return { price: retailPrice, source: "auto_calc" };
  }
  return { price: retailPrice, source: "retail" };
}

// ── Cart repricing helper (mirrors POS.tsx customer-change logic) ────────────
interface CartItem {
  productId: number;
  unitPrice: number;
  retailPrice: number;
  wholesalePrice: number | null;
  isManualPrice: boolean;
  priceSource: "retail" | "wholesale" | "manual" | "auto_calc";
  discount: number;
  quantity: number;
  taxRate: number;
  lineTotal: number;
  lineTax: number;
}

function repriceCart(
  cart: CartItem[],
  newType: "retail" | "wholesale"
): CartItem[] {
  return cart.map((item) => {
    if (item.isManualPrice) return item;
    const { price: newPrice, source } = getAutoPrice(
      item.retailPrice,
      item.wholesalePrice,
      newType
    );
    const lineTotal = item.quantity * newPrice * (1 - item.discount / 100);
    return {
      ...item,
      unitPrice: newPrice,
      priceSource: source,
      lineTotal,
      lineTax: lineTotal * (item.taxRate / 100),
    };
  });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("POS Auto Wholesale Pricing", () => {
  // TEST 1: Default (no customer) → retail
  describe("TEST 1: Default retail pricing (no customer)", () => {
    it("uses retailPrice when mode=retail", () => {
      const result = getAutoPrice(100, 80, "retail");
      expect(result.price).toBe(100);
      expect(result.source).toBe("retail");
    });

    it("uses retailPrice even if wholesalePrice exists when mode=retail", () => {
      const result = getAutoPrice(200, 150, "retail");
      expect(result.price).toBe(200);
      expect(result.source).toBe("retail");
    });
  });

  // TEST 2: Wholesale customer → wholesale price
  describe("TEST 2: Wholesale customer pricing", () => {
    it("uses wholesalePrice when mode=wholesale and price is set", () => {
      const result = getAutoPrice(100, 80, "wholesale");
      expect(result.price).toBe(80);
      expect(result.source).toBe("wholesale");
    });

    it("falls back to retailPrice (auto_calc) when wholesalePrice is null", () => {
      const result = getAutoPrice(100, null, "wholesale");
      expect(result.price).toBe(100);
      expect(result.source).toBe("auto_calc");
    });

    it("falls back to retailPrice (auto_calc) when wholesalePrice is 0", () => {
      const result = getAutoPrice(100, 0, "wholesale");
      expect(result.price).toBe(100);
      expect(result.source).toBe("auto_calc");
    });
  });

  // TEST 3: Cart repricing when customer changes
  describe("TEST 3: Cart repricing on customer change", () => {
    const makeItem = (
      id: number,
      retail: number,
      wholesale: number | null,
      isManual = false
    ): CartItem => ({
      productId: id,
      unitPrice: retail,
      retailPrice: retail,
      wholesalePrice: wholesale,
      isManualPrice: isManual,
      priceSource: "retail",
      discount: 0,
      quantity: 1,
      taxRate: 15,
      lineTotal: retail,
      lineTax: retail * 0.15,
    });

    it("reprices all non-manual lines to wholesale when wholesale customer selected", () => {
      const cart = [
        makeItem(1, 100, 80),
        makeItem(2, 200, 160),
      ];
      const repriced = repriceCart(cart, "wholesale");
      expect(repriced[0].unitPrice).toBe(80);
      expect(repriced[0].priceSource).toBe("wholesale");
      expect(repriced[1].unitPrice).toBe(160);
      expect(repriced[1].priceSource).toBe("wholesale");
    });

    it("does NOT overwrite manually-priced lines when customer changes", () => {
      const cart = [
        makeItem(1, 100, 80, false),  // auto
        makeItem(2, 200, 160, true),  // manual
      ];
      const repriced = repriceCart(cart, "wholesale");
      // Line 1: auto → should reprice to wholesale
      expect(repriced[0].unitPrice).toBe(80);
      expect(repriced[0].priceSource).toBe("wholesale");
      // Line 2: manual → should stay unchanged
      expect(repriced[1].unitPrice).toBe(200);
      expect(repriced[1].priceSource).toBe("retail"); // unchanged
      expect(repriced[1].isManualPrice).toBe(true);
    });

    it("reprices back to retail when customer is cleared", () => {
      const cart = [
        {
          ...makeItem(1, 100, 80),
          unitPrice: 80,
          priceSource: "wholesale" as const,
        },
      ];
      const repriced = repriceCart(cart, "retail");
      expect(repriced[0].unitPrice).toBe(100);
      expect(repriced[0].priceSource).toBe("retail");
    });
  });

  // TEST 4: Mixed cart — 2 lines, one manual, customer changes
  describe("TEST 4: Mixed cart with manual price protection", () => {
    it("updates auto lines but preserves manual line on customer change", () => {
      const cart: CartItem[] = [
        {
          productId: 1,
          unitPrice: 100,
          retailPrice: 100,
          wholesalePrice: 75,
          isManualPrice: false,
          priceSource: "retail",
          discount: 0,
          quantity: 2,
          taxRate: 15,
          lineTotal: 200,
          lineTax: 30,
        },
        {
          productId: 2,
          unitPrice: 55, // manually edited from retail 200
          retailPrice: 200,
          wholesalePrice: 150,
          isManualPrice: true,
          priceSource: "manual",
          discount: 0,
          quantity: 1,
          taxRate: 15,
          lineTotal: 55,
          lineTax: 8.25,
        },
      ];

      const repriced = repriceCart(cart, "wholesale");

      // Line 1: auto → wholesale 75
      expect(repriced[0].unitPrice).toBe(75);
      expect(repriced[0].priceSource).toBe("wholesale");
      expect(repriced[0].lineTotal).toBe(150); // 2 × 75

      // Line 2: manual → unchanged at 55
      expect(repriced[1].unitPrice).toBe(55);
      expect(repriced[1].priceSource).toBe("manual");
      expect(repriced[1].isManualPrice).toBe(true);
    });
  });

  // TEST 5: lineTotal & lineTax recalculation
  describe("TEST 5: lineTotal and lineTax recalculation", () => {
    it("recalculates lineTotal correctly after repricing", () => {
      const cart: CartItem[] = [
        {
          productId: 1,
          unitPrice: 100,
          retailPrice: 100,
          wholesalePrice: 80,
          isManualPrice: false,
          priceSource: "retail",
          discount: 10, // 10% discount
          quantity: 3,
          taxRate: 15,
          lineTotal: 270, // 3 × 100 × 0.9
          lineTax: 40.5,
        },
      ];

      const repriced = repriceCart(cart, "wholesale");
      // Expected: 3 × 80 × 0.9 = 216
      expect(repriced[0].unitPrice).toBe(80);
      expect(repriced[0].lineTotal).toBeCloseTo(216, 2);
      expect(repriced[0].lineTax).toBeCloseTo(32.4, 2); // 216 × 0.15
    });
  });
});
