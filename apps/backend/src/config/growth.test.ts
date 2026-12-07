import { describe, expect, it } from "vitest";
import { computeGrowth, daysSince, longestStreak, type GrowthStats } from "./growth.js";

function stats(overrides: Partial<GrowthStats> = {}): GrowthStats {
  return {
    tasksCreatedTotal: 0,
    tasksCompletedByUser: [0, 0],
    totalTasksCompleted: 0,
    eventsCreatedTotal: 0,
    bestStreakDays: 0,
    daysSinceLastActivity: null,
    ...overrides,
  };
}

describe("computeGrowth — stage gates", () => {
  it("starts at stage 0 with no activity", () => {
    expect(computeGrowth(stats()).stage).toBe(0);
  });

  it("reaches stage 1 the moment a first task is created — nothing else required", () => {
    expect(computeGrowth(stats({ tasksCreatedTotal: 1 })).stage).toBe(1);
  });

  it("does not skip to stage 2 on tasksCreated alone, without completions", () => {
    expect(computeGrowth(stats({ tasksCreatedTotal: 50 })).stage).toBe(1);
  });

  it("requires BOTH partners to contribute for stage 2, not just a high total", () => {
    // one partner did everything — should stay at stage 1 despite a big total
    const oneSided = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [8, 0],
      totalTasksCompleted: 8,
    });
    expect(computeGrowth(oneSided).stage).toBe(1);

    const balanced = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [3, 3],
      totalTasksCompleted: 8,
    });
    expect(computeGrowth(balanced).stage).toBe(2);
  });

  it("stage 3 additionally requires a streak, even if task counts qualify", () => {
    const noStreak = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [8, 8],
      totalTasksCompleted: 20,
      bestStreakDays: 4,
    });
    expect(computeGrowth(noStreak).stage).toBe(2);

    const withStreak = { ...noStreak, bestStreakDays: 5 };
    expect(computeGrowth(withStreak).stage).toBe(3);
  });

  it("stage 4 additionally requires planning (events), even at max tasks/streak", () => {
    const noPlans = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [15, 15],
      totalTasksCompleted: 40,
      bestStreakDays: 14,
      eventsCreatedTotal: 4,
    });
    expect(computeGrowth(noPlans).stage).toBe(3);

    const withPlans = { ...noPlans, eventsCreatedTotal: 5 };
    expect(computeGrowth(withPlans).stage).toBe(4);
  });

  it("cannot be rushed: a huge one-day burst of tasks alone never reaches stage 4", () => {
    const burst = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [1000, 1000],
      totalTasksCompleted: 2000,
      eventsCreatedTotal: 1000,
      bestStreakDays: 1, // all in one day — this is the gate that actually stops the rush
    });
    expect(computeGrowth(burst).stage).toBe(2);
  });

  it("exposes a requirements checklist toward the next stage, and null at stage 4", () => {
    const atStage2 = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [3, 3],
      totalTasksCompleted: 8,
    });
    const result = computeGrowth(atStage2);
    expect(result.nextStage).toBe(3);
    expect(result.requirements).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "streakDays", met: false })])
    );

    const atStage4 = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [15, 15],
      totalTasksCompleted: 40,
      bestStreakDays: 14,
      eventsCreatedTotal: 5,
    });
    expect(computeGrowth(atStage4).requirements).toBeNull();
  });
});

describe("computeGrowth — withering", () => {
  const maxedOut = stats({
    tasksCreatedTotal: 1,
    tasksCompletedByUser: [15, 15],
    totalTasksCompleted: 40,
    bestStreakDays: 14,
    eventsCreatedTotal: 5,
  });

  it("stays at stage 4 when recently active", () => {
    const result = computeGrowth({ ...maxedOut, daysSinceLastActivity: 3 });
    expect(result.stage).toBe(4);
    expect(result.withered).toBe(false);
  });

  it("steps back to stage 3 after a long absence, without losing rawStage", () => {
    const result = computeGrowth({ ...maxedOut, daysSinceLastActivity: 30 });
    expect(result.stage).toBe(3);
    expect(result.rawStage).toBe(4);
    expect(result.withered).toBe(true);
  });

  it("never withers a pair below stage 4 — the rule is exclusive to the top stage", () => {
    const stage2 = stats({
      tasksCreatedTotal: 1,
      tasksCompletedByUser: [3, 3],
      totalTasksCompleted: 8,
      daysSinceLastActivity: 400,
    });
    expect(computeGrowth(stage2).stage).toBe(2);
    expect(computeGrowth(stage2).withered).toBe(false);
  });

  it("respects a custom wither threshold", () => {
    const result = computeGrowth({ ...maxedOut, daysSinceLastActivity: 10 }, 7);
    expect(result.withered).toBe(true);
  });
});

describe("longestStreak", () => {
  it("is 0 for no activity", () => {
    expect(longestStreak([])).toBe(0);
  });

  it("counts a single day as a streak of 1", () => {
    expect(longestStreak(["2026-01-01"])).toBe(1);
  });

  it("finds the longest run among gaps, ignoring duplicates and order", () => {
    const days = [
      "2026-01-05",
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-05", // duplicate
      "2026-01-10",
      "2026-01-11",
    ];
    expect(longestStreak(days)).toBe(3); // Jan 1-3
  });

  it("handles a run that crosses a month boundary", () => {
    expect(longestStreak(["2026-01-30", "2026-01-31", "2026-02-01"])).toBe(3);
  });
});

describe("daysSince", () => {
  it("is null when there's no last-activity day", () => {
    expect(daysSince(null, "2026-01-10")).toBeNull();
  });

  it("is 0 on the same day", () => {
    expect(daysSince("2026-01-10", "2026-01-10")).toBe(0);
  });

  it("counts whole calendar days across a month boundary", () => {
    expect(daysSince("2026-01-30", "2026-02-02")).toBe(3);
  });
});
