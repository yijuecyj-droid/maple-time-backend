import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryListingRepo } from "../../src/listings/listing-repo.js";
import {
  ListingService,
  type CreateListingInput,
} from "../../src/listings/listing-service.js";
import { FixedClock } from "../../src/shared/clock.js";
import { NotFoundError, ValidationError } from "../../src/shared/errors.js";
import { InMemoryUserRepo } from "../../src/users/user-repo.js";
import { UserService } from "../../src/users/user-service.js";

function createServices(): {
  listings: ListingService;
  users: UserService;
} {
  const clock = new FixedClock(2_000);
  const userRepo = new InMemoryUserRepo();
  return {
    listings: new ListingService(
      new InMemoryListingRepo(),
      userRepo,
      clock,
    ),
    users: new UserService(userRepo, clock),
  };
}

test("createListing creates an active listing for an existing seller", () => {
  const { listings, users } = createServices();
  const seller = users.createUser({ displayName: "Seller", role: "seller" });

  const listing = listings.createListing({
    sellerId: seller.id,
    title: "Logo design",
    category: "design",
    priceGmv: 500,
  });

  assert.ok(listing.id.startsWith("l_"));
  assert.equal(listing.sellerId, seller.id);
  assert.equal(listing.active, true);
  assert.equal(listing.createdAt, 2_000);
});

test("createListing rejects an unknown seller", () => {
  const { listings } = createServices();

  assert.throws(
    () =>
      listings.createListing({
        sellerId: "u_missing",
        title: "Logo design",
        category: "design",
        priceGmv: 500,
      }),
    NotFoundError,
  );
});

test("createListing rejects an empty or overlong title", () => {
  const { listings, users } = createServices();
  const seller = users.createUser({ displayName: "Seller" });

  assert.throws(
    () =>
      listings.createListing({
        sellerId: seller.id,
        title: "",
        category: "other",
        priceGmv: 100,
      }),
    ValidationError,
  );
  assert.throws(
    () =>
      listings.createListing({
        sellerId: seller.id,
        title: "a".repeat(81),
        category: "other",
        priceGmv: 100,
      }),
    ValidationError,
  );
});

test("createListing rejects a zero or negative price", () => {
  const { listings, users } = createServices();
  const seller = users.createUser({ displayName: "Seller" });
  const createAtPrice = (priceGmv: number): void => {
    listings.createListing({
      sellerId: seller.id,
      title: "Consultation",
      category: "consulting",
      priceGmv,
    });
  };

  assert.throws(() => createAtPrice(0), ValidationError);
  assert.throws(() => createAtPrice(-1), ValidationError);
});

test("createListing rejects a category outside the fixed enum", () => {
  const { listings, users } = createServices();
  const seller = users.createUser({ displayName: "Seller" });
  const invalidInput = {
    sellerId: seller.id,
    title: "Invalid category",
    category: "invalid",
    priceGmv: 100,
  } as unknown as CreateListingInput;

  assert.throws(() => listings.createListing(invalidInput), ValidationError);
});

test("listBySeller returns only that seller's listings", () => {
  const { listings, users } = createServices();
  const firstSeller = users.createUser({ displayName: "First" });
  const secondSeller = users.createUser({ displayName: "Second" });
  const firstListing = listings.createListing({
    sellerId: firstSeller.id,
    title: "First service",
    category: "education",
    priceGmv: 200,
  });
  listings.createListing({
    sellerId: secondSeller.id,
    title: "Second service",
    category: "home",
    priceGmv: 300,
  });

  assert.deepEqual(listings.listBySeller(firstSeller.id), [firstListing]);
});

test("getListing throws NotFoundError for a missing listing", () => {
  const { listings } = createServices();

  assert.throws(() => listings.getListing("l_missing"), NotFoundError);
});

test("deactivate marks a listing inactive", () => {
  const { listings, users } = createServices();
  const seller = users.createUser({ displayName: "Seller" });
  const listing = listings.createListing({
    sellerId: seller.id,
    title: "Companionship",
    category: "companionship",
    priceGmv: 100,
  });

  const deactivated = listings.deactivate(listing.id);

  assert.equal(deactivated.active, false);
  assert.equal(listings.getListing(listing.id).active, false);
});

test("listActive returns every seller's active listings, newest first", () => {
  const { listings, users } = createServices();
  const a = users.createUser({ displayName: "Seller A" });
  const b = users.createUser({ displayName: "Seller B" });
  const first = listings.createListing({
    sellerId: a.id, title: "Logo 咨询", category: "design", priceGmv: 80,
  });
  const second = listings.createListing({
    sellerId: b.id, title: "英语陪练", category: "education", priceGmv: 35,
  });
  const closed = listings.createListing({
    sellerId: b.id, title: "已关闭", category: "other", priceGmv: 10,
  });
  listings.deactivate(closed.id);

  const feed = listings.listActive();
  assert.deepEqual(feed.map((l) => l.id), [second.id, first.id]);
});

test("listActive respects the limit", () => {
  const { listings, users } = createServices();
  const s = users.createUser({ displayName: "Seller" });
  for (let i = 0; i < 5; i++) {
    listings.createListing({ sellerId: s.id, title: `摊位 ${i}`, category: "other", priceGmv: 10 });
  }
  assert.equal(listings.listActive(3).length, 3);
});
