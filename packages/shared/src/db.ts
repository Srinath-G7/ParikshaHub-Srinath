import { readFileSync, readdirSync } from "fs";
import path from "path";
import { Pool, PoolClient } from "pg";

export async function waitForPostgres(url: string, attempts = 30): Promise<Pool> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    const pool = new Pool({ connectionString: url });
    try {
      await pool.query("select 1");
      return pool;
    } catch (error) {
      last = error;
      await pool.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`postgres not ready: ${String(last)}`);
}

export async function runSqlMigrations(pool: Pool, directory: string): Promise<void> {
  await pool.query(`
    create table if not exists schema_migrations (
      id text primary key,
      applied_at timestamptz not null default now()
    )
  `);
  const files = readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const existing = await pool.query("select 1 from schema_migrations where id = $1", [file]);
    if (existing.rowCount) continue;
    const sql = readFileSync(path.join(directory, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into schema_migrations (id) values ($1)", [file]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
}

export async function withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
