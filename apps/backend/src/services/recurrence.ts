import { ApiError } from "../lib/errors.js";

export interface RecurringEvent {
  id: string;
  startsAt: Date;
  recurrence: "NONE" | "WEEKLY" | "MONTHLY" | "YEARLY";
  recurrenceEnd: Date | null;
}
const DAY = 86400000;
// Calendar wall time is Europe/Moscow (UTC+03:00); independent of host timezone.
const OFFSET = 3 * 3600000;
export function validateRange(from: Date, to: Date) {
  if (!Number.isFinite(+from) || !Number.isFinite(+to) || from > to)
    throw new ApiError(400, "INVALID_RANGE", "Некорректный диапазон дат");
  const limit = new Date(from);
  limit.setUTCFullYear(limit.getUTCFullYear() + 2);
  if (to > limit) throw new ApiError(400, "RANGE_TOO_LARGE", "Выберите диапазон не больше двух лет");
}
export function expandOccurrences<T extends RecurringEvent>(event: T, from: Date, to: Date) {
  validateRange(from, to);
  const result: (T & { eventId: string; occurrenceAt: Date })[] = [];
  const end = Math.min(+to, event.recurrenceEnd ? +event.recurrenceEnd : Infinity);
  const base = new Date(+event.startsAt + OFFSET);
  const target = new Date(+from + OFFSET);
  let index = 0;
  if (event.recurrence === "WEEKLY") index = Math.max(0, Math.floor((+from - +event.startsAt) / (7 * DAY)));
  if (event.recurrence === "MONTHLY") index = Math.max(0, (target.getUTCFullYear() - base.getUTCFullYear()) * 12 + target.getUTCMonth() - base.getUTCMonth());
  if (event.recurrence === "YEARLY") index = Math.max(0, target.getUTCFullYear() - base.getUTCFullYear());
  for (;;) {
    let at = new Date(event.startsAt);
    if (event.recurrence === "WEEKLY") at = new Date(+at + index * 7 * DAY);
    if (event.recurrence === "MONTHLY" || event.recurrence === "YEARLY") {
      const wall = new Date(base);
      wall.setUTCDate(1);
      if (event.recurrence === "MONTHLY") wall.setUTCMonth(base.getUTCMonth() + index);
      else wall.setUTCFullYear(base.getUTCFullYear() + index);
      const last = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() + 1, 0)).getUTCDate();
      wall.setUTCDate(Math.min(base.getUTCDate(), last));
      at = new Date(+wall - OFFSET);
    }
    if (+at > end) break;
    if (at >= from) result.push({ ...event, eventId: event.id, occurrenceAt: at });
    if (event.recurrence === "NONE" || result.length >= 400) break;
    index++;
  }
  return result;
}
