/**
 * Dynamic Aging Report — Vitest Test Suite
 * Tests: Bucket Validation, Live Calculation, FIFO Integrity, Bucket Assignment
 */
import { describe, it, expect } from "vitest";

// ── Types ─────────────────────────────────────────────────────────────────────
interface AgingBucket {
  sortOrder: number;
  label: string;
  fromDays: number;
  toDays: number | null;
  isOpenEnded: boolean;
}

interface UnpaidInvoice {
  invoiceId: number;
  invoiceDate: string;
  dueDate: string;
  totalAmount: number;
  remainingAmount: number;
}

// ── Pure Helpers (extracted from aging router logic) ──────────────────────────

function validateBuckets(buckets: AgingBucket[]): string[] {
  const errors: string[] = [];
  if (buckets.length === 0) {
    errors.push("يجب تعريف bucket واحد على الأقل");
    return errors;
  }

  // Sort by sortOrder
  const sorted = [...buckets].sort((a, b) => a.sortOrder - b.sortOrder);

  // Last bucket must be open-ended
  const last = sorted[sorted.length - 1];
  if (!last.isOpenEnded) {
    errors.push("آخر bucket يجب أن يكون مفتوح النهاية (isOpenEnded = true)");
  }

  // No gaps or overlaps
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.isOpenEnded) {
      errors.push(`Bucket "${curr.label}" مفتوح النهاية لكن ليس الأخير`);
      continue;
    }
    if (curr.toDays === null) {
      errors.push(`Bucket "${curr.label}" يجب أن يكون له تاريخ نهاية`);
      continue;
    }
    const expectedNext = curr.toDays + 1;
    if (next.fromDays !== expectedNext) {
      errors.push(`فجوة أو تداخل بين "${curr.label}" (ينتهي عند ${curr.toDays}) و"${next.label}" (يبدأ من ${next.fromDays})`);
    }
  }

  // No negative fromDays
  for (const b of sorted) {
    if (b.fromDays < 0) {
      errors.push(`Bucket "${b.label}" يحتوي على fromDays سالب`);
    }
  }

  return errors;
}

function assignBucket(daysOverdue: number, buckets: AgingBucket[]): AgingBucket | null {
  const sorted = [...buckets].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const bucket of sorted) {
    if (bucket.isOpenEnded) {
      if (daysOverdue >= bucket.fromDays) return bucket;
    } else {
      if (daysOverdue >= bucket.fromDays && daysOverdue <= (bucket.toDays ?? Infinity)) {
        return bucket;
      }
    }
  }
  return null;
}

function calculateDaysOverdue(invoice: UnpaidInvoice, asOfDate: Date, basedOn: "dueDate" | "invoiceDate"): number {
  const refDate = basedOn === "dueDate" ? new Date(invoice.dueDate) : new Date(invoice.invoiceDate);
  const diffMs = asOfDate.getTime() - refDate.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function buildAgingSummary(
  invoices: UnpaidInvoice[],
  buckets: AgingBucket[],
  asOfDate: Date,
  basedOn: "dueDate" | "invoiceDate"
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const b of buckets) result[b.label] = 0;

  for (const inv of invoices) {
    const days = calculateDaysOverdue(inv, asOfDate, basedOn);
    const bucket = assignBucket(days, buckets);
    if (bucket) result[bucket.label] += inv.remainingAmount;
  }
  return result;
}

// ── Default Buckets ───────────────────────────────────────────────────────────
const defaultBuckets: AgingBucket[] = [
  { sortOrder: 1, label: "0-30 يوم", fromDays: 0, toDays: 30, isOpenEnded: false },
  { sortOrder: 2, label: "31-60 يوم", fromDays: 31, toDays: 60, isOpenEnded: false },
  { sortOrder: 3, label: "61-90 يوم", fromDays: 61, toDays: 90, isOpenEnded: false },
  { sortOrder: 4, label: "+90 يوم", fromDays: 91, toDays: null, isOpenEnded: true },
];

const customBuckets: AgingBucket[] = [
  { sortOrder: 1, label: "جارية (0-60)", fromDays: 0, toDays: 60, isOpenEnded: false },
  { sortOrder: 2, label: "61-120 يوم", fromDays: 61, toDays: 120, isOpenEnded: false },
  { sortOrder: 3, label: "121+ يوم", fromDays: 121, toDays: null, isOpenEnded: true },
];

