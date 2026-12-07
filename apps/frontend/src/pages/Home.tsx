import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CheckCheck, ChevronRight, Heart, Sprout } from "lucide-react";
import { Link } from "react-router-dom";
import { PairAvatars } from "@/components/PairAvatars";
import { GrowthProgress } from "@/components/GrowthProgress";
import { PlantMascot } from "@/components/PlantMascot";
import { useGrowth } from "@/hooks/useGrowth";
import { useMe } from "@/hooks/useMe";
import { useTasks } from "@/hooks/useTasks";
import { ApiError, apiFetch } from "@/lib/api";
import { eventColor, type EventColor } from "@/lib/event-colors";
import { addDays, APP_TIMEZONE, dateLabel, dayKey, nextAnniversary, pluralDays } from "@/lib/dates";

interface HomeEvent {
  id: string;
  occurrenceAt: string;
  title: string;
  isAllDay: boolean;
  ownerId: string | null;
  color: EventColor | null;
}

function loadError(error: unknown): string {
  if (error instanceof ApiError) return `${error.message} (${error.status}, ${error.code})`;
  if (error instanceof Error) return error.message;
  return "Неизвестная ошибка";
}

function eventWhen(event: HomeEvent, today: string) {
  const day = dayKey(event.occurrenceAt);
  const date = day === today ? "Сегодня" : day === addDays(today, 1) ? "Завтра" : dateLabel(day);
  if (event.isAllDay) return `${date} · весь день`;
  const time = new Intl.DateTimeFormat("ru", { timeZone: APP_TIMEZONE, hour: "2-digit", minute: "2-digit" })
    .format(new Date(event.occurrenceAt));
  return `${date} · ${time}`;
}

