/**
 * POS Wholesale Pricing Setup Script
 * Creates test data: retail customer, wholesale customer, and a product with both prices
 */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("dotenv").config();
import mysql from "mysql2/promise";

const conn = await mysql.createConnection(process.env.DATABASE_URL);

console.log("=== POS Wholesale Pricing — Test Data Setup ===\n");

// Cleanup previous test data
await conn.execute(`DELETE FROM customers WHERE code IN ('POS-RETAIL-TEST', 'POS-WHOLESALE-TEST')`);
await conn.execute(`DELETE FROM products WHERE code = 'POS-PRICE-TEST'`);

// 1. Create retail customer
const [rc] = await conn.execute(`
  INSERT INTO customers (code, nameAr, nameEn, customer_type, isActive, balance, creditLimit, creditBalance)
  VALUES ('POS-RETAIL-TEST', 'عميل تجزئة تجريبي', 'Retail Test Customer', 'retail', 1, 0, 0, 0)
`);
const retailCustomerId = rc.insertId;
console.log(`✅ Retail customer created: ID=${retailCustomerId}, type=retail`);

// 2. Create wholesale customer
const [wc] = await conn.execute(`
  INSERT INTO customers (code, nameAr, nameEn, customer_type, isActive, balance, creditLimit, creditBalance)
  VALUES ('POS-WHOLESALE-TEST', 'عميل جملة تجريبي', 'Wholesale Test Customer', 'wholesale', 1, 0, 0, 0)
`);
const wholesaleCustomerId = wc.insertId;
console.log(`✅ Wholesale customer created: ID=${wholesaleCustomerId}, type=wholesale`);

// 3. Create product with retail=100, wholesale=75
const [prod] = await conn.execute(`
  INSERT INTO products (code, sku, nameAr, nameEn, item_type, base_unit_name, 
    retailPrice, wholesalePrice, costPrice, taxRate, vat_type, isActive, trackInventory)
  VALUES ('POS-PRICE-TEST', 'POS-PRICE-TEST', 'صنف اختبار التسعير', 'Pricing Test Item',
    'stock', 'قطعة', 100.00, 75.00, 50.00, 15, 'STANDARD_15', 1, 1)
`);
const productId = prod.insertId;
console.log(`✅ Product created: ID=${productId}, retail=100, wholesale=75, cost=50`);

// 4. Verify data
const [customers] = await conn.execute(`
  SELECT id, nameAr, customer_type FROM customers 
  WHERE code IN ('POS-RETAIL-TEST', 'POS-WHOLESALE-TEST')
`);
const [products] = await conn.execute(`
  SELECT id, nameAr, retailPrice, wholesalePrice, costPrice FROM products 
  WHERE code = 'POS-PRICE-TEST'
`);

console.log("\n=== Verification ===");
console.log("Customers:", customers);
console.log("Products:", products);

console.log("\n=== SETUP COMPLETE ===");
console.log("Test data ready for POS wholesale pricing proof.");
console.log(`Retail Customer ID: ${retailCustomerId}`);
console.log(`Wholesale Customer ID: ${wholesaleCustomerId}`);
console.log(`Product ID: ${productId}`);
console.log("\nProduct pricing:");
console.log("  Retail price:    100.00 SAR");
console.log("  Wholesale price:  75.00 SAR");
console.log("  Cost price:       50.00 SAR");

await conn.end();
