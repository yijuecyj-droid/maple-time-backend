import {
  createDefaultSqliteDatabase,
  SqliteDatabase,
} from "../persistence/sqlite.js";
import type { User } from "./user.js";

export interface UserRepo {
  save(user: User): User;
  findById(id: string): User | undefined;
}

interface UserRow {
  id: string;
  display_name: string;
  role: string;
  kyc_verified: number;
  created_at: number;
}

function rowToUser(row: UserRow): User {
  return {
    id: row.id,
    displayName: row.display_name,
    role: row.role as User["role"],
    kycVerified: row.kyc_verified === 1,
    createdAt: row.created_at,
  };
}

export class SqliteUserRepo implements UserRepo {
  constructor(
    private readonly database: SqliteDatabase = createDefaultSqliteDatabase(),
  ) {}

  save(user: User): User {
    this.database.connection
      .prepare<[string, string, string, number, number]>(`
        INSERT INTO users (id, display_name, role, kyc_verified, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          display_name = excluded.display_name,
          role = excluded.role,
          kyc_verified = excluded.kyc_verified,
          created_at = excluded.created_at
      `)
      .run(
        user.id,
        user.displayName,
        user.role,
        user.kycVerified ? 1 : 0,
        user.createdAt,
      );
    return user;
  }

  findById(id: string): User | undefined {
    const row = this.database.connection
      .prepare<[string], UserRow>(`
        SELECT id, display_name, role, kyc_verified, created_at
        FROM users
        WHERE id = ?
      `)
      .get(id);
    return row === undefined ? undefined : rowToUser(row);
  }
}

class MapUserRepo implements UserRepo {
  private readonly users = new Map<string, User>();

  save(user: User): User {
    this.users.set(user.id, user);
    return user;
  }

  findById(id: string): User | undefined {
    return this.users.get(id);
  }
}

export class InMemoryUserRepo implements UserRepo {
  private readonly implementation: UserRepo = new MapUserRepo();

  save(user: User): User {
    return this.implementation.save(user);
  }

  findById(id: string): User | undefined {
    return this.implementation.findById(id);
  }
}
