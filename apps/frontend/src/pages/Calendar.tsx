import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Clock3, Heart, Plus, Repeat2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useMe } from "@/hooks/useMe";
import type { PairUser } from "@/hooks/useMe";
import { BottomSheet } from "@/components/BottomSheet";
import { EVENT_COLORS, eventColor, eventColorLabel, type EventColor } from "@/lib/event-colors";

type Recurrence = "NONE" | "WEEKLY" | "MONTHLY" | "YEARLY";
type CalendarView = "day" | "week" | "month";
interface CalendarEvent {
  id: string; eventId: string; title: string; note: string | null;
  startsAt: string; occurrenceAt: string; isAllDay: boolean;
  recurrence: Recurrence; recurrenceEnd: string | null;
  reminderOffsetMinutes: number | null; createdById: string; ownerId: string | null;
  color: EventColor | null;
}
const labels: Record<Recurrence, string> = { NONE: "Не повторяется", WEEKLY: "Каждую неделю", MONTHLY: "Каждый месяц", YEARLY: "Каждый год" };
const zone = "Europe/Moscow";
function dayKey(value: string | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  return ["year", "month", "day"].map(type => parts.find(p => p.type === type)!.value).join("-");
}
function addDays(day: string, count: number) { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + count); return d.toISOString().slice(0, 10); }
function mondayOf(day: string) { return addDays(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7)); }
function shiftMonth(day: string, amount: number, preferredDate: number) {
  const [year, month] = day.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + amount, 1));
  const lastDate = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(preferredDate, lastDate));
  return first.toISOString().slice(0, 10);
}
function dateLabel(day: string) { return new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric", timeZone: zone }).format(new Date(day + "T12:00:00Z")); }
function periodLabel(day: string, view: CalendarView) {
  if (view === "day") return dateLabel(day);
  if (view === "month") return new Intl.DateTimeFormat("ru", { month: "long", year: "numeric", timeZone: zone }).format(new Date(day + "T12:00:00Z"));
  const start = mondayOf(day);
  const end = addDays(start, 6);
  return `${new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: zone }).format(new Date(start + "T12:00:00Z"))} — ${new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: zone }).format(new Date(end + "T12:00:00Z"))}`;
}
function timeLabel(value: string) { return new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(value)); }
function personName(user: PairUser | undefined) { return user?.displayName ?? user?.firstName ?? "Партнёр"; }
function reminderLabel(minutes: number | null) {
  if (minutes === null) return "Не напоминать";
  if (minutes === 60) return "За 1 час";
  if (minutes === 1440) return "За 1 день";
  return `За ${minutes} мин`;
}
const inputClass = "w-full min-w-0 rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent";
const dayName = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const WEEK_PREVIEW_LIMIT = 5;
function dayHeading(day: string, today: string) {
  const diff = Math.round((+new Date(day + "T12:00:00Z") - +new Date(today + "T12:00:00Z")) / 86400000);
  const plural = diff % 10 === 1 && diff % 100 !== 11 ? "день" : diff % 10 >= 2 && diff % 10 <= 4 && (diff % 100 < 12 || diff % 100 > 14) ? "дня" : "дней";
  const prefix = diff === 0 ? "Сегодня" : diff === 1 ? "Завтра" : diff > 1 ? `Через ${diff} ${plural}` : "";
  return `${prefix ? prefix + ", " : ""}${new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", timeZone: zone }).format(new Date(day + "T12:00:00Z"))}`;
}

