import type { GrowthActivity, Prisma, User } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { env } from "../lib/env.js";
import { Errors } from "../lib/errors.js";
import { computeGrowth, daysSince, longestStreak } from "../config/growth.js";

export function growthDayKey(date: Date, timeZone = env.APP_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)!.value).join("-");
}

type Milestone = Pick<GrowthActivity, "actorId" | "kind" | "occurredAt">;

export function summarizeGrowth(
  activities: Milestone[],
  members: Pick<User, "id">[],
  togetherSince: Date,
  now: Date,
) {
  const visitsByDay = new Map<string, Set<string>>();
  const completedByUser = members.map(member => ({ userId: member.id, count: 0 }));
  let tasksCreatedTotal = 0;
  let totalTasksCompleted = 0;
  let eventsCreatedTotal = 0;

  for (const activity of activities) {
    if (activity.kind === "APP_VISIT") {
      const day = growthDayKey(activity.occurredAt);
      const visitors = visitsByDay.get(day) ?? new Set<string>();
      visitors.add(activity.actorId);
      visitsByDay.set(day, visitors);
    } else if (activity.kind === "TASK_CREATED") {
      tasksCreatedTotal++;
    } else if (activity.kind === "TASK_COMPLETED") {
      totalTasksCompleted++;
      const member = completedByUser.find(entry => entry.userId === activity.actorId);
      if (member) member.count++;
    } else if (activity.kind === "SHARED_EVENT_CREATED") {
      eventsCreatedTotal++;
    }
  }

  const dayKeys = [...visitsByDay].filter(([, visitors]) =>
    members.length === 2 && members.every(member => visitors.has(member.id))
  ).map(([day]) => day);
  const today = growthDayKey(now);
  const lastActivityDay = dayKeys.length ? dayKeys.sort().at(-1)! : null;
  const stats = {
    tasksCreatedTotal,
    tasksCompletedByUser: [completedByUser[0]?.count ?? 0, completedByUser[1]?.count ?? 0] as [number, number],
    totalTasksCompleted,
    eventsCreatedTotal,
    bestStreakDays: longestStreak(dayKeys),
    daysSinceLastActivity: daysSince(lastActivityDay, today),
  };

  return {
    growth: computeGrowth(stats),
    stats: {
      ...stats,
      completedByUser,
      activeDaysTotal: dayKeys.length,
      lastActivityDay,
      togetherSince: growthDayKey(togetherSince),
      togetherDays: Math.max(1, (daysSince(growthDayKey(togetherSince), today) ?? 0) + 1),
      timeZone: env.APP_TIMEZONE,
    },
  };
}

export async function getPairGrowth(pairId: string, now = new Date(), db: Pick<Prisma.TransactionClient, "pair" | "growthActivity"> = prisma) {
  const [pair, activities] = await Promise.all([
    db.pair.findUnique({
      where: { id: pairId },
      select: { createdAt: true, anniversaryDate: true, users: { select: { id: true }, orderBy: { createdAt: "asc" } } },
    }),
    db.growthActivity.findMany({
      where: { pairId, occurredAt: { lte: now } },
      select: { actorId: true, kind: true, occurredAt: true },
    }),
  ]);
  if (!pair) throw Errors.notFound("Пара");
  return summarizeGrowth(activities, pair.users, pair.anniversaryDate ?? pair.createdAt, now);
}
