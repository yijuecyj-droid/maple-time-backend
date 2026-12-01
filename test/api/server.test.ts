import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import {
  createApiDependencies,
  createServer,
  type ApiDependencies,
  type ServerOptions,
} from "../../src/api/server.js";
import { FixedClock } from "../../src/shared/clock.js";

const DAY_MS = 24 * 60 * 60 * 1_000;

async function startServer(options: ServerOptions = {}): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
  deps: ApiDependencies;
}> {
  const clock = new FixedClock(10_000);
  const deps = createApiDependencies(clock);
  const server = createServer(deps, options);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    deps,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function postJson<T>(
  baseUrl: string,
  path: string,
  body: unknown,
): Promise<{ response: Response; value: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { response, value: (await response.json()) as T };
}

test("full HTTP happy path settles EXP and exposes the seller level", async (t) => {
  const app = await startServer();
  t.after(app.close);

  const sellerResult = await postJson<{ id: string }>(app.baseUrl, "/users", {
    displayName: "Seller",
    role: "seller",
  });
  assert.equal(sellerResult.response.status, 201);
  const buyerResult = await postJson<{ id: string }>(app.baseUrl, "/users", {
    displayName: "Buyer",
    role: "buyer",
  });
  assert.equal(buyerResult.response.status, 201);

  const listingResult = await postJson<{ id: string; active: boolean }>(
    app.baseUrl,
    "/listings",
    {
      sellerId: sellerResult.value.id,
      title: "Design help",
      category: "design",
      priceGmv: 500,
    },
  );
  assert.equal(listingResult.response.status, 201);
  assert.equal(listingResult.value.active, true);

  const listingResponse = await fetch(
    `${app.baseUrl}/listings/${listingResult.value.id}`,
  );
  assert.equal(listingResponse.status, 200);
  const sellerListingsResponse = await fetch(
    `${app.baseUrl}/sellers/${sellerResult.value.id}/listings`,
  );
  assert.equal(sellerListingsResponse.status, 200);
  const sellerListings = (await sellerListingsResponse.json()) as Array<{
    id: string;
  }>;
  assert.deepEqual(sellerListings.map((listing) => listing.id), [
    listingResult.value.id,
  ]);

  const orderResult = await postJson<{ id: string; status: string }>(
    app.baseUrl,
    "/orders",
    {
      listingId: listingResult.value.id,
      buyerId: buyerResult.value.id,
    },
  );
  assert.equal(orderResult.response.status, 201);
  assert.equal(orderResult.value.status, "created");
  const completedResult = await postJson<{ status: string }>(
    app.baseUrl,
    `/orders/${orderResult.value.id}/complete`,
    {},
  );
  assert.equal(completedResult.response.status, 200);
  assert.equal(completedResult.value.status, "completed");
  const ratedResult = await postJson<{ rating: number }>(
    app.baseUrl,
    `/orders/${orderResult.value.id}/rate`,
    { rating: 5 },
  );
  assert.equal(ratedResult.response.status, 200);
  assert.equal(ratedResult.value.rating, 5);

  app.deps.leveling.runDailySettlement(10_000 + 7 * DAY_MS);
  const levelResponse = await fetch(
    `${app.baseUrl}/users/${sellerResult.value.id}/level`,
  );
  assert.equal(levelResponse.status, 200);
  const level = (await levelResponse.json()) as {
    name: string;
    totalExp: number;
  };
  assert.equal(level.name, "新手");
  assert.ok(level.totalExp > 0);
});

test("POST /users with an empty displayName returns 400", async (t) => {
  const app = await startServer();
  t.after(app.close);

  const result = await postJson<{ error: string }>(app.baseUrl, "/users", {
    displayName: "",
  });

  assert.equal(result.response.status, 400);
  assert.match(result.value.error, /displayName/);
});

test("GET /users/unknown returns 404", async (t) => {
  const app = await startServer();
  t.after(app.close);

  const response = await fetch(`${app.baseUrl}/users/unknown`);
  const body = (await response.json()) as { error: string };

  assert.equal(response.status, 404);
  assert.match(body.error, /not found/);
});

test("allows the local frontend CORS preflight", async (t) => {
  const app = await startServer();
  t.after(app.close);

  const response = await fetch(`${app.baseUrl}/users`, {
    method: "OPTIONS",
    headers: {
      origin: "http://localhost:5173",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  });

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );
  assert.match(response.headers.get("access-control-allow-methods") ?? "", /POST/);
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /content-type/i);
});

