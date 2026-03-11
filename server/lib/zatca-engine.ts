/**
 * ZATCA Engine — Saudi Arabia e-Invoicing Technical Requirements
 * Implements: UUID v4, SHA-256 Hash Chain, KSA-compliant TLV QR Code
 * Reference: ZATCA e-Invoicing Implementation Standards v3.2
 *
 * NOTE: API integration is DISABLED. All operations are local.
 * Set system setting enable_zatca_api = true to activate API calls.
 */

import crypto from "crypto";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

// ─── TLV QR Code (KSA-compliant) ─────────────────────────────────────────────

/**
 * Encode a string value as TLV (Tag-Length-Value) bytes.
 * ZATCA QR Code uses UTF-8 TLV encoding.
 */
function encodeTLV(tag: number, value: string): Buffer {
  const valueBytes = Buffer.from(value, "utf8");
  const tagBuf = Buffer.alloc(1);
  tagBuf.writeUInt8(tag);
  const lenBuf = Buffer.alloc(1);
  lenBuf.writeUInt8(valueBytes.length);
  return Buffer.concat([tagBuf, lenBuf, valueBytes]);
}

export interface ZatcaQrInput {
  sellerName: string;       // Tag 1: Seller name
  vatNumber: string;        // Tag 2: VAT registration number
  timestamp: string;        // Tag 3: Invoice date/time (ISO 8601)
  totalAmount: string;      // Tag 4: Invoice total (incl. VAT)
  vatAmount: string;        // Tag 5: VAT total
  invoiceHash?: string;     // Tag 6: Invoice hash (B2B clearance)
  qrCodeCounterValue?: string; // Tag 7: Counter
  stampSignature?: string;  // Tag 8: Digital signature (future)
}

/**
 * Generate KSA-compliant Base64 TLV QR code string.
 * Tags 1-5 are mandatory for all invoices.
 * Tags 6-8 are required for B2B clearance (future).
 */
export function generateZatcaQr(input: ZatcaQrInput): string {
  const buffers: Buffer[] = [
    encodeTLV(1, input.sellerName),
    encodeTLV(2, input.vatNumber),
    encodeTLV(3, input.timestamp),
    encodeTLV(4, input.totalAmount),
    encodeTLV(5, input.vatAmount),
  ];

  if (input.invoiceHash) {
    buffers.push(encodeTLV(6, input.invoiceHash));
  }
  if (input.qrCodeCounterValue) {
    buffers.push(encodeTLV(7, input.qrCodeCounterValue));
  }

  const combined = Buffer.concat(buffers);
  return combined.toString("base64");
}

/**
 * Decode a Base64 TLV QR code back to its fields (for verification).
 */
export function decodeZatcaQr(base64: string): Record<number, string> {
  const buf = Buffer.from(base64, "base64");
  const result: Record<number, string> = {};
  let i = 0;

  while (i < buf.length) {
    const tag = buf.readUInt8(i);
    const len = buf.readUInt8(i + 1);
    const value = buf.slice(i + 2, i + 2 + len).toString("utf8");
    result[tag] = value;
    i += 2 + len;
  }

  return result;
}

// ─── UUID Generation ──────────────────────────────────────────────────────────

/**
 * Generate a UUID v4 for a ZATCA invoice.
 */
export function generateInvoiceUUID(): string {
  return crypto.randomUUID();
}

// ─── Hash Chain ───────────────────────────────────────────────────────────────

/**
 * Build the canonical invoice string for hashing.
 * Includes: UUID, invoiceNumber, date, sellerVAT, totalAmount, vatAmount
 * This is a simplified representation — full ZATCA XML hashing requires
 * UBL 2.1 XML canonicalization (c14n) which is handled at API activation time.
 */
export function buildInvoiceHashInput(params: {
  uuid: string;
  invoiceNumber: string;
  invoiceDate: string;
  sellerVatNumber: string;
  totalAmount: number;
  vatAmount: number;
  previousHash: string;
}): string {
  // Canonical string: pipe-separated, UTF-8
  return [
    params.uuid,
    params.invoiceNumber,
    params.invoiceDate,
    params.sellerVatNumber,
    params.totalAmount.toFixed(2),
    params.vatAmount.toFixed(2),
    params.previousHash,
  ].join("|");
}

/**
 * Compute SHA-256 hash of the canonical invoice string.
 * Returns hex string (64 chars).
 */
export function computeInvoiceHash(canonicalString: string): string {
  return crypto.createHash("sha256").update(canonicalString, "utf8").digest("hex");
}

/**
 * The genesis hash used for the first invoice in the chain.
 * ZATCA specifies a fixed value for the first invoice.
 */
export const GENESIS_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

// ─── Database Operations ──────────────────────────────────────────────────────

/**
 * Get the hash of the last posted invoice (for chain continuity).
 * Returns GENESIS_HASH if no previous invoice exists.
 */
export async function getLastInvoiceHash(): Promise<string> {
  const db = await getDb();
  if (!db) return GENESIS_HASH;

  const [rows] = await db.execute(sql`
    SELECT invoiceHash
    FROM sales_invoices
    WHERE invoiceHash IS NOT NULL
      AND status = 'posted'
    ORDER BY postedAt DESC
    LIMIT 1
  `) as any;

  return rows[0]?.invoiceHash ?? GENESIS_HASH;
}

/**
 * Stamp a posted invoice with UUID, hash, QR code.
 * Called immediately after posting — hash becomes immutable.
 */
