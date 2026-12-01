import assert from "node:assert/strict";
import { test } from "node:test";
import { FixedClock } from "../../src/shared/clock.js";
import { NotFoundError, ValidationError } from "../../src/shared/errors.js";
import { InMemoryUserRepo } from "../../src/users/user-repo.js";
import { UserService } from "../../src/users/user-service.js";

function createService(): UserService {
  return new UserService(new InMemoryUserRepo(), new FixedClock(1_000));
}

test("createUser creates an unverified user with defaults", () => {
  const service = createService();

  const user = service.createUser({ displayName: "Maple" });

  assert.ok(user.id.startsWith("u_"));
  assert.equal(user.displayName, "Maple");
  assert.equal(user.role, "both");
  assert.equal(user.kycVerified, false);
  assert.equal(user.createdAt, 1_000);
});

test("createUser rejects an empty display name", () => {
  const service = createService();

  assert.throws(
    () => service.createUser({ displayName: "" }),
    ValidationError,
  );
});

test("createUser rejects a display name longer than 40 characters", () => {
  const service = createService();

  assert.throws(
    () => service.createUser({ displayName: "a".repeat(41) }),
    ValidationError,
  );
});

test("getUser throws NotFoundError for a missing user", () => {
  const service = createService();

  assert.throws(() => service.getUser("u_missing"), NotFoundError);
});

test("verifyKyc marks the user as verified and getUser reflects it", () => {
  const service = createService();
  const created = service.createUser({ displayName: "Maple" });

  const verified = service.verifyKyc(created.id);

  assert.equal(verified.kycVerified, true);
  assert.equal(service.getUser(created.id).kycVerified, true);
});
