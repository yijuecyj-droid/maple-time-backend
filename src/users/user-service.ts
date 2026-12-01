import { SystemClock, type Clock } from "../shared/clock.js";
import { NotFoundError, ValidationError } from "../shared/errors.js";
import { newId } from "../shared/ids.js";
import type { UserRepo } from "./user-repo.js";
import type { User, UserRole } from "./user.js";

export interface CreateUserInput {
  displayName: string;
  role?: UserRole;
}

export class UserService {
  constructor(
    private readonly repo: UserRepo,
    private readonly clock: Clock = SystemClock,
  ) {}

  createUser(input: CreateUserInput): User {
    if (input.displayName.length < 1 || input.displayName.length > 40) {
      throw new ValidationError("displayName must be between 1 and 40 characters");
    }

    return this.repo.save({
      id: newId("u"),
      displayName: input.displayName,
      role: input.role ?? "both",
      kycVerified: false,
      createdAt: this.clock.now(),
    });
  }

  getUser(id: string): User {
    const user = this.repo.findById(id);
    if (user === undefined) {
      throw new NotFoundError("User");
    }
    return user;
  }

  verifyKyc(id: string): User {
    const user = this.getUser(id);
    return this.repo.save({ ...user, kycVerified: true });
  }
}
