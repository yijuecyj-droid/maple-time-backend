import {
  createServer as createNodeServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import {
  InMemoryListingRepo,
  SqliteListingRepo,
} from "../listings/listing-repo.js";
import {
  ListingService,
  type CreateListingInput,
} from "../listings/listing-service.js";
import type { ListingCategory } from "../listings/listing.js";
import { DEFAULT_CONFIG, type LevelingConfig } from "../leveling/config.js";
import { OrderLeveling } from "../orders/order-leveling.js";
import { InMemoryOrderRepo, SqliteOrderRepo } from "../orders/order-repo.js";
import { OrderService } from "../orders/order-service.js";
import {
  SqliteDatabase,
  useSqliteRepositories,
} from "../persistence/sqlite.js";
import { SystemClock, type Clock } from "../shared/clock.js";
import { NotFoundError, ValidationError } from "../shared/errors.js";
import { InMemoryUserRepo, SqliteUserRepo } from "../users/user-repo.js";
import { UserService } from "../users/user-service.js";
import type { UserRole } from "../users/user.js";
import { Router } from "./router.js";

export interface ApiDependencies {
  users: UserService;
  listings: ListingService;
  orders: OrderService;
  leveling: OrderLeveling;
}

export interface ServerOptions {
  enableDevRoutes?: boolean;
  now?: () => number;
  corsOrigin?: string;
}

const DAY_MS = 24 * 60 * 60 * 1_000;

const LOCAL_FRONTEND_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function handleCors(
  request: IncomingMessage,
  response: ServerResponse,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  const origin = request.headers.origin;
  if (origin !== undefined && allowedOrigins.has(origin)) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("vary", "Origin");
    response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    response.setHeader("access-control-allow-headers", "content-type");
  }

  if (request.method?.toUpperCase() === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return true;
  }
  return false;
}

export function createApiDependencies(
  clock: Clock = SystemClock,
  sqliteDatabase?: SqliteDatabase,
  levelingConfig: Partial<LevelingConfig> = {},
): ApiDependencies {
  const database = useSqliteRepositories()
    ? (sqliteDatabase ?? new SqliteDatabase(":memory:"))
    : undefined;
  const userRepo = database === undefined
    ? new InMemoryUserRepo()
    : new SqliteUserRepo(database);
  const listingRepo = database === undefined
    ? new InMemoryListingRepo()
    : new SqliteListingRepo(database);
  const orderRepo = database === undefined
    ? new InMemoryOrderRepo()
    : new SqliteOrderRepo(database);
  const leveling = new OrderLeveling(orderRepo, levelingConfig);
  return {
    users: new UserService(userRepo, clock),
    listings: new ListingService(listingRepo, userRepo, clock),
    orders: new OrderService(
      orderRepo,
      listingRepo,
      userRepo,
      clock,
      leveling,
    ),
    leveling,
  };
}

function writeJson(
  response: ServerResponse,
  statusCode: number,
  value: unknown,
): void {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

async function readJsonObject(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of request) {
    raw += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    if (raw.length > 1_000_000) {
      throw new ValidationError("request body is too large");
    }
  }
  if (raw.length === 0) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new ValidationError("request body must be valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ValidationError("request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

function requireString(
  body: Record<string, unknown>,
  field: string,
): string {
  const value = body[field];
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string`);
  }
  return value;
}

function requireNumber(
  body: Record<string, unknown>,
  field: string,
): number {
  const value = body[field];
  if (typeof value !== "number") {
    throw new ValidationError(`${field} must be a number`);
  }
  return value;
}

function optionalRole(body: Record<string, unknown>): UserRole | undefined {
  const value = body.role;
  if (value === undefined) {
    return undefined;
  }
  if (value === "buyer" || value === "seller" || value === "both") {
    return value;
  }
  throw new ValidationError("role must be buyer, seller, or both");
}

function writeError(response: ServerResponse, error: unknown): void {
  if (error instanceof ValidationError) {
    writeJson(response, 400, { error: error.message });
  } else if (error instanceof NotFoundError) {
    writeJson(response, 404, { error: error.message });
  } else {
    writeJson(response, 500, { error: "Internal server error" });
  }
}

export function createServer(
  deps: ApiDependencies = createApiDependencies(),
  options: ServerOptions = {},
): Server {
  const router = new Router();
  const allowedCorsOrigins = options.corsOrigin === undefined
    ? LOCAL_FRONTEND_ORIGINS
    : new Set(
      options.corsOrigin
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter((origin) => origin.length > 0),
    );

  router.add("GET", "/health", ({ response }) => {
    writeJson(response, 200, { status: "ok" });
  });

  router.add("POST", "/users", async ({ request, response }) => {
    const body = await readJsonObject(request);
    const role = optionalRole(body);
    const user = deps.users.createUser({
      displayName: requireString(body, "displayName"),
      ...(role === undefined ? {} : { role }),
    });
    writeJson(response, 201, user);
  });

  router.add("GET", "/users/:id", ({ response, params }) => {
    writeJson(response, 200, deps.users.getUser(params.id));
  });

  router.add("POST", "/listings", async ({ request, response }) => {
    const body = await readJsonObject(request);
    const input: CreateListingInput = {
      sellerId: requireString(body, "sellerId"),
      title: requireString(body, "title"),
      category: requireString(body, "category") as ListingCategory,
      priceGmv: requireNumber(body, "priceGmv"),
    };
    writeJson(response, 201, deps.listings.createListing(input));
  });

  router.add("GET", "/listings", ({ response }) => {
    writeJson(response, 200, deps.listings.listActive());
  });

  router.add("GET", "/listings/:id", ({ response, params }) => {
    writeJson(response, 200, deps.listings.getListing(params.id));
  });

  router.add("GET", "/sellers/:id/listings", ({ response, params }) => {
    writeJson(response, 200, deps.listings.listBySeller(params.id));
  });

  router.add("POST", "/orders", async ({ request, response }) => {
    const body = await readJsonObject(request);
    const order = deps.orders.placeOrder({
      listingId: requireString(body, "listingId"),
      buyerId: requireString(body, "buyerId"),
    });
    writeJson(response, 201, order);
  });

  router.add("POST", "/orders/:id/complete", ({ response, params }) => {
    writeJson(response, 200, deps.orders.completeOrder(params.id));
  });

  router.add("POST", "/orders/:id/rate", async ({ request, response, params }) => {
    const body = await readJsonObject(request);
    writeJson(
      response,
      200,
      deps.orders.rateOrder(params.id, requireNumber(body, "rating")),
    );
  });

  router.add("GET", "/users/:id/level", ({ response, params }) => {
    deps.users.getUser(params.id);
    writeJson(response, 200, deps.leveling.getLevel(params.id));
  });

  if (options.enableDevRoutes === true) {
    router.add("POST", "/dev/settle", ({ response }) => {
      const currentTime = (options.now ?? Date.now)();
      const settledAt =
        currentTime + (DEFAULT_CONFIG.holdDays + 1) * DAY_MS;
      const touchedUserIds = [
        ...deps.leveling.runDailySettlement(settledAt),
      ];
      writeJson(response, 200, { settledAt, touchedUserIds });
    });
  }

  return createNodeServer((request, response) => {
    if (handleCors(request, response, allowedCorsOrigins)) {
      return;
    }
    void router
      .handle(request, response)
      .then((matched) => {
        if (!matched) {
          writeJson(response, 404, { error: "Route not found" });
        }
      })
      .catch((error: unknown) => writeError(response, error));
  });
}
