import assert from "node:assert/strict";
import { test } from "node:test";
import { readRuntimeConfig } from "../../src/api/runtime-config.js";

test("runtime config reads Render's PORT and deployment CORS origin", () => {
  const config = readRuntimeConfig({
    PORT: "10000",
    CORS_ORIGIN: "https://maple-time.example",
  });

  assert.equal(config.port, 10_000);
  assert.equal(config.host, "0.0.0.0");
  assert.equal(config.corsOrigin, "https://maple-time.example");
});

test("runtime config rejects an invalid PORT", () => {
  assert.throws(
    () => readRuntimeConfig({ PORT: "not-a-port" }),
    /PORT must be an integer between 1 and 65535/,
  );
});

test("runtime config strips trailing slashes and accepts several CORS origins", () => {
  const config = readRuntimeConfig({
    CORS_ORIGIN: "https://maple-time.vercel.app/, https://mapletime.app",
  });
  assert.equal(config.corsOrigin, "https://maple-time.vercel.app,https://mapletime.app");
});

test("runtime config reads HOLD_DAYS and the settlement interval", () => {
  const config = readRuntimeConfig({ HOLD_DAYS: "0", SETTLEMENT_INTERVAL_MINUTES: "15" });
  assert.equal(config.holdDays, 0);
  assert.equal(config.settlementIntervalMs, 15 * 60_000);
});

test("runtime config defaults to hourly settlement and engine hold days", () => {
  const config = readRuntimeConfig({});
  assert.equal(config.holdDays, undefined);
  assert.equal(config.settlementIntervalMs, 60 * 60_000);
});

test("runtime config rejects an invalid HOLD_DAYS", () => {
  assert.throws(() => readRuntimeConfig({ HOLD_DAYS: "-1" }), /HOLD_DAYS/);
});
