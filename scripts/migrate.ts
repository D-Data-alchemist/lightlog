/** Creates the table. Safe to run more than once. */
import { readFileSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
});
await client.connect();
await client.query(readFileSync(new URL("../lib/schema.sql", import.meta.url), "utf8"));
await client.end();
console.log("Database is ready.");