export async function stampInvoice(params: {
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  vatAmount: number;
  sellerName: string;
  sellerVatNumber: string;
}): Promise<{
  uuid: string;
  hash: string;
  previousHash: string;
  qrCode: string;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 1. Get previous hash for chain
  const previousHash = await getLastInvoiceHash();

  // 2. Generate UUID
  const uuid = generateInvoiceUUID();

  // 3. Compute hash
  const canonicalStr = buildInvoiceHashInput({
    uuid,
    invoiceNumber: params.invoiceNumber,
    invoiceDate: params.invoiceDate,
    sellerVatNumber: params.sellerVatNumber,
    totalAmount: params.totalAmount,
    vatAmount: params.vatAmount,
    previousHash,
  });
  const hash = computeInvoiceHash(canonicalStr);

  // 4. Generate QR code
  const qrCode = generateZatcaQr({
    sellerName: params.sellerName,
    vatNumber: params.sellerVatNumber,
    timestamp: new Date(params.invoiceDate).toISOString(),
    totalAmount: params.totalAmount.toFixed(2),
    vatAmount: params.vatAmount.toFixed(2),
    invoiceHash: hash,
  });

  // 5. Store in database (immutable after this point)
  await db.execute(sql`
    UPDATE sales_invoices
    SET
      invoiceUUID       = ${uuid},
      invoiceHash       = ${hash},
      previousHash      = ${previousHash},
      qrCode            = ${qrCode},
      sellerName        = ${params.sellerName},
      sellerVatNumber   = ${params.sellerVatNumber},
      hashGeneratedAt   = NOW()
    WHERE id = ${params.invoiceId}
      AND invoiceHash IS NULL
  `);

  // 6. Add to ZATCA queue (not_submitted by default)
  await db.execute(sql`
    INSERT INTO zatca_queue
      (invoiceId, invoiceUUID, invoiceHash, previousHash, invoiceType, status, zatcaStatus, createdAt)
    VALUES
      (${params.invoiceId}, ${uuid}, ${hash}, ${previousHash}, 'invoice', 'not_submitted', 'not_submitted', NOW())
    ON DUPLICATE KEY UPDATE invoiceUUID = VALUES(invoiceUUID)
  `);

  return { uuid, hash, previousHash, qrCode };
}

/**
 * Verify hash chain integrity for a range of invoices.
 * Returns list of broken chain links.
 */
export async function verifyHashChain(limit = 100): Promise<{
  valid: boolean;
  totalChecked: number;
  brokenLinks: Array<{ invoiceId: number; invoiceNumber: string; expected: string; actual: string }>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [rows] = await db.execute(sql`
    SELECT id, invoiceNumber, invoiceDate, invoiceUUID, invoiceHash, previousHash,
           sellerVatNumber, totalAmount, vatTotal
    FROM sales_invoices
    WHERE invoiceHash IS NOT NULL AND status = 'posted'
    ORDER BY postedAt ASC
    LIMIT ${limit}
  `) as any;

  const brokenLinks: Array<{ invoiceId: number; invoiceNumber: string; expected: string; actual: string }> = [];
  let prevHash = GENESIS_HASH;

  for (const row of rows) {
    // Verify previousHash matches our tracked prevHash
    if (row.previousHash !== prevHash) {
      brokenLinks.push({
        invoiceId: row.id,
        invoiceNumber: row.invoiceNumber,
        expected: prevHash,
        actual: row.previousHash,
      });
    }

    // Recompute hash and verify
    const canonical = buildInvoiceHashInput({
      uuid: row.invoiceUUID,
      invoiceNumber: row.invoiceNumber,
      invoiceDate: row.invoiceDate instanceof Date
        ? row.invoiceDate.toISOString().split("T")[0]
        : String(row.invoiceDate),
      sellerVatNumber: row.sellerVatNumber ?? "",
      totalAmount: Number(row.totalAmount),
      vatAmount: Number(row.vatTotal ?? 0),
      previousHash: row.previousHash,
    });
    const recomputed = computeInvoiceHash(canonical);

    if (recomputed !== row.invoiceHash) {
      brokenLinks.push({
        invoiceId: row.id,
        invoiceNumber: row.invoiceNumber,
        expected: recomputed,
        actual: row.invoiceHash,
      });
    }

    prevHash = row.invoiceHash;
  }

  return {
    valid: brokenLinks.length === 0,
    totalChecked: rows.length,
    brokenLinks,
  };
}

// ─── ZATCA Queue Management ───────────────────────────────────────────────────

export type ZatcaSubmissionStatus =
  | "not_submitted"
  | "pending"
  | "cleared"
  | "reported"
  | "rejected"
  | "error";

/**
 * Get ZATCA queue summary.
 */
export async function getZatcaQueueSummary(): Promise<{
  notSubmitted: number;
  pending: number;
  cleared: number;
  reported: number;
  rejected: number;
  error: number;
  total: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [rows] = await db.execute(sql`
    SELECT zatcaStatus, COUNT(*) as cnt
    FROM zatca_queue
    GROUP BY zatcaStatus
  `) as any;

  const map: Record<string, number> = {};
  for (const r of rows) map[r.zatcaStatus] = Number(r.cnt);

  return {
    notSubmitted: map["not_submitted"] ?? 0,
    pending: map["pending"] ?? 0,
    cleared: map["cleared"] ?? 0,
    reported: map["reported"] ?? 0,
    rejected: map["rejected"] ?? 0,
    error: map["error"] ?? 0,
    total: Object.values(map).reduce((a, b) => a + b, 0),
  };
}

/**
 * Check if ZATCA API is enabled.
 */
export async function isZatcaApiEnabled(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const [rows] = await db.execute(sql`
    SELECT value FROM settings WHERE \`key\` = 'enable_zatca_api' LIMIT 1
  `) as any;

  return rows[0]?.value === "true";
}
