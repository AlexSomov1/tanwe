import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "@/lib/api";

type Settings = {
  eventReminders: boolean;
  newTask: boolean;
  taskCompleted: boolean;
  newWishlistItem: boolean;
  growthStageChanged: boolean;
};
type SettingKey = keyof Settings;
const options: { key: SettingKey; title: string; description: string }[] = [
  { key: "eventReminders", title: "Напоминания о событиях", description: "В выбранное время перед событием" },
  { key: "newTask", title: "Новые задачи", description: "Когда партнёр добавляет задачу для тебя или для вас обоих" },
  { key: "taskCompleted", title: "Выполненные задачи", description: "Когда партнёр завершает задачу" },
  { key: "newWishlistItem", title: "Новые желания", description: "Когда партнёр добавляет подарок в виш-лист" },
  { key: "growthStageChanged", title: "Рост растения", description: "Когда ваш росток достигает новой стадии" },
];

export default function NotificationSettings() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["notification-settings"],
    queryFn: () => apiFetch<{ settings: Settings }>("/api/notification-settings"),
  });
  const mutation = useMutation({
    mutationFn: ({ key, value }: { key: SettingKey; value: boolean }) =>
      apiFetch<{ settings: Settings }>("/api/notification-settings", {
        method: "PATCH", body: JSON.stringify({ [key]: value }),
      }),
    onSuccess: data => client.setQueryData(["notification-settings"], data),
  });

  return <main className="flex min-h-screen flex-col gap-5 bg-bg px-5 pb-8 pt-6 text-ink">
    <header className="flex items-center gap-3">
      <button onClick={() => navigate("/us/settings")} aria-label="Назад" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"><ChevronLeft size={19} /></button>
      <h1 className="font-display text-xl font-bold">Уведомления</h1>
    </header>

    <div className="flex items-start gap-3 rounded-[16px] border border-accent-soft-border bg-accent-soft p-4 text-sm text-ink-body">
      <Bell size={19} className="mt-0.5 shrink-0 text-accent" />
      <p>Сообщения приходят в чат с ботом. <a href="https://t.me/paircalendbot" className="font-semibold text-accent underline">Открой бота</a> и отправь /start, чтобы получать их.</p>
    </div>

    {query.isLoading && <p role="status" className="py-8 text-center text-sm text-ink-muted">Загружаем настройки…</p>}
    {query.isError && <div role="alert" className="py-8 text-center text-sm text-ink-muted">Не удалось загрузить настройки. <button onClick={() => query.refetch()} className="text-accent">Повторить</button></div>}
    {query.data && <section aria-label="Типы уведомлений" className="overflow-hidden rounded-[18px] border border-border bg-surface">
      {options.map((option, index) => <div key={option.key} className={"flex min-h-[76px] items-center gap-4 px-4 py-3 " + (index ? "border-t border-border" : "")}>
        <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">{option.title}</h2><p className="mt-1 text-xs leading-snug text-ink-muted">{option.description}</p></div>
        <button type="button" role="switch" aria-label={option.title} aria-checked={query.data.settings[option.key]}
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ key: option.key, value: !query.data!.settings[option.key] })}
          className={"relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-50 " + (query.data.settings[option.key] ? "bg-accent" : "bg-border")}>
          <span className={"absolute left-0 top-1 h-6 w-6 rounded-full bg-surface shadow-sm transition-transform " + (query.data.settings[option.key] ? "translate-x-5" : "translate-x-1")} />
        </button>
      </div>)}
    </section>}
    {mutation.isError && <p role="alert" className="text-sm text-partner">Не удалось сохранить настройку: {mutation.error.message}</p>}
  </main>;
}
