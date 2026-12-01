import assert from "node:assert/strict";
import { test } from "node:test";
import { SqliteListingRepo } from "../../src/listings/listing-repo.js";
import { SqliteOrderRepo } from "../../src/orders/order-repo.js";
import { SqliteDatabase } from "../../src/persistence/sqlite.js";
import { SqliteUserRepo } from "../../src/users/user-repo.js";

test("SQLite repositories persist and query users, listings, and orders", (t) => {
  const database = new SqliteDatabase(":memory:");
  t.after(() => database.close());
  const users = new SqliteUserRepo(database);
  const listings = new SqliteListingRepo(database);
  const orders = new SqliteOrderRepo(database);

  const seller = {
    id: "u_sqlite_seller",
    displayName: "SQLite Seller",
    role: "seller" as const,
    kycVerified: true,
    createdAt: 1_000,
  };
  const buyer = {
    id: "u_sqlite_buyer",
    displayName: "SQLite Buyer",
    role: "buyer" as const,
    kycVerified: false,
    createdAt: 1_001,
  };
  users.save(seller);
  users.save(buyer);

  const listing = {
    id: "l_sqlite",
    sellerId: seller.id,
    title: "SQLite consultation",
    category: "consulting" as const,
    priceGmv: 500,
    active: true,
    createdAt: 2_000,
  };
  listings.save(listing);

  const order = {
    id: "o_sqlite",
    listingId: listing.id,
    sellerId: seller.id,
    buyerId: buyer.id,
    gmv: 500,
    status: "completed" as const,
    rating: 5,
    isRepeatBuyer: false,
    createdAt: 3_000,
    completedAt: 4_000,
  };
  orders.save(order);

  assert.deepEqual(users.findById(seller.id), seller);
  assert.deepEqual(listings.findById(listing.id), listing);
  assert.deepEqual(listings.listBySeller(seller.id), [listing]);
  assert.deepEqual(orders.findById(order.id), order);
  assert.deepEqual(orders.listByBuyerAndSeller(buyer.id, seller.id), [order]);
});

test("SQLite data is visible through a second repository instance", (t) => {
  const database = new SqliteDatabase(":memory:");
  t.after(() => database.close());
  const first = new SqliteUserRepo(database);
  const user = {
    id: "u_shared",
    displayName: "Shared",
    role: "both" as const,
    kycVerified: false,
    createdAt: 5_000,
  };
  first.save(user);

  const second = new SqliteUserRepo(database);

  assert.deepEqual(second.findById(user.id), user);
});

test("SQLite listActive returns only active listings, newest first", (t) => {
  const database = new SqliteDatabase(":memory:");
  t.after(() => database.close());
  const listings = new SqliteListingRepo(database);
  const base = { sellerId: "u_s", category: "other" as const, priceGmv: 10 };
  listings.save({ ...base, id: "l_old", title: "old", active: true, createdAt: 1_000 });
  listings.save({ ...base, id: "l_new", title: "new", active: true, createdAt: 2_000 });
  listings.save({ ...base, id: "l_off", title: "off", active: false, createdAt: 3_000 });

  assert.deepEqual(listings.listActive(10).map((l) => l.id), ["l_new", "l_old"]);
  assert.deepEqual(listings.listActive(1).map((l) => l.id), ["l_new"]);
});
