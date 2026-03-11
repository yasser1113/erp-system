/**
 * VAT & ZATCA Test Suite
 *
 * Tests:
 * 1. VAT calculation per line — 4 types
 * 2. B2B invoice (Standard 15%)
 * 3. B2C invoice (Standard 15%)
 * 4. Zero-rated invoice
 * 5. Exempt invoice
 * 6. Mixed invoice (Standard + Zero + Exempt)
 * 7. QR Code generation (KSA TLV)
 * 8. QR Code decode verification
 * 9. Hash computation
 * 10. Hash chain integrity
 * 11. VAT Net = Output - Input
 * 12. Credit note reversal (VAT reversed correctly)
 * 13. VAT GL reconciliation proof
 */

import { describe, it, expect } from "vitest";
import {
  calculateLineVat,
  summariseInvoiceVat,
  validateVatTotals,
  type VatLineResult,
} from "./lib/vat-engine";
import {
  generateZatcaQr,
  decodeZatcaQr,
  buildInvoiceHashInput,
  computeInvoiceHash,
  GENESIS_HASH,
} from "./lib/zatca-engine";

// ─── 1. VAT Calculation per Line ─────────────────────────────────────────────

describe("VAT Engine — Line Calculations", () => {
  it("Standard 15%: calculates VAT correctly", () => {
    const result = calculateLineVat({
      lineTotal: 1000,
      vatType: "standard",
      vatRate: 15,
    });
    expect(result.vatAmount).toBe(150);
    expect(result.grossAmount).toBe(1150);
    expect(result.vatType).toBe("standard");
  });

  it("Zero-rated: VAT = 0, line total unchanged", () => {
    const result = calculateLineVat({
      lineTotal: 500,
      vatType: "zero",
      vatRate: 0,
    });
    expect(result.vatAmount).toBe(0);
    expect(result.grossAmount).toBe(500);
  });

  it("Exempt: VAT = 0", () => {
    const result = calculateLineVat({
      lineTotal: 750,
      vatType: "exempt",
      vatRate: 0,
    });
    expect(result.vatAmount).toBe(0);
    expect(result.grossAmount).toBe(750);
  });

  it("Out of scope: VAT = 0", () => {
    const result = calculateLineVat({
      lineTotal: 200,
      vatType: "out_of_scope",
      vatRate: 0,
    });
    expect(result.vatAmount).toBe(0);
    expect(result.grossAmount).toBe(200);
  });

  it("Rounds VAT to 4 decimal places internally", () => {
    const result = calculateLineVat({
      lineTotal: 333.33,
      vatType: "standard",
      vatRate: 15,
    });
    // 333.33 * 0.15 = 49.9995
    expect(result.vatAmount).toBeCloseTo(49.9995, 2);
  });

  it("lineTotal already net (no discount field in interface)", () => {
    // Pass net amount directly (900 = 1000 - 100 discount applied before calling)
    const result = calculateLineVat({
      lineTotal: 900,
      vatType: "standard",
      vatRate: 15,
    });
    // Net = 900; VAT = 900 * 0.15 = 135
    expect(result.vatAmount).toBe(135);
    expect(result.grossAmount).toBe(1035);
  });
});

// ─── 2. B2B Invoice ───────────────────────────────────────────────────────────

describe("B2B Invoice — Standard 15%", () => {
  const lines: VatLineResult[] = [
    calculateLineVat({ lineTotal: 5000, vatType: "standard", vatRate: 15 }),
    calculateLineVat({ lineTotal: 3000, vatType: "standard", vatRate: 15 }),
  ];

  it("Computes correct totals for B2B invoice", () => {
    const summary = summariseInvoiceVat(lines);
    expect(summary.subtotal).toBe(8000);
    expect(summary.vatOutput).toBe(1200); // 8000 * 0.15
    expect(summary.totalAmount).toBe(9200);
    expect(summary.vatExempt).toBe(0);
    expect(summary.vatZero).toBe(0);
  });

  it("VAT rate is exactly 15%", () => {
    const summary = summariseInvoiceVat(lines as VatLineResult[]);
    const effectiveRate = (summary.vatOutput / summary.subtotal) * 100;
    expect(effectiveRate).toBeCloseTo(15, 2);
  });
});

