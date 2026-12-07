export type EventColor = "GREEN" | "FOREST" | "BLUE" | "VIOLET" | "AMBER" | "ROSE";

export const EVENT_COLORS: { value: EventColor; label: string }[] = [
  { value: "GREEN", label: "Зелёный" },
  { value: "FOREST", label: "Тёмно-зелёный" },
  { value: "BLUE", label: "Синий" },
  { value: "VIOLET", label: "Лиловый" },
  { value: "AMBER", label: "Жёлтый" },
  { value: "ROSE", label: "Розовый" },
];

export function eventColor(color: EventColor | null, ownerId: string | null): EventColor {
  return color ?? (ownerId ? "FOREST" : "GREEN");
}

export function eventColorLabel(color: EventColor | null, ownerId: string | null): string {
  if (color === null) return ownerId ? "Темно-зеленый(авто)" : "Зеленый(авто)";
  return EVENT_COLORS.find(choice => choice.value === color)?.label ?? "Зелёный";
}
