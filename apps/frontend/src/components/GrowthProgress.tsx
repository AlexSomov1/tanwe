import { Check } from "lucide-react";
import type { GrowthResponse } from "@/hooks/useGrowth";

export function growthPercent(growth: GrowthResponse["growth"]) {
  if (growth.withered) return 100;
  if (!growth.requirements?.length) return 100;
  return Math.round(growth.requirements.reduce((sum, item) => sum + Math.min(1, item.current / item.target), 0) /
    growth.requirements.length * 100);
}

export function growthHint(growth: GrowthResponse["growth"]) {
  if (growth.withered) return "Любое новое дело вернёт цветение";
  if (!growth.requirements) return "Росток расцвёл благодаря вам";
  const missing = growth.requirements.find(item => !item.met);
  if (!missing) return "До новой стадии совсем близко";
  if (missing.key === "tasksCreated") return "Создайте первую задачу";
  if (missing.key === "tasksPerUser") return `Ещё ${missing.target - missing.current} задач тому, кто выполнил меньше`;
  if (missing.key === "tasksTotal") return `Ещё ${missing.target - missing.current} выполненных задач вместе`;
  if (missing.key === "streakDays") return `Нужна серия в ${missing.target} дней`;
  return `Ещё ${missing.target - missing.current} общих событий`;
}

export function GrowthProgress({ growth, showChecklist = false }: {
  growth: GrowthResponse["growth"]; showChecklist?: boolean;
}) {
  return <div className="flex flex-col gap-2">
    <div className="h-2 overflow-hidden rounded-full bg-surface-hover" role="progressbar" aria-label="Прогресс до следующей стадии" aria-valuenow={growthPercent(growth)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${growthPercent(growth)}%` }} />
    </div>
    <p className="text-center text-xs text-ink-muted">{growthHint(growth)}</p>
    {showChecklist && growth.requirements && !growth.withered && <ul className="mt-2 flex flex-col gap-2">
      {growth.requirements.map(item => <li key={item.key} className="flex items-center gap-2.5 text-xs text-ink-body">
        <span className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-full " + (item.met ? "bg-accent-soft text-accent" : "border border-border text-ink-faint")}>{item.met && <Check size={13} />}</span>
        <span className="flex-1">{item.label}</span>
        <span className="tabular-nums text-ink-muted">{Math.min(item.current, item.target)}/{item.target}</span>
      </li>)}
    </ul>}
  </div>;
}