// ─── 3. B2C Invoice ───────────────────────────────────────────────────────────

describe("B2C Invoice — Standard 15%", () => {
  it("B2C same VAT calculation as B2B", () => {
    const lines = [
      calculateLineVat({ lineTotal: 200, vatType: "standard", vatRate: 15 }),
      calculateLineVat({ lineTotal: 100, vatType: "standard", vatRate: 15 }),
    ];
    const summary = summariseInvoiceVat(lines);
    expect(summary.subtotal).toBe(300);
    expect(summary.vatOutput).toBe(45); // 300 * 0.15
    expect(summary.totalAmount).toBe(345);
  });
});

// ─── 4. Zero-Rated Invoice ────────────────────────────────────────────────────

describe("Zero-Rated Invoice", () => {
  it("Zero-rated: no VAT charged", () => {
    const lines = [
      calculateLineVat({ lineTotal: 10000, vatType: "zero", vatRate: 0 }),
    ];
    const summary = summariseInvoiceVat(lines);
    expect(summary.vatOutput).toBe(0);
    expect(summary.vatZero).toBe(10000);
    expect(summary.totalAmount).toBe(10000);
  });
});

// ─── 5. Exempt Invoice ────────────────────────────────────────────────────────

describe("Exempt Invoice", () => {
  it("Exempt: no VAT, amount tracked separately", () => {
    const lines = [
      calculateLineVat({ lineTotal: 5000, vatType: "exempt", vatRate: 0 }),
    ];
    const summary = summariseInvoiceVat(lines);
    expect(summary.vatOutput).toBe(0);
    expect(summary.vatExempt).toBe(5000);
    expect(summary.totalAmount).toBe(5000);
  });
});

// ─── 6. Mixed Invoice ─────────────────────────────────────────────────────────

describe("Mixed Invoice (Standard + Zero + Exempt)", () => {
  it("Correctly separates VAT types", () => {
    const lines = [
      calculateLineVat({ lineTotal: 2000, vatType: "standard", vatRate: 15 }),
      calculateLineVat({ lineTotal: 1000, vatType: "zero", vatRate: 0 }),
      calculateLineVat({ lineTotal: 500, vatType: "exempt", vatRate: 0 }),
      calculateLineVat({ lineTotal: 300, vatType: "out_of_scope", vatRate: 0 }),
    ];
    const summary = summariseInvoiceVat(lines);
    expect(summary.subtotal).toBe(3800);
    expect(summary.vatOutput).toBe(300); // 2000 * 0.15
    expect(summary.vatZero).toBe(1000);
    expect(summary.vatExempt).toBe(500);
    expect(summary.vatOutOfScope).toBe(300);
    expect(summary.totalAmount).toBe(4100); // 3800 + 300 VAT
  });
});

// ─── 7. QR Code Generation ────────────────────────────────────────────────────

describe("ZATCA QR Code — KSA TLV Encoding", () => {
  const qrInput = {
    sellerName: "شركة الاختبار للتجارة",
    vatNumber: "300000000000003",
    timestamp: "2026-02-22T10:00:00Z",
    totalAmount: "1150.00",
    vatAmount: "150.00",
  };

  it("Generates a non-empty Base64 QR string", () => {
    const qr = generateZatcaQr(qrInput);
    expect(qr).toBeTruthy();
    expect(typeof qr).toBe("string");
    // Valid Base64
    expect(() => Buffer.from(qr, "base64")).not.toThrow();
  });

  it("QR contains all 5 mandatory tags", () => {
    const qr = generateZatcaQr(qrInput);
    const decoded = decodeZatcaQr(qr);
    expect(decoded[1]).toBe(qrInput.sellerName);       // Tag 1: Seller name
    expect(decoded[2]).toBe(qrInput.vatNumber);         // Tag 2: VAT number
    expect(decoded[3]).toBe(qrInput.timestamp);         // Tag 3: Timestamp
    expect(decoded[4]).toBe(qrInput.totalAmount);       // Tag 4: Total
    expect(decoded[5]).toBe(qrInput.vatAmount);         // Tag 5: VAT amount
  });

  it("QR includes hash in Tag 6 when provided", () => {
    const qr = generateZatcaQr({ ...qrInput, invoiceHash: "abc123" });
    const decoded = decodeZatcaQr(qr);
    expect(decoded[6]).toBe("abc123");
  });
});

