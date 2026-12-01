export interface RuntimeConfig {
  host: string;
  port: number;
  /** One origin, or several separated by commas. */
  corsOrigin?: string;
  /** EXP hold period override in days (default: engine config, 7). */
  holdDays?: number;
  /** How often the server re-runs EXP settlement, in milliseconds. */
  settlementIntervalMs: number;
}

export function readRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  const port = Number(env.PORT ?? "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  const corsOrigin = env.CORS_ORIGIN?.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0)
    .join(",");

  let holdDays: number | undefined;
  const rawHold = env.HOLD_DAYS?.trim();
  if (rawHold) {
    holdDays = Number(rawHold);
    if (!Number.isInteger(holdDays) || holdDays < 0 || holdDays > 90) {
      throw new Error("HOLD_DAYS must be an integer between 0 and 90");
    }
  }

  const rawInterval = env.SETTLEMENT_INTERVAL_MINUTES?.trim();
  const intervalMinutes = rawInterval ? Number(rawInterval) : 60;
  if (!Number.isFinite(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1_440) {
    throw new Error("SETTLEMENT_INTERVAL_MINUTES must be between 1 and 1440");
  }

  return {
    host: env.HOST?.trim() || "0.0.0.0",
    port,
    settlementIntervalMs: intervalMinutes * 60_000,
    ...(corsOrigin ? { corsOrigin } : {}),
    ...(holdDays === undefined ? {} : { holdDays }),
  };
}
