import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryListingRepo } from "../../src/listings/listing-repo.js";
import { ListingService } from "../../src/listings/listing-service.js";
import { OrderLeveling } from "../../src/orders/order-leveling.js";
import { InMemoryOrderRepo } from "../../src/orders/order-repo.js";
import { OrderService } from "../../src/orders/order-service.js";
import type { Order } from "../../src/orders/order.js";
import { FixedClock } from "../../src/shared/clock.js";
import { InMemoryUserRepo } from "../../src/users/user-repo.js";
import { UserService } from "../../src/users/user-service.js";

const DAY_MS = 24 * 60 * 60 * 1_000;
const COMPLETED_AT = 1_000;

function completedOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "o_completed",
    listingId: "l_listing",
    sellerId: "u_seller",
    buyerId: "u_buyer",
    gmv: 500,
    status: "completed",
    rating: 5,
    isRepeatBuyer: true,
    createdAt: 0,
    completedAt: COMPLETED_AT,
    ...overrides,
  };
}

test("settles 75 EXP for a ¥500 five-star repeat order", () => {
  const leveling = new OrderLeveling(new InMemoryOrderRepo());
  const order = completedOrder();

  leveling.onOrderComplete(order);
  const touched = leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  assert.equal(touched.has(order.sellerId), true);
  assert.deepEqual(leveling.getExpTotals(order.sellerId), {
    total: 75,
    tx: 75,
    aux: 0,
  });
});

test("a self-deal grants no EXP", () => {
  const leveling = new OrderLeveling(new InMemoryOrderRepo());
  const order = completedOrder({ buyerId: "u_seller" });

  leveling.onOrderComplete(order);
  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  assert.equal(leveling.getExpTotals(order.sellerId).total, 0);
});

test("a refunded order is discarded at settlement", () => {
  const repo = new InMemoryOrderRepo();
  const leveling = new OrderLeveling(repo);
  const completed = completedOrder();
  repo.save(completed);
  leveling.onOrderComplete(completed);
  const refunded: Order = { ...completed, status: "refunded" };
  repo.save(refunded);
  leveling.onOrderRefund(refunded);

  const touched = leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  assert.equal(touched.has(completed.sellerId), false);
  assert.equal(leveling.getExpTotals(completed.sellerId).total, 0);
});

test("a seller's mentor receives 15 percent after settlement", () => {
  const leveling = new OrderLeveling(new InMemoryOrderRepo());
  const order = completedOrder({
    gmv: 1_000,
    rating: undefined,
    isRepeatBuyer: false,
  });
  leveling.setMentor(order.sellerId, "u_mentor", 0);

  leveling.onOrderComplete(order);
  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  assert.equal(leveling.getExpTotals(order.sellerId).total, 100);
  assert.equal(leveling.getExpTotals("u_mentor").total, 15);
});

test("getLevel returns 新手 for a fresh seller", () => {
  const leveling = new OrderLeveling(new InMemoryOrderRepo());

  assert.equal(leveling.getLevel("u_fresh").name, "新手");
});

test("OrderService completion and refund drive the injected adapter", () => {
  const clock = new FixedClock(COMPLETED_AT);
  const userRepo = new InMemoryUserRepo();
  const listingRepo = new InMemoryListingRepo();
  const orderRepo = new InMemoryOrderRepo();
  const leveling = new OrderLeveling(orderRepo);
  const users = new UserService(userRepo, clock);
  const listings = new ListingService(listingRepo, userRepo, clock);
  const orders = new OrderService(
    orderRepo,
    listingRepo,
    userRepo,
    clock,
    leveling,
  );
  const seller = users.createUser({ displayName: "Seller" });
  const buyer = users.createUser({ displayName: "Buyer" });
  const listing = listings.createListing({
    sellerId: seller.id,
    title: "Consulting",
    category: "consulting",
    priceGmv: 500,
  });
  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });

  orders.completeOrder(order.id);
  orders.refundOrder(order.id);
  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  assert.equal(leveling.getExpTotals(seller.id).total, 0);
});

// ---------- production-readiness fixes ----------

function buildFlow() {
  const clock = new FixedClock(COMPLETED_AT);
  const userRepo = new InMemoryUserRepo();
  const listingRepo = new InMemoryListingRepo();
  const orderRepo = new InMemoryOrderRepo();
  const leveling = new OrderLeveling(orderRepo);
  const users = new UserService(userRepo, clock);
  const listings = new ListingService(listingRepo, userRepo, clock);
  const orders = new OrderService(orderRepo, listingRepo, userRepo, clock, leveling);
  const seller = users.createUser({ displayName: "Seller" });
  const buyer = users.createUser({ displayName: "Buyer" });
  const listing = listings.createListing({
    sellerId: seller.id,
    title: "Consulting",
    category: "consulting",
    priceGmv: 500,
  });
  return { orderRepo, leveling, orders, seller, buyer, listing };
}

test("a rating given after completion still earns its 5-star bonus", () => {
  const { leveling, orders, seller, buyer, listing } = buildFlow();
  const order = orders.placeOrder({ listingId: listing.id, buyerId: buyer.id });

  orders.completeOrder(order.id); // completed without a rating
  orders.rateOrder(order.id, 5); // rated afterwards, as the real UI does
  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);

  // 50 base × (1.0 + 0.3 five-star) = 65
  assert.equal(leveling.getExpTotals(seller.id).total, 65);
});

test("EXP is rebuilt from stored orders after a restart", () => {
  const { orderRepo, leveling, orders, seller, buyer, listing } = buildFlow();
  const order = orders.placeOrder({ listingId: listing.id, buyerId: buyer.id });
  orders.completeOrder(order.id);
  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);
  assert.equal(leveling.getExpTotals(seller.id).total, 50);

  // simulate a redeploy: fresh adapter over the same persistent repo
  const restarted = new OrderLeveling(orderRepo);
  assert.equal(restarted.getExpTotals(seller.id).total, 0);
  assert.equal(restarted.hydrate(), 1);
  restarted.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);
  assert.equal(restarted.getExpTotals(seller.id).total, 50);
});

test("settlement is idempotent — running it twice does not double EXP", () => {
  const { leveling, orders, seller, buyer, listing } = buildFlow();
  const order = orders.placeOrder({ listingId: listing.id, buyerId: buyer.id });
  orders.completeOrder(order.id);

  leveling.runDailySettlement(COMPLETED_AT + 7 * DAY_MS);
  leveling.runDailySettlement(COMPLETED_AT + 8 * DAY_MS);

  assert.equal(leveling.getExpTotals(seller.id).total, 50);
});

test("EXP stays pending until the hold period has passed", () => {
  const { leveling, orders, seller, buyer, listing } = buildFlow();
  const order = orders.placeOrder({ listingId: listing.id, buyerId: buyer.id });
  orders.completeOrder(order.id);

  leveling.runDailySettlement(COMPLETED_AT + 3 * DAY_MS);
  assert.equal(leveling.getExpTotals(seller.id).total, 0);
});

test("hold days are configurable (e.g. 0 for a demo environment)", () => {
  const leveling = new OrderLeveling(new InMemoryOrderRepo(), { holdDays: 0 });
  leveling.onOrderComplete(completedOrder({ rating: undefined, isRepeatBuyer: false }));

  leveling.runDailySettlement(COMPLETED_AT);
  assert.equal(leveling.getExpTotals("u_seller").total, 50);
});