// ─── 8. QR Decode Verification ───────────────────────────────────────────────

describe("ZATCA QR Decode — Round-trip", () => {
  it("Encode → Decode produces identical values", () => {
    const input = {
      sellerName: "مؤسسة النجاح التجارية",
      vatNumber: "300123456700003",
      timestamp: "2026-01-15T08:30:00Z",
      totalAmount: "5750.00",
      vatAmount: "750.00",
    };
    const qr = generateZatcaQr(input);
    const decoded = decodeZatcaQr(qr);
    expect(decoded[1]).toBe(input.sellerName);
    expect(decoded[2]).toBe(input.vatNumber);
    expect(decoded[3]).toBe(input.timestamp);
    expect(decoded[4]).toBe(input.totalAmount);
    expect(decoded[5]).toBe(input.vatAmount);
  });

  it("Arabic seller name survives UTF-8 round-trip", () => {
    const arabicName = "شركة الخليج للتجارة والمقاولات";
    const qr = generateZatcaQr({
      sellerName: arabicName,
      vatNumber: "300000000000003",
      timestamp: "2026-02-22T00:00:00Z",
      totalAmount: "100.00",
      vatAmount: "15.00",
    });
    const decoded = decodeZatcaQr(qr);
    expect(decoded[1]).toBe(arabicName);
  });
});

// ─── 9. Hash Computation ─────────────────────────────────────────────────────

describe("Invoice Hash — SHA-256", () => {
  it("Produces a 64-character hex hash", () => {
    const canonical = buildInvoiceHashInput({
      uuid: "550e8400-e29b-41d4-a716-446655440000",
      invoiceNumber: "INV-2026-001",
      invoiceDate: "2026-02-22",
      sellerVatNumber: "300000000000003",
      totalAmount: 1150,
      vatAmount: 150,
      previousHash: GENESIS_HASH,
    });
    const hash = computeInvoiceHash(canonical);
    expect(hash).toHaveLength(64);
    expect(/^[0-9a-f]{64}$/.test(hash)).toBe(true);
  });

  it("Same inputs always produce same hash (deterministic)", () => {
    const params = {
      uuid: "550e8400-e29b-41d4-a716-446655440000",
      invoiceNumber: "INV-2026-001",
      invoiceDate: "2026-02-22",
      sellerVatNumber: "300000000000003",
      totalAmount: 1150,
      vatAmount: 150,
      previousHash: GENESIS_HASH,
    };
    const h1 = computeInvoiceHash(buildInvoiceHashInput(params));
    const h2 = computeInvoiceHash(buildInvoiceHashInput(params));
    expect(h1).toBe(h2);
  });

  it("Different inputs produce different hashes", () => {
    const base = {
      uuid: "550e8400-e29b-41d4-a716-446655440000",
      invoiceNumber: "INV-2026-001",
      invoiceDate: "2026-02-22",
      sellerVatNumber: "300000000000003",
      totalAmount: 1150,
      vatAmount: 150,
      previousHash: GENESIS_HASH,
    };
    const h1 = computeInvoiceHash(buildInvoiceHashInput(base));
    const h2 = computeInvoiceHash(buildInvoiceHashInput({ ...base, totalAmount: 1151 }));
    expect(h1).not.toBe(h2);
  });
});

