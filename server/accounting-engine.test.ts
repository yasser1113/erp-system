/**
 * Tests for Revenue Split Logic in accounting-engine.ts
 * Validates that retail/wholesale customers route to correct revenue accounts.
 */
import { describe, it, expect } from "vitest";
import { resolveRevenueAccount, resolveRevenueLabel } from "./accounting-engine";

// Account IDs (must match DB)
const RETAIL_ACCOUNT_ID    = 90001; // 4101-R
const WHOLESALE_ACCOUNT_ID = 90002; // 4101-W

describe("resolveRevenueAccount", () => {
  it("returns retail account for 'retail' customer type", () => {
    expect(resolveRevenueAccount("retail")).toBe(RETAIL_ACCOUNT_ID);
  });

  it("returns wholesale account for 'wholesale' customer type", () => {
    expect(resolveRevenueAccount("wholesale")).toBe(WHOLESALE_ACCOUNT_ID);
  });

  it("defaults to retail account when customerType is null", () => {
    expect(resolveRevenueAccount(null)).toBe(RETAIL_ACCOUNT_ID);
  });

  it("defaults to retail account when customerType is undefined", () => {
    expect(resolveRevenueAccount(undefined)).toBe(RETAIL_ACCOUNT_ID);
  });

  it("defaults to retail account for unknown customer type", () => {
    expect(resolveRevenueAccount("distributor")).toBe(RETAIL_ACCOUNT_ID);
  });
});

describe("resolveRevenueLabel", () => {
  it("returns Arabic retail label for 'retail'", () => {
    expect(resolveRevenueLabel("retail")).toBe("إيرادات المبيعات - تجزئة");
  });

  it("returns Arabic wholesale label for 'wholesale'", () => {
    expect(resolveRevenueLabel("wholesale")).toBe("إيرادات المبيعات - جملة");
  });

  it("defaults to retail label when null", () => {
    expect(resolveRevenueLabel(null)).toBe("إيرادات المبيعات - تجزئة");
  });

  it("defaults to retail label when undefined", () => {
    expect(resolveRevenueLabel(undefined)).toBe("إيرادات المبيعات - تجزئة");
  });
});

describe("Revenue Split — Account ID integrity", () => {
  it("retail and wholesale accounts are distinct", () => {
    expect(resolveRevenueAccount("retail")).not.toBe(resolveRevenueAccount("wholesale"));
  });

  it("retail account ID is 90001 (4101-R)", () => {
    expect(resolveRevenueAccount("retail")).toBe(90001);
  });

  it("wholesale account ID is 90002 (4101-W)", () => {
    expect(resolveRevenueAccount("wholesale")).toBe(90002);
  });
});
