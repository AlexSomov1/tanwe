import { describe, expect, it } from "vitest";
import { growthDayKey, summarizeGrowth } from "./growth-stats.js";

describe("growth statistics", () => {
  it("counts a day only when both partners visited in Moscow time", () => {
    const result = summarizeGrowth([
      { kind: "TASK_CREATED", actorId: "a", occurredAt: new Date("2026-09-28T12:00:00Z") },
      { kind: "TASK_COMPLETED", actorId: "a", occurredAt: new Date("2026-09-28T20:30:00Z") },
      { kind: "TASK_COMPLETED", actorId: "b", occurredAt: new Date("2026-09-28T21:30:00Z") },
      { kind: "SHARED_EVENT_CREATED", actorId: "a", occurredAt: new Date("2026-09-29T06:00:00Z") },
      { kind: "APP_VISIT", actorId: "a", occurredAt: new Date("2026-09-28T20:30:00Z") },
      { kind: "APP_VISIT", actorId: "b", occurredAt: new Date("2026-09-28T20:45:00Z") },
      { kind: "APP_VISIT", actorId: "a", occurredAt: new Date("2026-09-28T21:30:00Z") },
      { kind: "APP_VISIT", actorId: "b", occurredAt: new Date("2026-09-29T06:30:00Z") },
    ], [{ id: "a" }, { id: "b" }], new Date("2026-09-01T09:00:00Z"), new Date("2026-09-29T10:00:00Z"));

    expect(growthDayKey(new Date("2026-09-28T21:30:00Z"))).toBe("2026-09-29");
    expect(result.stats).toMatchObject({
      tasksCreatedTotal: 1,
      totalTasksCompleted: 2,
      eventsCreatedTotal: 1,
      completedByUser: [{ userId: "a", count: 1 }, { userId: "b", count: 1 }],
      bestStreakDays: 2,
      activeDaysTotal: 2,
      lastActivityDay: "2026-09-29",
      togetherDays: 29,
    });
    expect(result.growth.stage).toBe(1);
  });

  it("does not count task actions or a solo visit as an active pair day", () => {
    const result = summarizeGrowth([
      { kind: "TASK_CREATED", actorId: "a", occurredAt: new Date("2026-09-29T08:00:00Z") },
      { kind: "TASK_COMPLETED", actorId: "a", occurredAt: new Date("2026-09-29T09:00:00Z") },
      { kind: "APP_VISIT", actorId: "a", occurredAt: new Date("2026-09-29T10:00:00Z") },
    ], [{ id: "a" }, { id: "b" }], new Date("2026-09-29T07:00:00Z"), new Date("2026-09-29T10:00:00Z"));
    expect(result.stats.activeDaysTotal).toBe(0);
    expect(result.stats.bestStreakDays).toBe(0);
    expect(result.growth.stage).toBe(1);
  });
});
