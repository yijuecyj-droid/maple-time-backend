import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('buyer', 'seller', 'both')),
    kyc_verified INTEGER NOT NULL CHECK (kyc_verified IN (0, 1)),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (
      category IN ('design', 'education', 'companionship', 'home', 'consulting', 'other')
    ),
    price_gmv REAL NOT NULL,
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS listings_seller_id_idx
    ON listings(seller_id);

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    gmv REAL NOT NULL,
    status TEXT NOT NULL CHECK (
      status IN ('created', 'completed', 'cancelled_by_seller', 'refunded')
    ),
    rating REAL,
    is_repeat_buyer INTEGER NOT NULL CHECK (is_repeat_buyer IN (0, 1)),
    created_at INTEGER NOT NULL,
    completed_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS orders_buyer_seller_idx
    ON orders(buyer_id, seller_id);
`;

export class SqliteDatabase {
  readonly connection: Database.Database;

  constructor(filename = resolveDatabasePath()) {
    if (filename !== ":memory:") {
      mkdirSync(dirname(resolve(filename)), { recursive: true });
    }
    this.connection = new Database(filename);
    this.connection.pragma("foreign_keys = ON");
    this.connection.exec(SCHEMA);
  }

  close(): void {
    if (this.connection.open) {
      this.connection.close();
    }
  }
}

export function resolveDatabasePath(
  env: { DB_PATH?: string } = process.env,
  cwd = process.cwd(),
): string {
  const configuredPath = env.DB_PATH?.trim();
  return resolve(cwd, configuredPath || "maple-time.sqlite");
}

export function createDefaultSqliteDatabase(): SqliteDatabase {
  return new SqliteDatabase();
}

export function useSqliteRepositories(): boolean {
  return process.env.REPO === "sqlite";
}
