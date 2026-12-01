import {
  createDefaultSqliteDatabase,
  SqliteDatabase,
} from "../persistence/sqlite.js";
import type { Listing } from "./listing.js";

export interface ListingRepo {
  save(listing: Listing): Listing;
  findById(id: string): Listing | undefined;
  listBySeller(sellerId: string): Listing[];
  /** Active listings, newest first. */
  listActive(limit: number): Listing[];
}

interface ListingRow {
  id: string;
  seller_id: string;
  title: string;
  category: string;
  price_gmv: number;
  active: number;
  created_at: number;
}

function rowToListing(row: ListingRow): Listing {
  return {
    id: row.id,
    sellerId: row.seller_id,
    title: row.title,
    category: row.category as Listing["category"],
    priceGmv: row.price_gmv,
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

export class SqliteListingRepo implements ListingRepo {
  constructor(
    private readonly database: SqliteDatabase = createDefaultSqliteDatabase(),
  ) {}

  save(listing: Listing): Listing {
    this.database.connection
      .prepare<[string, string, string, string, number, number, number]>(`
        INSERT INTO listings (
          id, seller_id, title, category, price_gmv, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          seller_id = excluded.seller_id,
          title = excluded.title,
          category = excluded.category,
          price_gmv = excluded.price_gmv,
          active = excluded.active,
          created_at = excluded.created_at
      `)
      .run(
        listing.id,
        listing.sellerId,
        listing.title,
        listing.category,
        listing.priceGmv,
        listing.active ? 1 : 0,
        listing.createdAt,
      );
    return listing;
  }

  findById(id: string): Listing | undefined {
    const row = this.database.connection
      .prepare<[string], ListingRow>(`
        SELECT id, seller_id, title, category, price_gmv, active, created_at
        FROM listings
        WHERE id = ?
      `)
      .get(id);
    return row === undefined ? undefined : rowToListing(row);
  }

  listBySeller(sellerId: string): Listing[] {
    return this.database.connection
      .prepare<[string], ListingRow>(`
        SELECT id, seller_id, title, category, price_gmv, active, created_at
        FROM listings
        WHERE seller_id = ?
        ORDER BY rowid
      `)
      .all(sellerId)
      .map(rowToListing);
  }

  listActive(limit: number): Listing[] {
    return this.database.connection
      .prepare<[number], ListingRow>(`
        SELECT id, seller_id, title, category, price_gmv, active, created_at
        FROM listings
        WHERE active = 1
        ORDER BY created_at DESC, rowid DESC
        LIMIT ?
      `)
      .all(limit)
      .map(rowToListing);
  }
}

class MapListingRepo implements ListingRepo {
  private readonly listings = new Map<string, Listing>();

  save(listing: Listing): Listing {
    this.listings.set(listing.id, listing);
    return listing;
  }

  findById(id: string): Listing | undefined {
    return this.listings.get(id);
  }

  listBySeller(sellerId: string): Listing[] {
    return [...this.listings.values()].filter(
      (listing) => listing.sellerId === sellerId,
    );
  }

  listActive(limit: number): Listing[] {
    return [...this.listings.values()]
      .filter((listing) => listing.active)
      .reverse()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }
}

export class InMemoryListingRepo implements ListingRepo {
  private readonly implementation: ListingRepo = new MapListingRepo();

  save(listing: Listing): Listing {
    return this.implementation.save(listing);
  }

  findById(id: string): Listing | undefined {
    return this.implementation.findById(id);
  }

  listBySeller(sellerId: string): Listing[] {
    return this.implementation.listBySeller(sellerId);
  }

  listActive(limit: number): Listing[] {
    return this.implementation.listActive(limit);
  }
}