// ── Test Scenarios ─────────────────────────────────────────────────────────────
describe("Aging Bucket Validation", () => {
  it("should pass validation for default buckets", () => {
    const errors = validateBuckets(defaultBuckets);
    expect(errors).toHaveLength(0);
  });

  it("should pass validation for custom 3-bucket config", () => {
    const errors = validateBuckets(customBuckets);
    expect(errors).toHaveLength(0);
  });

  it("should detect gap between buckets", () => {
    const gapBuckets: AgingBucket[] = [
      { sortOrder: 1, label: "0-30", fromDays: 0, toDays: 30, isOpenEnded: false },
      { sortOrder: 2, label: "35-60", fromDays: 35, toDays: 60, isOpenEnded: false }, // gap: 31-34
      { sortOrder: 3, label: "61+", fromDays: 61, toDays: null, isOpenEnded: true },
    ];
    const errors = validateBuckets(gapBuckets);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain("فجوة أو تداخل");
  });

  it("should detect overlap between buckets", () => {
    const overlapBuckets: AgingBucket[] = [
      { sortOrder: 1, label: "0-30", fromDays: 0, toDays: 30, isOpenEnded: false },
      { sortOrder: 2, label: "28-60", fromDays: 28, toDays: 60, isOpenEnded: false }, // overlap: 28-30
      { sortOrder: 3, label: "61+", fromDays: 61, toDays: null, isOpenEnded: true },
    ];
    const errors = validateBuckets(overlapBuckets);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("should require last bucket to be open-ended", () => {
    const closedBuckets: AgingBucket[] = [
      { sortOrder: 1, label: "0-30", fromDays: 0, toDays: 30, isOpenEnded: false },
      { sortOrder: 2, label: "31-60", fromDays: 31, toDays: 60, isOpenEnded: false }, // not open-ended
    ];
    const errors = validateBuckets(closedBuckets);
    expect(errors.some(e => e.includes("مفتوح النهاية"))).toBe(true);
  });

  it("should reject empty bucket list", () => {
    const errors = validateBuckets([]);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("should reject negative fromDays", () => {
    const negativeBuckets: AgingBucket[] = [
      { sortOrder: 1, label: "-10 to 30", fromDays: -10, toDays: 30, isOpenEnded: false },
      { sortOrder: 2, label: "31+", fromDays: 31, toDays: null, isOpenEnded: true },
    ];
    const errors = validateBuckets(negativeBuckets);
    expect(errors.some(e => e.includes("سالب"))).toBe(true);
  });
});

describe("Aging Bucket Assignment", () => {
  it("should assign 0 days to first bucket", () => {
    const bucket = assignBucket(0, defaultBuckets);
    expect(bucket?.label).toBe("0-30 يوم");
  });

  it("should assign 30 days to first bucket", () => {
    const bucket = assignBucket(30, defaultBuckets);
    expect(bucket?.label).toBe("0-30 يوم");
  });

  it("should assign 31 days to second bucket", () => {
    const bucket = assignBucket(31, defaultBuckets);
    expect(bucket?.label).toBe("31-60 يوم");
  });

  it("should assign 60 days to second bucket", () => {
    const bucket = assignBucket(60, defaultBuckets);
    expect(bucket?.label).toBe("31-60 يوم");
  });

  it("should assign 90 days to third bucket", () => {
    const bucket = assignBucket(90, defaultBuckets);
    expect(bucket?.label).toBe("61-90 يوم");
  });

  it("should assign 91 days to open-ended bucket", () => {
    const bucket = assignBucket(91, defaultBuckets);
    expect(bucket?.label).toBe("+90 يوم");
  });

  it("should assign 500 days to open-ended bucket", () => {
    const bucket = assignBucket(500, defaultBuckets);
    expect(bucket?.label).toBe("+90 يوم");
  });

  it("should work with custom 3-bucket config", () => {
    expect(assignBucket(0, customBuckets)?.label).toBe("جارية (0-60)");
    expect(assignBucket(60, customBuckets)?.label).toBe("جارية (0-60)");
    expect(assignBucket(61, customBuckets)?.label).toBe("61-120 يوم");
    expect(assignBucket(120, customBuckets)?.label).toBe("61-120 يوم");
    expect(assignBucket(121, customBuckets)?.label).toBe("121+ يوم");
    expect(assignBucket(999, customBuckets)?.label).toBe("121+ يوم");
  });
});

describe("Days Overdue Calculation", () => {
  const asOf = new Date("2026-02-22");

  it("should calculate 0 days for invoice due today", () => {
    const inv: UnpaidInvoice = {
      invoiceId: 1, invoiceDate: "2026-01-22", dueDate: "2026-02-22",
      totalAmount: 1000, remainingAmount: 1000,
    };
    expect(calculateDaysOverdue(inv, asOf, "dueDate")).toBe(0);
  });

  it("should calculate 30 days for invoice due 30 days ago", () => {
    const inv: UnpaidInvoice = {
      invoiceId: 2, invoiceDate: "2025-12-23", dueDate: "2026-01-23",
      totalAmount: 1000, remainingAmount: 1000,
    };
    expect(calculateDaysOverdue(inv, asOf, "dueDate")).toBe(30);
  });

  it("should calculate 90 days for invoice due 90 days ago", () => {
    const inv: UnpaidInvoice = {
      invoiceId: 3, invoiceDate: "2025-10-24", dueDate: "2025-11-24",
      totalAmount: 1000, remainingAmount: 1000,
    };
    expect(calculateDaysOverdue(inv, asOf, "dueDate")).toBe(90);
  });

  it("should use invoiceDate when basedOn=invoiceDate", () => {
    const inv: UnpaidInvoice = {
      invoiceId: 4, invoiceDate: "2026-01-23", dueDate: "2026-02-22", // due today but invoice is 30 days old
      totalAmount: 1000, remainingAmount: 1000,
    };
    expect(calculateDaysOverdue(inv, asOf, "invoiceDate")).toBe(30);
    expect(calculateDaysOverdue(inv, asOf, "dueDate")).toBe(0);
  });

  it("should return 0 for future due dates (not overdue)", () => {
    const inv: UnpaidInvoice = {
      invoiceId: 5, invoiceDate: "2026-02-22", dueDate: "2026-03-22",
      totalAmount: 1000, remainingAmount: 1000,
    };
    expect(calculateDaysOverdue(inv, asOf, "dueDate")).toBe(0);
  });
});

describe("Aging Summary Calculation — Test Case with Multiple Buckets", () => {
  const asOf = new Date("2026-02-22");

  // Test scenario: 3 credit invoices across different aging buckets
  const invoices: UnpaidInvoice[] = [
    // Invoice 1: 15 days overdue → bucket 0-30
    { invoiceId: 1, invoiceDate: "2026-01-22", dueDate: "2026-02-07", totalAmount: 5000, remainingAmount: 5000 },
    // Invoice 2: 45 days overdue → bucket 31-60
    { invoiceId: 2, invoiceDate: "2026-01-01", dueDate: "2026-01-08", totalAmount: 8000, remainingAmount: 8000 },
    // Invoice 3: 100 days overdue → bucket +90
    { invoiceId: 3, invoiceDate: "2025-10-01", dueDate: "2025-11-14", totalAmount: 12000, remainingAmount: 12000 },
  ];

  it("should correctly distribute invoices across default buckets", () => {
    const summary = buildAgingSummary(invoices, defaultBuckets, asOf, "dueDate");
    expect(summary["0-30 يوم"]).toBe(5000);
    expect(summary["31-60 يوم"]).toBe(8000);
    expect(summary["61-90 يوم"]).toBe(0);
    expect(summary["+90 يوم"]).toBe(12000);
  });

  it("total should equal sum of all buckets", () => {
    const summary = buildAgingSummary(invoices, defaultBuckets, asOf, "dueDate");
    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    expect(total).toBe(5000 + 8000 + 12000);
  });

  it("should handle partial payments — remaining amount only", () => {
    const partialInvoices: UnpaidInvoice[] = [
      // Invoice partially paid: 3000 remaining out of 5000
      { invoiceId: 10, invoiceDate: "2026-01-22", dueDate: "2026-02-07", totalAmount: 5000, remainingAmount: 3000 },
      // Invoice fully paid: 0 remaining
      { invoiceId: 11, invoiceDate: "2026-01-01", dueDate: "2026-01-08", totalAmount: 8000, remainingAmount: 0 },
    ];
    const summary = buildAgingSummary(partialInvoices, defaultBuckets, asOf, "dueDate");
    expect(summary["0-30 يوم"]).toBe(3000); // only remaining
    expect(summary["31-60 يوم"]).toBe(0);   // fully paid → not shown
  });

  it("should handle overpayment (credit balance) — invoice shows 0 remaining", () => {
    const overpaidInvoice: UnpaidInvoice[] = [
      { invoiceId: 20, invoiceDate: "2026-01-22", dueDate: "2026-02-07", totalAmount: 5000, remainingAmount: 0 },
    ];
    const summary = buildAgingSummary(overpaidInvoice, defaultBuckets, asOf, "dueDate");
    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    expect(total).toBe(0); // overpaid → no outstanding
  });

  it("should work with custom buckets (3 buckets)", () => {
    // Invoice 1: 15 days → 0-60 bucket
    // Invoice 2: 45 days → 0-60 bucket
    // Invoice 3: 100 days → 61-120 bucket (NOT 121+ because 100 < 121)
    const summary = buildAgingSummary(invoices, customBuckets, asOf, "dueDate");
    expect(summary["جارية (0-60)"]).toBe(5000 + 8000); // 15 days + 45 days both in 0-60
    expect(summary["61-120 يوم"]).toBe(12000); // 100 days falls in 61-120
    expect(summary["121+ يوم"]).toBe(0); // nothing > 120 days
  });
});

describe("FIFO Allocation Integrity", () => {
  // Simulate FIFO allocation logic
  function applyFIFO(invoices: { id: number; remaining: number }[], payment: number): {
    allocations: { invoiceId: number; amount: number }[];
    creditBalance: number;
  } {
    const allocations: { invoiceId: number; amount: number }[] = [];
    let remaining = payment;

    for (const inv of invoices) {
      if (remaining <= 0) break;
      const allocated = Math.min(remaining, inv.remaining);
      if (allocated > 0) {
        allocations.push({ invoiceId: inv.id, amount: allocated });
        remaining -= allocated;
      }
    }

    return { allocations, creditBalance: remaining };
  }

  it("should allocate to oldest invoice first (FIFO)", () => {
    const invoices = [
      { id: 1, remaining: 3000 }, // oldest
      { id: 2, remaining: 5000 },
      { id: 3, remaining: 8000 },
    ];
    const { allocations } = applyFIFO(invoices, 3000);
    expect(allocations[0].invoiceId).toBe(1);
    expect(allocations[0].amount).toBe(3000);
    expect(allocations.length).toBe(1);
  });

  it("should handle partial payment across multiple invoices", () => {
    const invoices = [
      { id: 1, remaining: 2000 },
      { id: 2, remaining: 5000 },
    ];
    const { allocations, creditBalance } = applyFIFO(invoices, 4000);
    expect(allocations[0]).toEqual({ invoiceId: 1, amount: 2000 });
    expect(allocations[1]).toEqual({ invoiceId: 2, amount: 2000 });
    expect(creditBalance).toBe(0);
  });

  it("should create credit balance on overpayment", () => {
    const invoices = [
      { id: 1, remaining: 1000 },
    ];
    const { allocations, creditBalance } = applyFIFO(invoices, 1500);
    expect(allocations[0].amount).toBe(1000);
    expect(creditBalance).toBe(500); // overpayment → credit balance
  });

  it("should not over-allocate a single invoice", () => {
    const invoices = [{ id: 1, remaining: 1000 }];
    const { allocations } = applyFIFO(invoices, 500);
    expect(allocations[0].amount).toBe(500);
    expect(allocations[0].amount).toBeLessThanOrEqual(1000);
  });

  it("should handle 3 invoices with 2 payments — test case from spec", () => {
    // 3 credit invoices: 5000, 8000, 12000
    const invoices = [
      { id: 1, remaining: 5000 },
      { id: 2, remaining: 8000 },
      { id: 3, remaining: 12000 },
    ];

    // Payment 1: 6000 (covers invoice 1 fully + partial invoice 2)
    const result1 = applyFIFO(invoices, 6000);
    expect(result1.allocations[0]).toEqual({ invoiceId: 1, amount: 5000 });
    expect(result1.allocations[1]).toEqual({ invoiceId: 2, amount: 1000 });
    expect(result1.creditBalance).toBe(0);

    // Update remaining after payment 1
    invoices[0].remaining = 0;
    invoices[1].remaining = 7000;

    // Payment 2: 20000 (covers remaining + overpayment)
    const result2 = applyFIFO(invoices.filter(i => i.remaining > 0), 20000);
    expect(result2.allocations.find(a => a.invoiceId === 2)?.amount).toBe(7000);
    expect(result2.allocations.find(a => a.invoiceId === 3)?.amount).toBe(12000);
    expect(result2.creditBalance).toBe(1000); // overpayment
  });
});

describe("Aging Integrity — Totals Match", () => {
  it("sum of bucket totals should equal total outstanding", () => {
    const asOf = new Date("2026-02-22");
    const invoices: UnpaidInvoice[] = [
      { invoiceId: 1, invoiceDate: "2026-02-07", dueDate: "2026-02-07", totalAmount: 5000, remainingAmount: 3500 },
      { invoiceId: 2, invoiceDate: "2026-01-08", dueDate: "2026-01-08", totalAmount: 8000, remainingAmount: 8000 },
      { invoiceId: 3, invoiceDate: "2025-11-14", dueDate: "2025-11-14", totalAmount: 12000, remainingAmount: 12000 },
    ];

    const summary = buildAgingSummary(invoices, defaultBuckets, asOf, "dueDate");
    const bucketTotal = Object.values(summary).reduce((a, b) => a + b, 0);
    const expectedTotal = invoices.reduce((a, inv) => a + inv.remainingAmount, 0);

    expect(bucketTotal).toBe(expectedTotal); // 3500 + 8000 + 12000 = 23500
  });

  it("should handle zero remaining invoices — not counted in aging", () => {
    const asOf = new Date("2026-02-22");
    const invoices: UnpaidInvoice[] = [
      { invoiceId: 1, invoiceDate: "2026-01-22", dueDate: "2026-02-07", totalAmount: 5000, remainingAmount: 0 },
    ];
    const summary = buildAgingSummary(invoices, defaultBuckets, asOf, "dueDate");
    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });
});