test("allows only the configured deployment CORS origin", async (t) => {
  const app = await startServer({ corsOrigin: "https://maple-time.example" });
  t.after(app.close);

  const allowed = await fetch(`${app.baseUrl}/users`, {
    method: "OPTIONS",
    headers: { origin: "https://maple-time.example" },
  });
  const rejected = await fetch(`${app.baseUrl}/users`, {
    method: "OPTIONS",
    headers: { origin: "https://other.example" },
  });

  assert.equal(
    allowed.headers.get("access-control-allow-origin"),
    "https://maple-time.example",
  );
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
});

test("development settlement endpoint fast-forwards the hold and settles EXP", async (t) => {
  const app = await startServer({ enableDevRoutes: true, now: () => 10_000 });
  t.after(app.close);

  const seller = await postJson<{ id: string }>(app.baseUrl, "/users", {
    displayName: "Demo Seller",
    role: "seller",
  });
  const buyer = await postJson<{ id: string }>(app.baseUrl, "/users", {
    displayName: "Demo Buyer",
    role: "buyer",
  });
  const listing = await postJson<{ id: string }>(app.baseUrl, "/listings", {
    sellerId: seller.value.id,
    title: "Demo listing",
    category: "other",
    priceGmv: 500,
  });
  const order = await postJson<{ id: string }>(app.baseUrl, "/orders", {
    listingId: listing.value.id,
    buyerId: buyer.value.id,
  });
  await postJson(app.baseUrl, `/orders/${order.value.id}/complete`, {});

  const settlement = await postJson<{
    settledAt: number;
    touchedUserIds: string[];
  }>(app.baseUrl, "/dev/settle", {});

  assert.equal(settlement.response.status, 200);
  assert.ok(settlement.value.settledAt > 10_000 + 7 * DAY_MS);
  assert.deepEqual(settlement.value.touchedUserIds, [seller.value.id]);

  const levelResponse = await fetch(
    `${app.baseUrl}/users/${seller.value.id}/level`,
  );
  const level = (await levelResponse.json()) as { totalExp: number };
  assert.ok(level.totalExp > 0);
});

test("development settlement endpoint is absent when dev routes are disabled", async (t) => {
  const app = await startServer({ enableDevRoutes: false });
  t.after(app.close);

  const result = await postJson<{ error: string }>(app.baseUrl, "/dev/settle", {});

  assert.equal(result.response.status, 404);
  assert.equal(result.value.error, "Route not found");
});

test("GET /health returns ok (used by the hosting platform's health check)", async (t) => {
  const app = await startServer();
  t.after(app.close);

  const response = await fetch(`${app.baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("several comma-separated CORS origins are all allowed", async (t) => {
  const app = await startServer({
    corsOrigin: "https://maple-time.vercel.app/, https://mapletime.app",
  });
  t.after(app.close);

  for (const origin of ["https://maple-time.vercel.app", "https://mapletime.app"]) {
    const response = await fetch(`${app.baseUrl}/health`, { headers: { origin } });
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
  const blocked = await fetch(`${app.baseUrl}/health`, {
    headers: { origin: "https://evil.example" },
  });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("GET /listings is the marketplace feed across sellers", async (t) => {
  const app = await startServer();
  t.after(app.close);
  const a = await postJson<{ id: string }>(app.baseUrl, "/users", { displayName: "A" });
  const b = await postJson<{ id: string }>(app.baseUrl, "/users", { displayName: "B" });
  await postJson(app.baseUrl, "/listings", {
    sellerId: a.value.id, title: "Logo 咨询", category: "design", priceGmv: 80,
  });
  await postJson(app.baseUrl, "/listings", {
    sellerId: b.value.id, title: "英语陪练", category: "education", priceGmv: 35,
  });

  const response = await fetch(`${app.baseUrl}/listings`);
  assert.equal(response.status, 200);
  const feed = (await response.json()) as Array<{ sellerId: string }>;
  assert.equal(feed.length, 2);
  assert.deepEqual(new Set(feed.map((l) => l.sellerId)), new Set([a.value.id, b.value.id]));
});
