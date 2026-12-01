import { test } from "node:test";
import assert from "node:assert/strict";
import { newId } from "../../src/shared/ids.js";
import { FixedClock } from "../../src/shared/clock.js";
import { ok, err, type Result } from "../../src/shared/result.js";

test("newId is prefixed and unique", () => {
  const a = newId("u");
  const b = newId("u");
  assert.ok(a.startsWith("u_"));
  assert.notEqual(a, b);
});

test("FixedClock returns and advances deterministically", () => {
  const c = new FixedClock(1000);
  assert.equal(c.now(), 1000);
  c.advance(500);
  assert.equal(c.now(), 1500);
});

test("Result narrows on ok/err", () => {
  const good: Result<number> = ok(42);
  const bad: Result<number> = err("nope");
  assert.equal(good.ok && good.value, 42);
  assert.equal(!bad.ok && bad.error, "nope");
});
