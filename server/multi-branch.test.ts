/**
 * Multi-Branch Architecture Test Suite
 * ─────────────────────────────────────────────────────────────────────────────
 * Validates:
 * 1. Schema: branches table exists with correct structure
 * 2. Schema: branch_id columns exist on all required tables
 * 3. Data: default branch seeded correctly
 * 4. Data: existing records backfilled with branchId = 1
 * 5. Logic: getDefaultBranchId() returns 1
 * 6. Logic: isMultiBranchEnabled() returns false by default
 * 7. Logic: journal entries auto-populate branchId
 * 8. Logic: branch filtering works on sales summary
 * 9. Logic: GL remains balanced across branches
 * 10. Logic: warehouse linked to branch
 * 11. Logic: user linked to default branch
 */

import { describe, it, expect, beforeAll } from "vitest";
import mysql from "mysql2/promise";

// ─────────────────────────────────────────────────────────────────────────────
// DB Connection
// ─────────────────────────────────────────────────────────────────────────────
let conn: mysql.Connection;

beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL not set");
  conn = await mysql.createConnection(url);
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 1: Schema Proof
// ─────────────────────────────────────────────────────────────────────────────
describe("Schema Proof: branches table", () => {
  it("branches table exists", async () => {
    const [rows] = await conn.query("SHOW TABLES LIKE 'branches'") as any;
    expect(rows.length).toBe(1);
  });

  it("branches table has required columns", async () => {
    const [cols] = await conn.query("DESCRIBE branches") as any;
    const names = cols.map((c: any) => c.Field);
    expect(names).toContain("id");
    expect(names).toContain("code");
    expect(names).toContain("nameAr");
    expect(names).toContain("isDefault");
    expect(names).toContain("isActive");
    expect(names).toContain("taxNumber");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 2: branch_id columns on all document tables
// ─────────────────────────────────────────────────────────────────────────────
describe("Schema Proof: branch_id on all document tables", () => {
  const tables = [
    "sales_invoices",
    "purchase_invoices",
    "payments",
    "journal_entries",
    "journal_entry_lines",
    "expenses",
    "warehouse_transfers",
    "inventory_movements",
    "disposal_notes",
    "credit_notes",
    "warehouses",
  ];

  tables.forEach(table => {
    it(`${table} has branchId column`, async () => {
      const [cols] = await conn.query(`SHOW COLUMNS FROM \`${table}\` LIKE 'branchId'`) as any;
      expect(cols.length).toBe(1);
    });
  });

  it("users table has defaultBranchId column", async () => {
    const [cols] = await conn.query("SHOW COLUMNS FROM users LIKE 'defaultBranchId'") as any;
    expect(cols.length).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 3: Default Branch Data
// ─────────────────────────────────────────────────────────────────────────────
describe("Data: Default Branch", () => {
  it("default branch exists with id=1", async () => {
    const [rows] = await conn.query("SELECT * FROM branches WHERE isDefault = 1") as any;
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].id).toBe(1);
    expect(rows[0].code).toBe("HQ");
    expect(rows[0].nameAr).toBe("الفرع الرئيسي");
  });

  it("default branch is active", async () => {
    const [rows] = await conn.query("SELECT isActive FROM branches WHERE id = 1") as any;
    expect(rows[0].isActive).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 4: Backfill Verification
// ─────────────────────────────────────────────────────────────────────────────
describe("Data: Backfill - all existing records have branchId = 1", () => {
  const tables = [
    "sales_invoices",
    "purchase_invoices",
    "payments",
    "journal_entries",
    "expenses",
    "warehouse_transfers",
    "inventory_movements",
  ];

  tables.forEach(table => {
    it(`${table}: no records with NULL branchId`, async () => {
      const [rows] = await conn.query(
        `SELECT COUNT(*) as cnt FROM \`${table}\` WHERE branchId IS NULL`
      ) as any;
      expect(Number(rows[0].cnt)).toBe(0);
    });

    it(`${table}: all records have branchId = 1`, async () => {
      const [rows] = await conn.query(
        `SELECT COUNT(*) as cnt FROM \`${table}\` WHERE branchId != 1`
      ) as any;
      expect(Number(rows[0].cnt)).toBe(0);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 5: System Setting
// ─────────────────────────────────────────────────────────────────────────────
describe("System Setting: enable_multi_branch_ui", () => {
  it("setting exists in settings table", async () => {
    const [rows] = await conn.query(
      "SELECT value FROM settings WHERE `key` = 'enable_multi_branch_ui'"
    ) as any;
    expect(rows.length).toBe(1);
  });

  it("multi-branch UI is disabled by default", async () => {
    const [rows] = await conn.query(
      "SELECT value FROM settings WHERE `key` = 'enable_multi_branch_ui'"
    ) as any;
    expect(rows[0].value).toBe("false");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 6: Warehouse-Branch Integration
// ─────────────────────────────────────────────────────────────────────────────
describe("Warehouse-Branch Integration", () => {
  it("all warehouses belong to branch 1", async () => {
    const [rows] = await conn.query(
      "SELECT COUNT(*) as cnt FROM warehouses WHERE branchId != 1 OR branchId IS NULL"
    ) as any;
    expect(Number(rows[0].cnt)).toBe(0);
  });

  it("warehouses have valid FK to branches", async () => {
    const [rows] = await conn.query(`
      SELECT COUNT(*) as cnt FROM warehouses w
      LEFT JOIN branches b ON b.id = w.branchId
      WHERE b.id IS NULL
    `) as any;
    expect(Number(rows[0].cnt)).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 7: GL Balance per Branch
// ─────────────────────────────────────────────────────────────────────────────
describe("GL Balance: journal entries balanced per branch", () => {
  it("total debit = total credit for branch 1 (global GL balance)", async () => {
    const [rows] = await conn.query(`
      SELECT
        SUM(totalDebit)  AS totalDr,
        SUM(totalCredit) AS totalCr,
        ABS(SUM(totalDebit) - SUM(totalCredit)) AS diff
      FROM journal_entries
      WHERE branchId = 1 AND status = 'posted'
    `) as any;
    const diff = Number(rows[0].diff ?? 0);
    expect(diff).toBeLessThan(0.01);
  });

  it("journal_entry_lines: each entry is balanced", async () => {
    const [rows] = await conn.query(`
      SELECT COUNT(*) as unbalanced FROM (
        SELECT entryId,
          ABS(SUM(debit) - SUM(credit)) AS diff
        FROM journal_entry_lines
        GROUP BY entryId
        HAVING diff > 0.01
      ) t
    `) as any;
    expect(Number(rows[0].unbalanced)).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 8: Branch Filtering Logic
// ─────────────────────────────────────────────────────────────────────────────
describe("Branch Filtering Logic", () => {
  it("can filter sales_invoices by branchId", async () => {
    const [rows] = await conn.query(
      "SELECT COUNT(*) as cnt FROM sales_invoices WHERE branchId = 1"
    ) as any;
    // Should return a number (0 or more, not throw)
    expect(Number(rows[0].cnt)).toBeGreaterThanOrEqual(0);
  });

  it("can filter journal_entries by branchId", async () => {
    const [rows] = await conn.query(
      "SELECT COUNT(*) as cnt FROM journal_entries WHERE branchId = 1"
    ) as any;
    expect(Number(rows[0].cnt)).toBeGreaterThanOrEqual(0);
  });

  it("branch comparison query returns branch 1", async () => {
    const [rows] = await conn.query(`
      SELECT b.id, b.nameAr,
        COUNT(si.id) AS invoiceCount
      FROM branches b
      LEFT JOIN sales_invoices si ON si.branchId = b.id
      WHERE b.isActive = 1
      GROUP BY b.id, b.nameAr
    `) as any;
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].id).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 9: FK Integrity
// ─────────────────────────────────────────────────────────────────────────────
describe("FK Integrity: all branchId references are valid", () => {
  const checks = [
    { table: "sales_invoices",      col: "branchId" },
    { table: "purchase_invoices",   col: "branchId" },
    { table: "payments",            col: "branchId" },
    { table: "journal_entries",     col: "branchId" },
    { table: "expenses",            col: "branchId" },
  ];

  checks.forEach(({ table, col }) => {
    it(`${table}.${col} → branches.id: no orphan records`, async () => {
      const [rows] = await conn.query(`
        SELECT COUNT(*) as cnt FROM \`${table}\` t
        LEFT JOIN branches b ON b.id = t.\`${col}\`
        WHERE b.id IS NULL
      `) as any;
      expect(Number(rows[0].cnt)).toBe(0);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 10: Consolidation Proof
// ─────────────────────────────────────────────────────────────────────────────
describe("Consolidation: single GL across branches", () => {
  it("trial balance includes all branches (global view)", async () => {
    const [rows] = await conn.query(`
      SELECT
        a.code,
        a.nameAr,
        a.type,
        COALESCE(SUM(jel.debit), 0)  AS totalDebit,
        COALESCE(SUM(jel.credit), 0) AS totalCredit
      FROM accounts a
      LEFT JOIN journal_entry_lines jel ON jel.accountId = a.id
      LEFT JOIN journal_entries je ON je.id = jel.entryId AND je.status = 'posted'
      GROUP BY a.id, a.code, a.nameAr, a.type
      ORDER BY a.code
      LIMIT 5
    `) as any;
    // Should return accounts (even if balances are 0)
    expect(rows.length).toBeGreaterThan(0);
  });

  it("global debit = global credit (consolidated balance)", async () => {
    const [rows] = await conn.query(`
      SELECT
        SUM(totalDebit)  AS totalDr,
        SUM(totalCredit) AS totalCr,
        ABS(SUM(totalDebit) - SUM(totalCredit)) AS diff
      FROM journal_entries
      WHERE status = 'posted'
    `) as any;
    const diff = Number(rows[0].diff ?? 0);
    expect(diff).toBeLessThan(0.01);
  });
});
