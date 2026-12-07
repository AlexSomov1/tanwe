/**
 * Росток's growth model.
 *
 * Deliberately NOT a single point score — it's a quest-gate system where
 * each stage transition requires several conditions at once (both
 * partners pulling weight, a real elapsed-time streak, actual planning),
 * so a pair can't rush to the last stage by spamming one cheap action in
 * a sitting. Gates are cumulative: stage 3 requires everything stage 2
 * did, plus more.
 *
 * This module is pure — no Prisma, no Date.now(), no timezone handling.
 * The caller (the future pair-stats service, Ф5) is responsible for
 * turning raw rows into the day-key strings and counts this module
 * consumes; that keeps the tricky gating/streak logic testable without a
 * database or a mocked clock.
 */

export type Stage = 0 | 1 | 2 | 3 | 4;

export interface GrowthStats {
  /** Total distinct tasks ever created for the pair. Gates stage 0→1 only. */
  tasksCreatedTotal: number;
  /** Tasks first completed by each partner — the gate uses the lower count. */
  tasksCompletedByUser: [number, number];
  /** Completed tasks, both partners combined. */
  totalTasksCompleted: number;
  /** Shared event series ever created for the pair — the planning signal. */
  eventsCreatedTotal: number;
  /** Longest-ever run of days when both partners opened the app. */
  bestStreakDays: number;
  /** Calendar days since both partners last opened the app on the same day. */
  daysSinceLastActivity: number | null;
}

interface StageGate {
  minTasksCreated?: number;
  minTasksPerUser?: number;
  minTasksTotal?: number;
  minStreakDays?: number;
  minEventsCreated?: number;
}

interface RequirementCheck {
  key: "tasksCreated" | "tasksPerUser" | "tasksTotal" | "streakDays" | "eventsCreated";
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export interface GrowthResult {
  /** Stage implied purely by lifetime stats, ignoring inactivity. */
  rawStage: Stage;
  /** Stage to actually show the user — rawStage, capped down by one if withered. */
  stage: Stage;
  withered: boolean;
  nextStage: Stage | null;
  /** Checklist toward nextStage, for a "ещё N задач" progress UI. null once stage 4 is reached. */
  requirements: RequirementCheck[] | null;
}

/** Calendar days of pair inactivity, at the top stage, before it steps back to stage 3. */
export const WITHER_AFTER_DAYS = 21;

const STAGE_GATES: Record<Exclude<Stage, 0>, StageGate> = {
  1: { minTasksCreated: 1 },
  2: { minTasksPerUser: 3, minTasksTotal: 8 },
  3: { minTasksPerUser: 8, minTasksTotal: 20, minStreakDays: 5 },
  4: { minTasksPerUser: 15, minTasksTotal: 40, minStreakDays: 14, minEventsCreated: 5 },
};

function minTasksPerUser(stats: GrowthStats): number {
  return Math.min(stats.tasksCompletedByUser[0], stats.tasksCompletedByUser[1]);
}

function meetsGate(stats: GrowthStats, gate: StageGate): boolean {
  if (gate.minTasksCreated !== undefined && stats.tasksCreatedTotal < gate.minTasksCreated) return false;
  if (gate.minTasksPerUser !== undefined && minTasksPerUser(stats) < gate.minTasksPerUser) return false;
  if (gate.minTasksTotal !== undefined && stats.totalTasksCompleted < gate.minTasksTotal) return false;
  if (gate.minStreakDays !== undefined && stats.bestStreakDays < gate.minStreakDays) return false;
  if (gate.minEventsCreated !== undefined && stats.eventsCreatedTotal < gate.minEventsCreated) return false;
  return true;
}

function computeRawStage(stats: GrowthStats): Stage {
  let stage: Stage = 0;
  for (const target of [1, 2, 3, 4] as const) {
    if (meetsGate(stats, STAGE_GATES[target])) {
      stage = target;
    } else {
      break;
    }
  }
  return stage;
}

function buildRequirements(stats: GrowthStats, target: Exclude<Stage, 0>): RequirementCheck[] {
  const gate = STAGE_GATES[target];
  const checks: RequirementCheck[] = [];
  if (gate.minTasksCreated !== undefined) {
    checks.push({
      key: "tasksCreated",
      label: "Создать первую задачу",
      current: stats.tasksCreatedTotal,
      target: gate.minTasksCreated,
      met: stats.tasksCreatedTotal >= gate.minTasksCreated,
    });
  }
  if (gate.minTasksPerUser !== undefined) {
    const current = minTasksPerUser(stats);
    checks.push({
      key: "tasksPerUser",
      label: "Задач выполнено каждым",
      current,
      target: gate.minTasksPerUser,
      met: current >= gate.minTasksPerUser,
    });
  }
  if (gate.minTasksTotal !== undefined) {
    checks.push({
      key: "tasksTotal",
      label: "Задач выполнено вместе",
      current: stats.totalTasksCompleted,
      target: gate.minTasksTotal,
      met: stats.totalTasksCompleted >= gate.minTasksTotal,
    });
  }
  if (gate.minStreakDays !== undefined) {
    checks.push({
      key: "streakDays",
      label: "Совместных дней подряд",
      current: stats.bestStreakDays,
      target: gate.minStreakDays,
      met: stats.bestStreakDays >= gate.minStreakDays,
    });
  }
  if (gate.minEventsCreated !== undefined) {
    checks.push({
      key: "eventsCreated",
      label: "Общих событий создано",
      current: stats.eventsCreatedTotal,
      target: gate.minEventsCreated,
      met: stats.eventsCreatedTotal >= gate.minEventsCreated,
    });
  }
  return checks;
}

export function computeGrowth(stats: GrowthStats, witherAfterDays = WITHER_AFTER_DAYS): GrowthResult {
  const rawStage = computeRawStage(stats);
  const withered =
    rawStage === 4 &&
    stats.daysSinceLastActivity !== null &&
    stats.daysSinceLastActivity > witherAfterDays;
  const stage: Stage = withered ? 3 : rawStage;
  const nextStage: Stage | null = stage < 4 ? ((stage + 1) as Stage) : null;

  return {
    rawStage,
    stage,
    withered,
    nextStage,
    requirements: nextStage ? buildRequirements(stats, nextStage) : null,
  };
}

/**
 * Longest run of consecutive calendar days in a list of "YYYY-MM-DD" day
 * keys (duplicates and unsorted input are both fine). The caller derives
 * day keys from UTC timestamps using APP_TIMEZONE — this function just
 * does the run-length math on strings that sort and diff correctly.
 */
export function longestStreak(dayKeys: string[]): number {
  const unique = Array.from(new Set(dayKeys)).sort();
  if (unique.length === 0) return 0;

  let best = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i++) {
    run = isNextCalendarDay(unique[i - 1], unique[i]) ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** Calendar days between two "YYYY-MM-DD" keys, or null if `lastDayKey` is null. */
export function daysSince(lastDayKey: string | null, todayDayKey: string): number | null {
  if (!lastDayKey) return null;
  const ms = toUtcMidnight(todayDayKey) - toUtcMidnight(lastDayKey);
  return Math.round(ms / 86_400_000);
}

function isNextCalendarDay(earlier: string, later: string): boolean {
  return toUtcMidnight(later) - toUtcMidnight(earlier) === 86_400_000;
}

function toUtcMidnight(dayKey: string): number {
  return new Date(`${dayKey}T00:00:00Z`).getTime();
}
