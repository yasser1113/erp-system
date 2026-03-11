import mysql from 'mysql2/promise';
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
const conn = await mysql.createConnection(url);
const [rows] = await conn.execute('SHOW COLUMNS FROM products');
const cols = rows.map(r => r.Field);
const needed = ['vat_type','allow_below_cost','max_discount_percent','has_posted_transaction','last_purchase_price','last_sale_date','last_purchase_date','default_warehouse_id'];
const missing = needed.filter(c => !cols.includes(c));
console.log('Missing:', missing.length === 0 ? 'NONE' : missing.join(', '));
console.log('All cols:', cols.join(', '));
await conn.end();
