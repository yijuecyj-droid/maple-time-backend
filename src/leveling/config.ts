/**
 * Maple Time · Leveling Engine — Configuration
 *
 * All tunable numbers live here (spec §5). Operations can adjust these
 * without touching engine logic. Values are v1 starting points; calibrate
 * against real data after launch.
 */

export interface LevelingConfig {
  /** Every ¥GMV_PER_EXP of GMV = 1 base EXP. */
  gmvPerExp: number;
  /** Quality multiplier bonuses/penalties. */
  rating5Bonus: number;
  repeatBonus: number;
  badRatePenalty: number;
  /** Rating threshold at/below which the bad-rate penalty applies. */
  badRatingThreshold: number;
  /** Mentor takes this share of the apprentice order's EXP. */
  mentorShare: number;
  /** Mentor relationship validity window (days). */
  mentorWindowDays: number;
  /** EXP settlement hold period (days) before it counts toward level. */
  holdDays: number;
  /** Daily cap for auxiliary EXP (side tasks + activity). */
  dailyAuxCap: number;
  /** Weekly cap for all non-transaction EXP. */
  weeklyAuxCap: number;
  /** Max share of total EXP that non-transaction sources may contribute. */
  nonTxRatioMax: number;
  /** Decay multipliers for repeating the SAME side-task type (index = repeat #). */
  repeatDecay: number[];
  /** Big-level cumulative EXP thresholds. Index = level (0-based). */
  levelThresholds: number[];
  /** Sub-segments per big level (visual rungs within a level). */
  subSegments: number;
  /** Big-level display names, parallel to levelThresholds. */
  levelNames: string[];
}

export const DEFAULT_CONFIG: LevelingConfig = {
  gmvPerExp: 10,
  rating5Bonus: 0.3,
  repeatBonus: 0.2,
  badRatePenalty: 0.5,
  badRatingThreshold: 2,
  mentorShare: 0.15,
  mentorWindowDays: 365,
  holdDays: 7,
  dailyAuxCap: 150,
  weeklyAuxCap: 600,
  nonTxRatioMax: 0.4,
  repeatDecay: [1.0, 0.7, 0.5, 0.3], // 1st full, then decays; clamps to last
  levelThresholds: [0, 500, 3000, 15000, 50000, 120000],
  subSegments: 3,
  levelNames: ["新手", "成长", "成熟", "大师", "传奇", "殿堂"],
};
