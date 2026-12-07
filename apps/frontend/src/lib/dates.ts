export const APP_TIMEZONE = "Europe/Moscow";

export function dayKey(value: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)!.value).join("-");
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
  return Math.round((+new Date(`${end}T12:00:00Z`) - +new Date(`${start}T12:00:00Z`)) / 86_400_000);
}

export function dateLabel(day: string): string {
  return new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric", timeZone: APP_TIMEZONE })
    .format(new Date(`${day}T12:00:00Z`));
}

export function nextAnniversary(value: string, today = dayKey(new Date())) {
  const original = dayKey(value);
  const month = Number(original.slice(5, 7));
  const day = Number(original.slice(8, 10));
  const occurrence = (year: number) => {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  let year = Number(today.slice(0, 4));
  if (occurrence(year) < today) year++;
  const date = occurrence(year);
  return { day: date, daysUntil: daysBetween(today, date) };
}

export function pluralDays(count: number): string {
  const abs = Math.abs(count);
  const suffix = abs % 10 === 1 && abs % 100 !== 11 ? "день" :
    abs % 10 >= 2 && abs % 10 <= 4 && (abs % 100 < 12 || abs % 100 > 14) ? "дня" : "дней";
  return `${count} ${suffix}`;
}
