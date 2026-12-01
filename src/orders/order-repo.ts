import {
  createDefaultSqliteDatabase,
  SqliteDatabase,
} from "../persistence/sqlite.js";
import type { Order } from "./order.js";

export interface OrderRepo {
  save(order: Order): Order;
  findById(id: string): Order | undefined;
  listByBuyerAndSeller(buyerId: string, sellerId: string): Order[];
  /** All orders, oldest first. Used to rebuild leveling state on startup. */
  listAll(): Order[];
}

interface OrderRow {
  id: string;
  listing_id: string;
  seller_id: string;
  buyer_id: string;
  gmv: number;
  status: string;
  rating: number | null;
  is_repeat_buyer: number;
  created_at: number;
  completed_at: number | null;
}

function rowToOrder(row: OrderRow): Order {
  return {
    id: row.id,
    listingId: row.listing_id,
    sellerId: row.seller_id,
    buyerId: row.buyer_id,
    gmv: row.gmv,
    status: row.status as Order["status"],
    isRepeatBuyer: row.is_repeat_buyer === 1,
    createdAt: row.created_at,
    ...(row.rating === null ? {} : { rating: row.rating }),
    ...(row.completed_at === null ? {} : { completedAt: row.completed_at }),
  };
}

export class SqliteOrderRepo implements OrderRepo {
  constructor(
    private readonly database: SqliteDatabase = createDefaultSqliteDatabase(),
  ) {}

  save(order: Order): Order {
    this.database.connection
      .prepare<[
        string,
        string,
        string,
        string,
        number,
        string,
        number | null,
        number,
        number,
        number | null,
      ]>(`
        INSERT INTO orders (
          id, listing_id, seller_id, buyer_id, gmv, status, rating,
          is_repeat_buyer, created_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          listing_id = excluded.listing_id,
          seller_id = excluded.seller_id,
          buyer_id = excluded.buyer_id,
          gmv = excluded.gmv,
          status = excluded.status,
          rating = excluded.rating,
          is_repeat_buyer = excluded.is_repeat_buyer,
          created_at = excluded.created_at,
          completed_at = excluded.completed_at
      `)
      .run(
        order.id,
        order.listingId,
        order.sellerId,
        order.buyerId,
        order.gmv,
        order.status,
        order.rating ?? null,
        order.isRepeatBuyer ? 1 : 0,
        order.createdAt,
        order.completedAt ?? null,
      );
    return order;
  }

  findById(id: string): Order | undefined {
    const row = this.database.connection
      .prepare<[string], OrderRow>(`
        SELECT id, listing_id, seller_id, buyer_id, gmv, status, rating,
               is_repeat_buyer, created_at, completed_at
        FROM orders
        WHERE id = ?
      `)
      .get(id);
    return row === undefined ? undefined : rowToOrder(row);
  }

  listByBuyerAndSeller(buyerId: string, sellerId: string): Order[] {
    return this.database.connection
      .prepare<[string, string], OrderRow>(`
        SELECT id, listing_id, seller_id, buyer_id, gmv, status, rating,
               is_repeat_buyer, created_at, completed_at
        FROM orders
        WHERE buyer_id = ? AND seller_id = ?
        ORDER BY rowid
      `)
      .all(buyerId, sellerId)
      .map(rowToOrder);
  }

  listAll(): Order[] {
    return this.database.connection
      .prepare<[], OrderRow>(`
        SELECT id, listing_id, seller_id, buyer_id, gmv, status, rating,
               is_repeat_buyer, created_at, completed_at
        FROM orders
        ORDER BY rowid
      `)
      .all()
      .map(rowToOrder);
  }
}

class MapOrderRepo implements OrderRepo {
  private readonly orders = new Map<string, Order>();

  save(order: Order): Order {
    this.orders.set(order.id, order);
    return order;
  }

  findById(id: string): Order | undefined {
    return this.orders.get(id);
  }

  listByBuyerAndSeller(buyerId: string, sellerId: string): Order[] {
    return [...this.orders.values()].filter(
      (order) => order.buyerId === buyerId && order.sellerId === sellerId,
    );
  }

  listAll(): Order[] {
    return [...this.orders.values()];
  }
}

export class InMemoryOrderRepo implements OrderRepo {
  private readonly implementation: OrderRepo = new MapOrderRepo();

  save(order: Order): Order {
    return this.implementation.save(order);
  }

  findById(id: string): Order | undefined {
    return this.implementation.findById(id);
  }

  listByBuyerAndSeller(buyerId: string, sellerId: string): Order[] {
    return this.implementation.listByBuyerAndSeller(buyerId, sellerId);
  }

  listAll(): Order[] {
    return this.implementation.listAll();
  }
}