export default function CalendarPage() {
  const [selected, setSelected] = useState(() => dayKey(new Date()));
  const [view, setView] = useState<CalendarView>("week");
  const [editing, setEditing] = useState<CalendarEvent | "new" | null>(null);
  const [viewing, setViewing] = useState<CalendarEvent | null>(null);
  const monthPreferredDate = useRef(Number(selected.slice(-2)));
  const weekTouchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressWeekClick = useRef(false);
  const { data: me } = useMe();
  const today = dayKey(new Date());
  const weekStart = mondayOf(selected);
  const monthStart = selected.slice(0, 7) + "-01";
  const gridStart = mondayOf(monthStart);
  const monthLast = new Date(Date.UTC(Number(selected.slice(0, 4)), Number(selected.slice(5, 7)), 0)).getUTCDate();
  const gridEnd = addDays(mondayOf(`${selected.slice(0, 7)}-${String(monthLast).padStart(2, "0")}`), 6);
  const visibleStart = view === "day" ? selected : view === "week" ? weekStart : gridStart;
  const visibleEnd = view === "day" ? selected : view === "week" ? addDays(weekStart, 6) : gridEnd;
  const days = Array.from({ length: view === "week" ? 7 : 0 }, (_, i) => addDays(weekStart, i));
  const monthDays = Array.from({ length: Math.round((+new Date(gridEnd + "T12:00:00Z") - +new Date(gridStart + "T12:00:00Z")) / 86400000) + 1 }, (_, i) => addDays(gridStart, i));
  const from = new Date(visibleStart + "T00:00:00+03:00").toISOString();
  const to = new Date(visibleEnd + "T23:59:59.999+03:00").toISOString();
  const query = useQuery({ queryKey: ["events", from, to], queryFn: () => apiFetch<{ events: CalendarEvent[] }>(`/api/events?${new URLSearchParams({ from, to })}`), refetchInterval: 5000 });
  const events = query.data?.events ?? [];
  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const day = dayKey(event.occurrenceAt);
    const dayEvents = eventsByDay.get(day) ?? [];
    dayEvents.push(event);
    eventsByDay.set(day, dayEvents);
  }
  for (const dayEvents of eventsByDay.values()) {
    dayEvents.sort((a, b) => Number(b.isAllDay) - Number(a.isAllDay) || +new Date(a.occurrenceAt) - +new Date(b.occurrenceAt));
  }
  const selectedEvents = eventsByDay.get(selected) ?? [];
  const eventDays = new Set(eventsByDay.keys());
  function movePeriod(direction: -1 | 1) {
    setSelected(current => view === "month" ? shiftMonth(current, direction, monthPreferredDate.current) : addDays(current, direction * (view === "week" ? 7 : 1)));
  }
  function finishWeekSwipe(x: number, y: number) {
    const start = weekTouchStart.current;
    weekTouchStart.current = null;
    if (!start) return;
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    suppressWeekClick.current = true;
    window.setTimeout(() => { suppressWeekClick.current = false; }, 350);
    movePeriod(dx < 0 ? 1 : -1);
  }
  return <div className="relative flex min-h-[calc(100dvh-84px)] flex-col gap-5 bg-bg px-5 pb-28 pt-6 text-ink">
    <h1 className="font-display text-[22px] font-bold leading-tight">Календарь</h1>
    <div role="group" aria-label="Режим календаря" className="grid grid-cols-3 gap-1 rounded-[14px] border border-border bg-surface p-1">
      {([ ["day", "День"], ["week", "Неделя"], ["month", "Месяц"] ] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={view === value} onClick={() => { if (value === "month") monthPreferredDate.current = Number(selected.slice(-2)); setView(value); }} className={"rounded-[10px] px-2 py-2.5 text-sm font-semibold " + (view === value ? "bg-accent-soft text-accent-soft-text" : "text-ink-muted")}>{label}</button>)}
    </div>
    <div className="flex items-center justify-between gap-2">
      <button type="button" aria-label="Предыдущий период" onClick={() => movePeriod(-1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink"><ChevronLeft size={20} /></button>
      <button type="button" onClick={() => { monthPreferredDate.current = Number(today.slice(-2)); setSelected(today); }} className="min-w-0 flex-1 text-center"><span className="block truncate text-sm font-semibold capitalize">{periodLabel(selected, view)}</span><span className="text-xs text-ink-muted">К сегодняшнему дню</span></button>
      <button type="button" aria-label="Следующий период" onClick={() => movePeriod(1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink"><ChevronRight size={20} /></button>
    </div>
    {view === "week" && <div aria-label="Дни недели, проведите в сторону для смены недели" onTouchStart={event => { weekTouchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }} onTouchEnd={event => finishWeekSwipe(event.changedTouches[0].clientX, event.changedTouches[0].clientY)} onTouchCancel={() => { weekTouchStart.current = null; }} onClickCapture={event => { if (suppressWeekClick.current) { event.preventDefault(); event.stopPropagation(); suppressWeekClick.current = false; } }} className="grid grid-cols-7 items-start gap-1 [touch-action:pan-y]">{days.map((day) => {
      const dayOfWeek = (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7;
      const dayEvents = eventsByDay.get(day) ?? [];
      const previewEvents = dayEvents.slice(0, WEEK_PREVIEW_LIMIT);
      const remaining = dayEvents.length - previewEvents.length;
      const previewLabel = previewEvents.map(event => `${event.isAllDay ? "Весь день" : timeLabel(event.occurrenceAt)} ${event.title}`).join("; ");
      return <button key={day} type="button" aria-label={`${dateLabel(day)}${day === today ? ", сегодня" : ""}${dayEvents.length ? `, событий: ${dayEvents.length}. ${previewLabel}${remaining ? `; и ещё ${remaining}` : ""}` : ", событий нет"}`} aria-pressed={day === selected} onClick={() => setSelected(day)} className={"flex min-w-0 flex-col items-center gap-1 rounded-[12px] border px-0.5 py-1.5 text-sm " + (day === selected ? "border-accent-soft-border bg-surface" : "border-transparent")}>
        <span className={"text-[11px] " + (day === today ? "font-semibold text-accent" : day < today ? "text-ink-faint" : "text-ink-muted")}>{dayName[dayOfWeek]}</span>
        <span className={"flex h-6 w-6 items-center justify-center rounded-full " + (day === selected ? "bg-accent font-bold text-bg" : day === today ? "font-bold text-accent" : day < today ? "text-ink-faint" : "text-ink")}>{Number(day.slice(-2))}</span>
        <span aria-hidden="true" className="mt-0.5 flex w-full flex-col gap-[3px]">
          {previewEvents.map(event => <span key={`${event.id}-${event.occurrenceAt}`} data-event-color={eventColor(event.color, event.ownerId)} className="event-color event-color-surface block w-full min-w-0 overflow-hidden rounded-[6px] border px-0.5 py-0.5 text-left text-ink-body">
            <span className="block sm:hidden">
              <span className="week-event-title text-[9px] font-semibold leading-[10px]">{event.title}</span>
              {!event.isAllDay && <span className="block text-[8px] leading-[9px] text-ink-muted">{timeLabel(event.occurrenceAt).replace(/^0/, "")}</span>}
            </span>
            <span className="hidden sm:block"><span className="week-event-title text-[9px] leading-[10px]">{!event.isAllDay && <span className="event-color-text font-semibold">{timeLabel(event.occurrenceAt).replace(/^0/, "")} </span>}{event.title}</span></span>
          </span>)}
          {remaining > 0 && <span className="block text-center text-[10px] font-semibold text-accent">+{remaining}</span>}
        </span>
      </button>;
    })}</div>}
    {view === "month" && <div aria-label="Дни месяца" className="grid grid-cols-7 gap-1">
      {dayName.map(name => <span key={name} className="py-1 text-center text-[11px] text-ink-muted">{name}</span>)}
      {monthDays.map(day => <button key={day} type="button" aria-label={`${dateLabel(day)}${day === today ? ", сегодня" : ""}${eventDays.has(day) ? ", есть события" : ""}`} aria-pressed={day === selected} onClick={() => { monthPreferredDate.current = Number(day.slice(-2)); setSelected(day); }} className={"relative flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl pb-1 text-sm " + (day === selected ? "bg-accent font-bold text-bg" : day.slice(0, 7) !== selected.slice(0, 7) || day < today ? "text-ink-faint" : "text-ink")}>
        {Number(day.slice(-2))}<span aria-hidden="true" className="absolute bottom-1 flex gap-0.5">
          {(eventsByDay.get(day) ?? []).slice(0, 3).map(event => <span key={`${event.id}-${event.occurrenceAt}`} data-event-color={eventColor(event.color, event.ownerId)} className="event-color event-color-dot h-1.5 w-1.5 rounded-full border border-bg" />)}
          {day === today && !eventDays.has(day) && <span className={"h-1 w-1 rounded-full " + (day === selected ? "bg-bg" : "bg-accent")} />}
        </span>
      </button>)}
    </div>}
    {query.isLoading && <p role="status" className="py-10 text-center text-ink-muted">Загружаем события…</p>}
    {query.isError && <div role="alert" className="py-8 text-center"><p>Не удалось загрузить календарь</p><button onClick={() => query.refetch()} className="p-3 text-accent">Повторить</button></div>}
    {!query.isLoading && !query.isError && !selectedEvents.length && <p className="py-8 text-center text-sm text-ink-muted">На этот день событий нет.</p>}
    {!query.isLoading && !query.isError && selectedEvents.length > 0 && <section className="flex flex-col gap-2.5"><h2 className="text-xs uppercase tracking-[0.04em] text-ink-faint">{dayHeading(selected, today)}</h2>
        {selectedEvents.map(event => {
          const owner = me?.pair?.users.find(user => user.id === event.ownerId);
          const anniversary = event.isAllDay && event.recurrence === "YEARLY";
          return <button key={event.id + event.occurrenceAt} data-event-color={eventColor(event.color, event.ownerId)} onClick={() => setViewing(event)} className={"event-color flex min-h-[72px] items-center gap-3 rounded-[16px] border p-3.5 text-left " + (anniversary ? "event-color-surface" : "border-border bg-surface")}>
            {anniversary ? <Heart size={18} className="event-color-text shrink-0 fill-current" /> : <span className="event-color-dot h-2.5 w-2.5 shrink-0 rounded-full" />}
            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{event.title}</span><span className="block text-xs text-ink-muted">{event.isAllDay ? "Весь день" : timeLabel(event.occurrenceAt)} · {event.ownerId ? `Личное: ${personName(owner)}` : "Общее"}</span></span>
          </button>;
        })}
      </section>}
    <button aria-label={selected < today ? "Нельзя добавить событие на прошедшую дату" : "Новое событие"} disabled={selected < today} onClick={() => setEditing("new")} className="fixed bottom-[104px] right-5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent text-bg shadow-[0_8px_20px_rgb(var(--color-accent)/0.35)] disabled:opacity-40"><Plus size={22} strokeWidth={2.4} /></button>
    {viewing && <EventDetails event={viewing} members={me?.pair?.users ?? []} canEdit={viewing.createdById === me?.user.id} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewing); setViewing(null); }} />}
    {editing && <EventSheet key={editing === "new" ? selected : editing.id} event={editing === "new" ? undefined : editing} day={selected} members={me?.pair?.users ?? []} onClose={() => setEditing(null)} />}
  </div>;
}

function EventDetails({ event, members, canEdit, onClose, onEdit }: { event: CalendarEvent; members: PairUser[]; canEdit: boolean; onClose: () => void; onEdit: () => void }) {
  const creator = members.find(user => user.id === event.createdById);
  const owner = members.find(user => user.id === event.ownerId);
  const colorName = eventColorLabel(event.color, event.ownerId);
  return <BottomSheet title="Событие" onClose={onClose}>
    <div className="flex max-h-[75dvh] flex-col gap-4 overflow-y-auto text-sm text-ink">
      <h3 className="break-words font-display text-xl font-bold">{event.title}</h3>
      <dl className="flex flex-col gap-3 rounded-[16px] border border-border bg-bg p-4">
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Дата</dt><dd className="text-right">{dateLabel(dayKey(event.occurrenceAt))}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Время</dt><dd className="text-right">{event.isAllDay ? "Весь день" : timeLabel(event.occurrenceAt)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Для кого</dt><dd className="text-right">{event.ownerId ? `Личное · ${personName(owner)}` : "Общее"}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Цвет</dt><dd data-event-color={eventColor(event.color, event.ownerId)} className="event-color flex items-center gap-2 text-right"><span className="event-color-dot h-3 w-3 rounded-full" />{colorName}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Повторение</dt><dd className="text-right">{labels[event.recurrence]}</dd></div>
        {event.recurrenceEnd && <div className="flex justify-between gap-4"><dt className="text-ink-muted">Повторять до</dt><dd className="text-right">{dateLabel(dayKey(event.recurrenceEnd))}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Напоминание</dt><dd className="text-right">{reminderLabel(event.reminderOffsetMinutes)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink-muted">Создал(а)</dt><dd className="text-right">{personName(creator)}</dd></div>
      </dl>
      {event.reminderOffsetMinutes !== null && <p className="text-xs text-ink-faint">Напоминание придёт в чат с ботом, если оно включено в настройках.</p>}
      {event.note && <div><p className="mb-1.5 text-xs text-ink-faint">Заметка</p><p className="whitespace-pre-wrap break-words">{event.note}</p></div>}
      {canEdit && <button onClick={onEdit} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg">Изменить</button>}
    </div>
  </BottomSheet>;
}

function EventSheet({ event, day, members, onClose }: { event?: CalendarEvent; day: string; members: PairUser[]; onClose: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event ? dayKey(event.startsAt) : day);
  const [time, setTime] = useState(event ? timeLabel(event.startsAt) : "12:00");
  const [allDay, setAllDay] = useState(event?.isAllDay ?? false);
  const [repeat, setRepeat] = useState<Recurrence>(event?.recurrence ?? "NONE");
  const [end, setEnd] = useState(event?.recurrenceEnd ? dayKey(event.recurrenceEnd) : "");
  const [note, setNote] = useState(event?.note ?? "");
  const [reminder, setReminder] = useState(event?.reminderOffsetMinutes?.toString() ?? "");
  const [ownerId, setOwnerId] = useState(event?.ownerId ?? "");
  const [color, setColor] = useState<EventColor | "">(
    event?.color === eventColor(null, event?.ownerId ?? null) ? "" : event?.color ?? ""
  );
  const automaticColor = eventColor(null, ownerId || null);
  const selectableColors = EVENT_COLORS.filter(choice => choice.value !== automaticColor);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mutation = useMutation({
    mutationFn: async (remove: boolean) => {
      if (remove) return apiFetch(`/api/events/${event!.id}`, { method: "DELETE" });
      const body = { title: title.trim(), note: note.trim() || null, startsAt: new Date(`${date}T${allDay ? "00:00" : time}:00+03:00`).toISOString(), isAllDay: allDay, recurrence: repeat, recurrenceEnd: repeat !== "NONE" && end ? new Date(end + "T23:59:59.999+03:00").toISOString() : null, reminderOffsetMinutes: reminder ? Number(reminder) : null, ownerId: ownerId || null, color: color || null };
      return apiFetch(event ? `/api/events/${event.id}` : "/api/events", { method: event ? "PATCH" : "POST", body: JSON.stringify(body) });
    },
    onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ["events"] }), client.invalidateQueries({ queryKey: ["growth"] })]); onClose(); },
  });
  return <BottomSheet title={event ? "Изменить событие" : "Новое событие"} onClose={() => !mutation.isPending && onClose()}>
    <form className="flex max-h-[min(660px,75dvh)] flex-col gap-4 overflow-y-auto" onSubmit={e => { e.preventDefault(); mutation.mutate(false); }}>
      {event?.recurrence !== undefined && event.recurrence !== "NONE" && <p className="text-xs text-ink-muted">Изменения и удаление применяются ко всей серии. Дата ниже — начало серии.</p>}
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Название<input required maxLength={200} placeholder="Название события" autoFocus value={title} onChange={e => setTitle(e.target.value)} className={inputClass + " border-[1.5px] focus:border-accent"} /></label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="min-w-0 text-xs text-ink-faint">Дата<div className="mt-1.5 flex items-center gap-2 rounded-xl border border-border bg-bg px-3 py-3"><CalendarDays size={16} className="shrink-0 text-ink-muted" /><input type="date" required min={event ? "1900-01-01" : dayKey(new Date())} max="2100-12-31" value={date} onChange={e => setDate(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none" /></div></label>
        <label className="min-w-0 text-xs text-ink-faint">Время<div className="mt-1.5 flex items-center gap-2 rounded-xl border border-border bg-bg px-3 py-3"><Clock3 size={16} className="shrink-0 text-ink-muted" /><input type="time" required disabled={allDay} value={time} onChange={e => setTime(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none disabled:opacity-40" /></div></label>
      </div>
      <label className="flex items-center gap-2.5 text-[13px] text-ink-muted"><input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} className="accent-accent" />Весь день</label>
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Для кого<select value={ownerId} onChange={e => { const nextOwnerId = e.target.value; setOwnerId(nextOwnerId); if (color === eventColor(null, nextOwnerId || null)) setColor(""); }} className={inputClass}><option value="">Общее для пары</option>{members.map(member => <option key={member.id} value={member.id}>Личное · {personName(member)}</option>)}</select></label>
      <div role="group" aria-label="Цвет события" className="flex flex-col gap-1.5"><p className="text-xs text-ink-faint">Цвет события</p><div className="grid grid-cols-4 gap-2">
        <button type="button" aria-pressed={color === ""} onClick={() => setColor("")} data-event-color={eventColor(null, ownerId || null)} className={"event-color flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-1 py-1.5 " + (color === "" ? "border-accent" : "border-border")}><span className="event-color-swatch h-5 w-5 rounded-full" /><span className="max-w-full break-words text-[10px] leading-tight text-ink">{eventColorLabel(null, ownerId || null)}</span></button>
        {selectableColors.map(choice => <button key={choice.value} type="button" aria-label={choice.label} aria-pressed={color === choice.value} onClick={() => setColor(choice.value)} data-event-color={choice.value} className={"event-color flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-1 py-1.5 " + (color === choice.value ? "border-accent" : "border-border")}><span className="event-color-swatch h-5 w-5 rounded-full" /><span className="text-[10px] text-ink">{choice.label}</span></button>)}
      </div></div>
      <label className="flex items-center gap-2.5 rounded-xl border border-border bg-bg px-3.5 py-3"><Repeat2 size={17} className="shrink-0 text-ink-muted" /><span className="flex-1 text-[13px] text-ink-muted">Повторять</span><select aria-label="Повторять" value={repeat} onChange={e => setRepeat(e.target.value as Recurrence)} className="max-w-[55%] appearance-none bg-transparent text-right text-[13px] text-ink outline-none">{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><ChevronRight size={15} className="shrink-0 text-ink-faint" /></label>
      {repeat !== "NONE" && <label className="text-xs text-ink-faint">Повторять до (необязательно)<input type="date" min={date} max="2100-12-31" value={end} onChange={e => setEnd(e.target.value)} className={inputClass + " mt-1.5"} /></label>}
      <label className="flex items-center gap-2.5 rounded-xl border border-border bg-bg px-3.5 py-3"><Bell size={17} className="shrink-0 text-ink-muted" /><span className="flex-1 text-[13px] text-ink-muted">Напомнить</span><select aria-label="Напомнить" value={reminder} onChange={e => setReminder(e.target.value)} className="max-w-[55%] appearance-none bg-transparent text-right text-[13px] text-ink outline-none"><option value="">Не напоминать</option><option value="15">За 15 минут</option><option value="60">За 1 час</option><option value="1440">За 1 день</option></select><ChevronRight size={15} className="shrink-0 text-ink-faint" /></label>
      {reminder && <p className="-mt-3 text-[11px] text-ink-faint">Напоминание придёт в чат с ботом. Для личного события — только его владельцу.</p>}
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Заметка (необязательно)<textarea maxLength={2000} placeholder="Например, адрес места или что взять с собой" value={note} onChange={e => setNote(e.target.value)} className={inputClass + " min-h-[56px] resize-none"} rows={2} /></label>
      {mutation.isError && <p role="alert" className="text-sm text-partner">{mutation.error.message}</p>}
      <button disabled={mutation.isPending || !title.trim()} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">{mutation.isPending ? "Сохраняем…" : event ? "Сохранить" : "Создать событие"}</button>
      {event && (confirmDelete ? <div className="flex flex-col gap-2"><p className="text-sm text-ink">{event.recurrence === "NONE" ? "Удалить событие?" : "Удалить всю серию событий?"}</p><button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate(true)} className="p-3 text-partner">Да, удалить</button><button type="button" onClick={() => setConfirmDelete(false)} className="p-3 text-ink-muted">Отмена</button></div> : <button type="button" onClick={() => setConfirmDelete(true)} className="p-3 text-partner">Удалить{event.recurrence !== "NONE" ? " всю серию" : " событие"}</button>)}
    </form>
  </BottomSheet>;
}
