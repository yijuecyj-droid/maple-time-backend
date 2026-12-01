import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDatabasePath } from "../../src/persistence/sqlite.js";

test("SQLite path comes from DB_PATH", () => {
  assert.equal(
    resolveDatabasePath({ DB_PATH: "/var/data/maple-time.sqlite" }, "/work"),
    "/var/data/maple-time.sqlite",
  );
});

test("SQLite path defaults to maple-time.sqlite in the current directory", () => {
  assert.equal(
    resolveDatabasePath({}, "/work"),
    "/work/maple-time.sqlite",
  );
});
