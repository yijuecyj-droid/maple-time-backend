import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryListingRepo } from "../../src/listings/listing-repo.js";
import { ListingService } from "../../src/listings/listing-service.js";
import { InMemoryOrderRepo } from "../../src/orders/order-repo.js";
import { OrderService } from "../../src/orders/order-service.js";
import { FixedClock } from "../../src/shared/clock.js";
import { NotFoundError, ValidationError } from "../../src/shared/errors.js";
import { InMemoryUserRepo } from "../../src/users/user-repo.js";
import { UserService } from "../../src/users/user-service.js";

function createServices(): {
  clock: FixedClock;
  listings: ListingService;
  orders: OrderService;
  users: UserService;
} {
  const clock = new FixedClock(3_000);
  const userRepo = new InMemoryUserRepo();
  const listingRepo = new InMemoryListingRepo();
  return {
    clock,
    listings: new ListingService(listingRepo, userRepo, clock),
    orders: new OrderService(
      new InMemoryOrderRepo(),
      listingRepo,
      userRepo,
      clock,
    ),
    users: new UserService(userRepo, clock),
  };
}

function createOrderFixture(priceGmv = 500) {
  const services = createServices();
  const seller = services.users.createUser({
    displayName: "Seller",
    role: "seller",
  });
  const buyer = services.users.createUser({
    displayName: "Buyer",
    role: "buyer",
  });
  const listing = services.listings.createListing({
    sellerId: seller.id,
    title: "Design help",
    category: "design",
    priceGmv,
  });
  return { ...services, buyer, listing, seller };
}

test("placeOrder creates an order and snapshots the listing price", () => {
  const { buyer, listing, orders, seller } = createOrderFixture(650);

  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });

  assert.ok(order.id.startsWith("o_"));
  assert.equal(order.status, "created");
  assert.equal(order.gmv, 650);
  assert.equal(order.sellerId, seller.id);
  assert.equal(order.isRepeatBuyer, false);
  assert.equal(order.createdAt, 3_000);
});

test("placeOrder rejects a missing listing or buyer", () => {
  const { buyer, listing, orders } = createOrderFixture();

  assert.throws(
    () => orders.placeOrder({ listingId: "l_missing", buyerId: buyer.id }),
    NotFoundError,
  );
  assert.throws(
    () => orders.placeOrder({ listingId: listing.id, buyerId: "u_missing" }),
    NotFoundError,
  );
});

test("placeOrder rejects an order where buyer equals seller", () => {
  const { listing, orders, seller } = createOrderFixture();

  assert.throws(
    () => orders.placeOrder({ listingId: listing.id, buyerId: seller.id }),
    ValidationError,
  );
});

test("placeOrder rejects an inactive listing", () => {
  const { buyer, listing, listings, orders } = createOrderFixture();
  listings.deactivate(listing.id);

  assert.throws(
    () => orders.placeOrder({ listingId: listing.id, buyerId: buyer.id }),
    ValidationError,
  );
});

test("completeOrder completes a created order and records completedAt", () => {
  const { buyer, clock, listing, orders } = createOrderFixture();
  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });
  clock.set(4_000);

  const completed = orders.completeOrder(order.id);

  assert.equal(completed.status, "completed");
  assert.equal(completed.completedAt, 4_000);
  assert.throws(() => orders.completeOrder(order.id), ValidationError);
});

test("a second order after a completed order is marked as repeat", () => {
  const { buyer, listing, orders } = createOrderFixture();
  const first = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });
  orders.completeOrder(first.id);

  const second = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });
  const completedSecond = orders.completeOrder(second.id);

  assert.equal(completedSecond.isRepeatBuyer, true);
});

test("refundOrder rejects created orders and refunds completed orders", () => {
  const { buyer, listing, orders } = createOrderFixture();
  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });

  assert.throws(() => orders.refundOrder(order.id), ValidationError);

  orders.completeOrder(order.id);
  assert.equal(orders.refundOrder(order.id).status, "refunded");
});

test("rateOrder accepts 1–5 only on completed orders", () => {
  const { buyer, listing, orders } = createOrderFixture();
  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });

  assert.throws(() => orders.rateOrder(order.id, 5), ValidationError);
  orders.completeOrder(order.id);
  assert.throws(() => orders.rateOrder(order.id, 6), ValidationError);
  assert.equal(orders.rateOrder(order.id, 5).rating, 5);
});

test("cancelOrder cancels a created order and prevents completion", () => {
  const { buyer, listing, orders } = createOrderFixture();
  const order = orders.placeOrder({
    listingId: listing.id,
    buyerId: buyer.id,
  });

  assert.equal(orders.cancelOrder(order.id).status, "cancelled_by_seller");
  assert.throws(() => orders.completeOrder(order.id), ValidationError);
});
