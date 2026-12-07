import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Camera, Check, ChevronRight, Gift, Heart, Settings, Sprout } from "lucide-react";
import { Link } from "react-router-dom";
import { GrowthProgress } from "@/components/GrowthProgress";
import { PairAvatars } from "@/components/PairAvatars";
import { PhotoImage } from "@/components/PhotoImage";
import { PlantMascot } from "@/components/PlantMascot";
import { useGrowth } from "@/hooks/useGrowth";
import type { Stage } from "@/hooks/useGrowth";
import { useMe } from "@/hooks/useMe";
import { apiFetch } from "@/lib/api";
import { dateLabel, dayKey, nextAnniversary, pluralDays } from "@/lib/dates";
import type { WishlistSummary } from "@/lib/wishlists";

export default function Us() {
  const { data: me } = useMe();
  const growth = useGrowth();
  const lists = useQuery({ queryKey: ["wishlists"], queryFn: () => apiFetch<{ wishlists: WishlistSummary[] }>("/api/wishlists"), refetchInterval: 5000 });
  const pair = me?.pair;
  const names = pair?.users.map(user => user.displayName ?? user.firstName).join(" & ") ?? "Наша пара";
  const count = lists.data?.wishlists.length;
  const listCount = count === undefined ? "Загружаем…" : count === 0 ? "Пока нет списков" :
    `${count} ${count % 10 === 1 && count % 100 !== 11 ? "виш-лист" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "виш-листа" : "виш-листов"}`;
  const today = dayKey(new Date());
  const anniversary = pair?.anniversaryDate ? nextAnniversary(pair.anniversaryDate, today) : null;

  return <main className="flex min-h-full flex-col gap-[22px] bg-bg px-5 pb-28 pt-6 text-ink">
    <header className="flex items-center justify-between">
      <h1 className="font-display text-[22px] font-bold">Мы</h1>
      <Link to="/us/settings" aria-label="Настройки" title="Настройки" className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-ink">
        <Settings size={21} />
      </Link>
    </header>

    <div className={"relative flex h-[172px] w-full items-center justify-center overflow-hidden rounded-[20px] border border-border text-center " + (!pair?.photoUrl ? "pair-photo-placeholder" : "bg-surface")}>
      {pair?.photoUrl ? <PhotoImage url={pair.photoUrl} alt={`Фото пары: ${names}`} className="h-full w-full object-cover" /> :
        <span className="flex flex-col items-center gap-2 text-ink-muted"><span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface/60"><Camera size={23} /></span><span className="text-xs">Фото пары</span></span>}
      <span className="absolute bottom-3 left-3"><PairAvatars users={pair?.users ?? []} femaleUserId={pair?.femaleUserId} size={36} /></span>
    </div>

    <div className="text-center"><p className="text-[15px] font-semibold">{names}</p>
      {growth.data && <p className="mt-1 text-xs text-ink-muted">Вместе с {dateLabel(growth.data.stats.togetherSince)} · {pluralDays(growth.data.stats.togetherDays)}</p>}
      {growth.isLoading && <p role="status" className="mt-1 text-xs text-ink-muted">Считаем вашу историю…</p>}
      {growth.isError && <button onClick={() => growth.refetch()} className="mt-1 text-xs text-accent">Не удалось загрузить статистику. Повторить</button>}
    </div>

    {anniversary && <div className="flex items-center gap-3 rounded-[18px] border border-accent-soft-border bg-accent-soft p-4 text-left">
      <Heart size={24} className="shrink-0 fill-accent text-accent" />
      <span className="flex-1"><span className="block text-xs text-ink-muted">До годовщины знакомства</span><span className="mt-1 block text-xl font-bold text-accent">{anniversary.daysUntil === 0 ? "Сегодня!" : pluralDays(anniversary.daysUntil)}</span></span>
      <span className="text-right text-xs text-ink-muted">{dateLabel(anniversary.day)}</span>
    </div>}

    <section className="flex flex-col gap-3" aria-labelledby="stats-title">
      <h2 id="stats-title" className="font-display text-base font-semibold">Статистика</h2>
      <div className="grid grid-cols-3 gap-2.5">
        <Stat value={growth.data?.stats.totalTasksCompleted} label="задач выполнено" />
        <Stat value={growth.data?.stats.eventsCreatedTotal} label="общих событий" />
        <Stat value={growth.data?.stats.bestStreakDays} label="лучшая серия подряд" />
      </div>
    </section>

    <Link to="/us/wishlists" className="flex items-center gap-3 rounded-[16px] border border-border bg-surface p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent"><Gift size={18} /></span>
      <span className="flex-1"><span className="block text-sm font-semibold">Виш-листы</span><span className="mt-0.5 block text-xs text-ink-muted">{lists.isError ? "Не удалось загрузить" : listCount}</span></span>
      <ChevronRight size={16} className="text-ink-faint" />
    </Link>

    <section className="flex flex-col gap-3.5" aria-labelledby="path-title">
      <div className="flex flex-wrap items-baseline gap-x-2"><h2 id="path-title" className="font-display text-base font-semibold">Путь роста</h2>
        {growth.data && <span className="text-xs text-ink-faint">{pair?.plantName ?? "Росток"} · стадия {growth.data.growth.stage + 1} из 5</span>}
      </div>
      {growth.data && <>
        <div className="flex items-start justify-between gap-1">
          {([0, 1, 2, 3, 4] as Stage[]).map(stage => <div key={stage} className={"flex min-w-0 flex-col items-center gap-1 " + (stage === growth.data!.growth.stage ? "text-accent" : "text-ink-faint")}>
            <PlantMascot stage={stage} size={stage === growth.data!.growth.stage ? 60 : 49} shadow={false} locked={stage > growth.data!.growth.rawStage} />
            <span className="text-[11px] tabular-nums">{stage + 1}</span>
          </div>)}
        </div>
        <GrowthProgress growth={growth.data.growth} showChecklist />
        {growth.data.growth.withered && <p className="rounded-xl bg-accent-soft p-3 text-xs text-ink-body">Растение ждёт нового общего дела. Уже достигнутая стадия сохранена.</p>}
      </>}
    </section>

    <section className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-[18px]" aria-labelledby="how-title">
      <h2 id="how-title" className="font-display text-sm font-semibold">Как растёт {pair?.plantName ?? "Росток"}</h2>
      <HowRow icon={<Check size={17} />} text="Впервые выполненная задача помогает росту — вклад каждого важен" />
      <HowRow icon={<CalendarDays size={17} />} text="Создавайте общие события и планы" />
      <HowRow icon={<Sprout size={17} />} text="Заходите оба в разные дни, чтобы собрать серию" />
    </section>

  </main>;
}

function Stat({ value, label }: { value: number | undefined; label: string }) {
  return <div className="flex min-h-[94px] flex-col items-center justify-center gap-1 rounded-[16px] border border-border bg-surface p-2 text-center">
    <span className="text-xl font-bold tabular-nums">{value ?? "…"}</span><span className="text-[11px] leading-tight text-ink-muted">{label}</span>
  </div>;
}

function HowRow({ icon, text }: { icon: ReactNode; text: string }) {
  return <div className="flex items-center gap-3 text-[13px] text-ink-body"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent">{icon}</span><span>{text}</span></div>;
}
