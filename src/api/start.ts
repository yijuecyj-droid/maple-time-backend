import { SqliteDatabase, useSqliteRepositories } from "../persistence/sqlite.js";
import { createApiDependencies, createServer } from "./server.js";
import { readRuntimeConfig } from "./runtime-config.js";

const config = readRuntimeConfig();

const deps = createApiDependencies(
  undefined,
  useSqliteRepositories() ? new SqliteDatabase() : undefined,
  config.holdDays === undefined ? {} : { holdDays: config.holdDays },
);

// Rebuild leveling state from stored orders so EXP survives redeploys.
const restored = deps.leveling.hydrate();

function settle(reason: string): void {
  try {
    const touched = deps.leveling.runDailySettlement(Date.now());
    process.stdout.write(
      `[settlement] ${reason}: ${touched.size} user(s) with settled EXP\n`,
    );
  } catch (error) {
    process.stderr.write(`[settlement] ${reason} failed: ${String(error)}\n`);
  }
}

settle(`startup (restored ${restored} completed order(s))`);
const timer = setInterval(() => settle("scheduled"), config.settlementIntervalMs);

const server = createServer(deps, {
  enableDevRoutes: process.env.NODE_ENV !== "production",
  ...(config.corsOrigin === undefined
    ? {}
    : { corsOrigin: config.corsOrigin }),
});
server.listen(config.port, config.host, () => {
  process.stdout.write(
    `Maple Time API listening at http://${config.host}:${config.port}\n`,
  );
});

function shutdown(signal: string): void {
  process.stdout.write(`Received ${signal}, shutting down\n`);
  clearInterval(timer);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
