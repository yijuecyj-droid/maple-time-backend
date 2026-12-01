import { SqliteListingRepo } from "../listings/listing-repo.js";
import { SqliteUserRepo } from "../users/user-repo.js";
import { resolveDatabasePath, SqliteDatabase } from "./sqlite.js";

const filename = resolveDatabasePath();
const database = new SqliteDatabase(filename);
const users = new SqliteUserRepo(database);
const listings = new SqliteListingRepo(database);
const createdAt = Date.now();
const sellerId = "u_seed_seller";

users.save({
  id: sellerId,
  displayName: "Seed Seller",
  role: "seller",
  kycVerified: false,
  createdAt,
});
listings.save({
  id: "l_seed_consulting",
  sellerId,
  title: "Seed consultation",
  category: "consulting",
  priceGmv: 500,
  active: true,
  createdAt,
});

database.close();
process.stdout.write(`SQLite seed data ready at ${filename}\n`);
