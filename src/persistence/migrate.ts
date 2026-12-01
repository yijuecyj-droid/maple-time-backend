import { resolveDatabasePath, SqliteDatabase } from "./sqlite.js";

const filename = resolveDatabasePath();
const database = new SqliteDatabase(filename);
database.close();
process.stdout.write(`SQLite schema ready at ${filename}\n`);