export default function Home() {
  const { data: me } = useMe();
  const growth = useGrowth();
  const tasks = useTasks("shared");
  const today = dayKey(new Date());
  const from = new Date(`${today}T00:00:00+03:00`).toISOString();
  const to = new Date(`${addDays(today, 30)}T23:59:59.999+03:00`).toISOString();
  const events = useQuery({
    queryKey: ["events", "home", from, to],
    queryFn: () => apiFetch<{ events: HomeEvent[] }>(`/api/events?${new URLSearchParams({ from, to })}`),
    refetchInterval: 5000,
  });
  const pair = me?.pair;
  const names = pair?.users.map(user => user.displayName ?? user.firstName).join(" & ") ?? "Наша пара";
  const activeTasks = tasks.data?.tasks.filter(task => task.status !== "DONE") ?? [];
  const myTasks = activeTasks.filter(task => task.assignedToId === me?.user.id).length;
  const todaysEvents = events.data?.events.filter(event => dayKey(event.occurrenceAt) === today).length ?? 0;
  const now = Date.now();
  const upcomingEvents = events.data?.events.filter(event =>
    event.isAllDay ? dayKey(event.occurrenceAt) >= today : +new Date(event.occurrenceAt) >= now
  ) ?? [];
  const anniversary = pair?.anniversaryDate ? nextAnniversary(pair.anniversaryDate, today) : null;
  const upcoming = [
    ...upcomingEvents.map(event => ({ kind: "event" as const, at: +new Date(event.occurrenceAt), event })),
    ...(anniversary && anniversary.daysUntil <= 30 ? [{ kind: "anniversary" as const, at: +new Date(`${anniversary.day}T00:00:00+03:00`), anniversary }] : []),
  ].sort((a, b) => a.at - b.at).slice(0, 3);

  return <main className="relative isolate flex min-h-full flex-col gap-5 overflow-hidden bg-bg px-5 pb-28 pt-6 text-ink">
    <div aria-hidden="true" className="home-aura pointer-events-none absolute -left-24 top-0 -z-10 h-72 w-72 rounded-full" />
    <div aria-hidden="true" className="home-aura pointer-events-none absolute -right-28 top-56 -z-10 h-80 w-80 rounded-full opacity-70" />
    <Link to="/us" className="flex items-center gap-2.5" aria-label={`О паре: ${names}`}>
      <PairAvatars users={pair?.users ?? []} femaleUserId={pair?.femaleUserId} />
      <span className="min-w-0 flex-1"><span className="block truncate font-display text-base font-bold">{names}</span>
        <span className="block text-xs text-ink-muted">{growth.data ? `${pluralDays(growth.data.stats.togetherDays)} вместе` : "Наше общее место"}</span></span>
      <ChevronRight size={17} className="text-ink-faint" />
    </Link>

    <section aria-label="Росток" className="relative flex flex-col items-center px-5 pb-1 pt-1 text-center">
      <div aria-hidden="true" className="home-aura pointer-events-none absolute -top-5 h-64 w-72 rounded-full" />
      <div className="relative"><PlantMascot stage={growth.data?.growth.stage ?? 0} size={200} /></div>
      <h1 className="relative -mt-1 font-display text-[23px] font-bold leading-tight">{pair?.plantName ?? "Росток"}</h1>
      {growth.isLoading && <p role="status" className="mt-1 text-xs text-ink-muted">Считаем ваш прогресс…</p>}
      {growth.isError && <button onClick={() => growth.refetch()} className="mt-2 text-sm text-accent">Не удалось загрузить рост: {loadError(growth.error)}. Повторить</button>}
      {growth.data && <div className="relative mt-1 w-full max-w-[220px]">
        <p className="mb-3 text-xs text-ink-muted">Стадия {growth.data.growth.stage + 1} из 5{growth.data.growth.withered ? " · ждёт новых дел" : ""}</p>
        <GrowthProgress growth={growth.data.growth} />
      </div>}
      <Link to="/us" className="relative mt-4 text-xs font-semibold text-accent">Посмотреть путь роста →</Link>
    </section>

    <div className="grid grid-cols-2 gap-3">
      <Link to="/calendar" className="rounded-[18px] border border-border bg-surface p-4">
        <CalendarDays size={20} className="text-accent" />
        <p className="mt-2 text-xl font-bold tabular-nums">{events.isLoading ? "…" : events.isError ? "—" : todaysEvents}</p>
        <p className="mt-1 text-xs text-ink-muted">событий сегодня</p>
      </Link>
      <Link to="/tasks" className="rounded-[18px] border border-border bg-surface p-4">
        <CheckCheck size={20} className="text-accent" />
        <p className="mt-2 text-xl font-bold tabular-nums">{tasks.isLoading ? "…" : tasks.isError ? "—" : activeTasks.length}</p>
        <p className="mt-1 text-xs text-ink-muted">активных · {myTasks} моих</p>
      </Link>
    </div>

    <section className="flex flex-col gap-3" aria-labelledby="upcoming-title">
      <div className="flex items-center justify-between"><h2 id="upcoming-title" className="font-display text-base font-semibold">Ближайшее</h2><Link to="/calendar" className="text-xs text-accent">Календарь →</Link></div>
      {events.isError && <button onClick={() => events.refetch()} className="rounded-2xl border border-border bg-surface p-4 text-left text-sm text-accent">Не удалось загрузить события: {loadError(events.error)}. Повторить</button>}
      {events.isLoading && <p role="status" className="text-sm text-ink-muted">Загружаем события…</p>}
      {!events.isLoading && !events.isError && upcoming.length === 0 && <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-ink-muted">Пока нет ближайших событий. Добавьте ваш первый план в календаре.</p>}
      {upcoming.map(item => item.kind === "anniversary" ?
        <Link key="anniversary" to="/us" className="flex items-center gap-3 rounded-2xl border border-accent-soft-border bg-accent-soft p-3.5">
          <Heart size={18} className="fill-accent text-accent" />
          <span className="flex-1"><span className="block text-sm font-semibold">Годовщина знакомства</span><span className="text-xs text-ink-muted">{item.anniversary.daysUntil === 0 ? "Сегодня" : `Через ${pluralDays(item.anniversary.daysUntil)}`}</span></span>
          <ChevronRight size={16} className="text-ink-faint" />
        </Link> : <Link key={`${item.event.id}-${item.event.occurrenceAt}`} to="/calendar" data-event-color={eventColor(item.event.color, item.event.ownerId)} className="event-color flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5">
          <span className="event-color-dot h-2.5 w-2.5 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.event.title}</span><span className="text-xs text-ink-muted">{eventWhen(item.event, today)} · {item.event.ownerId ? "Личное" : "Общее"}</span></span>
          <ChevronRight size={16} className="shrink-0 text-ink-faint" />
        </Link>)}
    </section>

    <section className="flex flex-col gap-3" aria-labelledby="task-title">
      <div className="flex items-center justify-between"><h2 id="task-title" className="font-display text-base font-semibold">Актуальные задачи</h2><Link to="/tasks" className="text-xs text-accent">Все задачи →</Link></div>
      {tasks.isError && <button onClick={() => tasks.refetch()} className="rounded-2xl border border-border bg-surface p-4 text-left text-sm text-accent">Не удалось загрузить задачи: {loadError(tasks.error)}. Повторить</button>}
      {tasks.isLoading && <p role="status" className="text-sm text-ink-muted">Загружаем задачи…</p>}
      {!tasks.isLoading && !tasks.isError && activeTasks.length === 0 && <Link to="/tasks" className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-4 text-sm text-ink-muted"><Sprout size={18} className="text-accent" />Пока нет задач. Придумаем первое общее дело?</Link>}
      {activeTasks.slice(0, 3).map(task => <Link key={task.id} to="/tasks" className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-accent">{task.status === "IN_PROGRESS" && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{task.title}</span><span className="text-xs text-ink-muted">{task.dueAt ? dateLabel(dayKey(task.dueAt)) : "Без срока"} · {task.assignedToId === me?.user.id ? "Моя" : task.assignedToId ? "Партнёра" : "Свободная"}</span></span>
        <ChevronRight size={16} className="shrink-0 text-ink-faint" />
      </Link>)}
    </section>
  </main>;
}
