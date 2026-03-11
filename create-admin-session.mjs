import { SignJWT } from "jose";
import mysql from "mysql2/promise";

const JWT_SECRET = "erp_jwt_secret_key_2024_manus";
const OPEN_ID = "admin-local-user";
const APP_ID = "erp-system-local";

// Create JWT token
const secretKey = new TextEncoder().encode(JWT_SECRET);
const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
const issuedAt = Date.now();
const expirationSeconds = Math.floor((issuedAt + ONE_YEAR_MS) / 1000);

const token = await new SignJWT({
  openId: OPEN_ID,
  appId: APP_ID,
  name: "Admin",
})
  .setProtectedHeader({ alg: "HS256", typ: "JWT" })
  .setExpirationTime(expirationSeconds)
  .sign(secretKey);

console.log("JWT Token:", token);

// Insert user into DB
const conn = await mysql.createConnection({
  host: "localhost",
  user: "erp_user",
  password: "erp_pass123",
  database: "erp_system",
});

try {
  await conn.execute(
    `INSERT INTO users (openId, name, email, loginMethod, lastSignedIn, role, isActive, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, NOW(), ?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE name=VALUES(name), lastSignedIn=NOW()`,
    [OPEN_ID, "Admin", "admin@erp.local", "local", "admin", 1]
  );
  console.log("User created/updated in DB");
} catch (e) {
  console.error("DB Error:", e.message);
}

await conn.end();