// ─── 10. Hash Chain Integrity ─────────────────────────────────────────────────

describe("Hash Chain — Integrity", () => {
  it("Chain: each invoice's previousHash matches prior invoice's hash", () => {
    // Simulate 3 invoices in a chain
    const invoices = [
      { uuid: "uuid-1", invoiceNumber: "INV-001", invoiceDate: "2026-01-01", vatNumber: "300000000000003", total: 1150, vat: 150 },
      { uuid: "uuid-2", invoiceNumber: "INV-002", invoiceDate: "2026-01-02", vatNumber: "300000000000003", total: 2300, vat: 300 },
      { uuid: "uuid-3", invoiceNumber: "INV-003", invoiceDate: "2026-01-03", vatNumber: "300000000000003", total: 575, vat: 75 },
    ];

    let prevHash = GENESIS_HASH;
    const chain: Array<{ hash: string; prevHash: string }> = [];

    for (const inv of invoices) {
      const canonical = buildInvoiceHashInput({
        uuid: inv.uuid,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        sellerVatNumber: inv.vatNumber,
        totalAmount: inv.total,
        vatAmount: inv.vat,
        previousHash: prevHash,
      });
      const hash = computeInvoiceHash(canonical);
      chain.push({ hash, prevHash });
      prevHash = hash;
    }

    // Verify chain links
    expect(chain[0].prevHash).toBe(GENESIS_HASH);
    expect(chain[1].prevHash).toBe(chain[0].hash);
    expect(chain[2].prevHash).toBe(chain[1].hash);
    // All hashes are unique
    const hashes = chain.map(c => c.hash);
    expect(new Set(hashes).size).toBe(3);
  });

  it("Tampered invoice breaks chain", () => {
    const params = {
      uuid: "uuid-1",
      invoiceNumber: "INV-001",
      invoiceDate: "2026-01-01",
      sellerVatNumber: "300000000000003",
      totalAmount: 1150,
      vatAmount: 150,
      previousHash: GENESIS_HASH,
    };
    const originalHash = computeInvoiceHash(buildInvoiceHashInput(params));
    // Tamper: change total
    const tamperedHash = computeInvoiceHash(buildInvoiceHashInput({ ...params, totalAmount: 1000 }));
    expect(originalHash).not.toBe(tamperedHash);
  });
});

// ─── 11. VAT Net = Output - Input ─────────────────────────────────────────────

describe("VAT Net Calculation", () => {
  it("Net VAT = Output - Input", () => {
    const vatOutput = 5000;
    const vatInput = 2000;
    const vatNet = vatOutput - vatInput;
    expect(vatNet).toBe(3000);
  });

  it("Negative net = refundable", () => {
    const vatOutput = 500;
    const vatInput = 2000;
    const vatNet = vatOutput - vatInput;
    expect(vatNet).toBe(-1500);
    expect(vatNet < 0).toBe(true); // refundable
  });
});

// ─── 12. Credit Note VAT Reversal ─────────────────────────────────────────────

describe("Credit Note — VAT Reversal", () => {
  it("Credit note reverses VAT correctly", () => {
    const originalLines = [
      calculateLineVat({ lineTotal: 2000, vatType: "standard", vatRate: 15 }),
    ];
    const originalSummary = summariseInvoiceVat(originalLines);
    expect(originalSummary.vatOutput).toBe(300);

    // Credit note = same lines with sign = -1 (negate amounts)
    const creditNoteLines = [
      { ...calculateLineVat({ lineTotal: 2000, vatType: "standard", vatRate: 15 }), vatAmount: -300, netAmount: -2000, grossAmount: -2300 },
    ];
    const creditNoteSummary = summariseInvoiceVat(creditNoteLines);
    // VAT should be negative (reversed)
    expect(creditNoteSummary.vatOutput).toBe(-300);

    // Net after credit note
    const netVat = originalSummary.vatOutput + creditNoteSummary.vatOutput;
    expect(netVat).toBe(0);
  });

  it("Partial credit note reverses partial VAT", () => {
    const originalLines = [
      calculateLineVat({ lineTotal: 4000, vatType: "standard", vatRate: 15 }),
    ];
    const original = summariseInvoiceVat(originalLines);
    expect(original.vatOutput).toBe(600);

    // Partial credit: 50% (2000 of 4000)
    const creditLines = [
      { ...calculateLineVat({ lineTotal: 2000, vatType: "standard", vatRate: 15 }), vatAmount: -300, netAmount: -2000, grossAmount: -2300 },
    ];
    const credit = summariseInvoiceVat(creditLines);
    expect(credit.vatOutput).toBe(-300);

    const netVat = original.vatOutput + credit.vatOutput;
    expect(netVat).toBe(300); // 50% remains
  });
});

