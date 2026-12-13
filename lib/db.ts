import pg from "pg";

let pool: pg.Pool | undefined;

/** One pool per process. Throws if DATABASE_URL is missing, so it can't be missed. */
export function db(): pg.Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  pool ??= new pg.Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  return pool;
}
