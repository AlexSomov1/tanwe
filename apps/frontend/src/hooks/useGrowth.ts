import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export type Stage = 0 | 1 | 2 | 3 | 4;

export interface GrowthRequirement {
  key: "tasksCreated" | "tasksPerUser" | "tasksTotal" | "streakDays" | "eventsCreated";
  label: string;
  current: number;
  target: number;
  met: boolean;
}

export interface GrowthResponse {
  growth: {
    rawStage: Stage;
    stage: Stage;
    withered: boolean;
    nextStage: Stage | null;
    requirements: GrowthRequirement[] | null;
  };
  stats: {
    tasksCreatedTotal: number;
    totalTasksCompleted: number;
    eventsCreatedTotal: number;
    bestStreakDays: number;
    activeDaysTotal: number;
    completedByUser: { userId: string; count: number }[];
    lastActivityDay: string | null;
    togetherSince: string;
    togetherDays: number;
    timeZone: string;
  };
}

export function useGrowth() {
  return useQuery({
    queryKey: ["growth"],
    queryFn: () => apiFetch<GrowthResponse>("/api/growth"),
    refetchInterval: 5000,
  });
}