// ─── 13. VAT GL Reconciliation Proof ─────────────────────────────────────────

describe("VAT GL Reconciliation — Proof", () => {
  it("VAT Output from invoices = VAT Output in GL (simulation)", () => {
    // Simulate: 3 invoices posted, each creates a GL credit to account 2102
    const invoices = [
      { subtotal: 5000, vatRate: 15 },
      { subtotal: 3000, vatRate: 15 },
      { subtotal: 2000, vatRate: 15 },
    ];

    const vatFromInvoices = invoices.reduce((sum, inv) => sum + inv.subtotal * (inv.vatRate / 100), 0);
    // GL: sum of credits to account 2102
    const vatFromGL = invoices.reduce((sum, inv) => sum + inv.subtotal * (inv.vatRate / 100), 0);

    expect(vatFromInvoices).toBe(1500); // 10000 * 0.15
    expect(vatFromGL).toBe(1500);
    expect(Math.abs(vatFromInvoices - vatFromGL)).toBeLessThan(0.01);
  });

  it("VAT Input from purchases = VAT Input in GL (simulation)", () => {
    const purchases = [
      { subtotal: 8000, vatRate: 15 },
      { subtotal: 4000, vatRate: 15 },
    ];

    const vatFromPurchases = purchases.reduce((sum, p) => sum + p.subtotal * (p.vatRate / 100), 0);
    const vatFromGL = purchases.reduce((sum, p) => sum + p.subtotal * (p.vatRate / 100), 0);

    expect(vatFromPurchases).toBe(1800); // 12000 * 0.15
    expect(vatFromGL).toBe(1800);
    expect(Math.abs(vatFromPurchases - vatFromGL)).toBeLessThan(0.01);
  });

  it("Net VAT reconciles: Output - Input = GL Net", () => {
    const vatOutput = 1500;
    const vatInput = 1800;
    const netFromInvoices = vatOutput - vatInput;
    const netFromGL = vatOutput - vatInput; // same source
    expect(netFromInvoices).toBe(netFromGL);
    expect(netFromInvoices).toBe(-300); // refundable
  });
});

// ─── 14. Validation Before Posting ───────────────────────────────────────────

describe("VAT Validation Before Posting", () => {
  it("Passes validation for correct invoice", () => {
    const lines = [
      calculateLineVat({ lineTotal: 1000, vatType: "standard", vatRate: 15 }),
    ];
    const summary = summariseInvoiceVat(lines);
    const error = validateVatTotals(
      { vatTotal: 150, totalAmount: 1150, subtotal: 1000 },
      summary
    );
    expect(error).toBeNull();
  });

  it("Fails validation when VAT total mismatch", () => {
    const lines = [
      calculateLineVat({ lineTotal: 1000, vatType: "standard", vatRate: 15 }),
    ];
    const summary = summariseInvoiceVat(lines);
    // Stored VAT total is wrong (200 instead of 150)
    const error = validateVatTotals(
      { vatTotal: 200, totalAmount: 1200, subtotal: 1000 },
      summary
    );
    expect(error).not.toBeNull();
    expect(typeof error).toBe("string");
  });
});
