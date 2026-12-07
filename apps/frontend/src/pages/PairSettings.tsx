import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Avatar } from "@/components/Avatar";
import { BottomSheet } from "@/components/BottomSheet";
import { PhotoChooser } from "@/components/PhotoChooser";
import { PhotoImage } from "@/components/PhotoImage";
import { useMe, useUpdatePair, useUpdatePersonalEventPrivacy } from "@/hooks/useMe";
import type { Pair } from "@/hooks/useMe";
import { apiFetch } from "@/lib/api";
import { dateLabel, dayKey } from "@/lib/dates";
import { uploadPhoto } from "@/lib/photos";
import { Bell, CalendarDays, Camera, ChevronLeft, ChevronRight, EyeOff, Sprout, UsersRound } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

type Setting = "photo" | "date" | "name" | "roles";

export default function PairSettings() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const privacy = useUpdatePersonalEventPrivacy();
  const [editing, setEditing] = useState<Setting | null>(null);
  const pair = me?.pair;
  const girl = pair?.users.find(user => user.id === pair.femaleUserId);

  return <main className="flex min-h-screen flex-col gap-6 bg-bg px-5 pb-8 pt-6 text-ink">
    <header className="flex items-center gap-3">
      <button type="button" onClick={() => navigate("/us")} aria-label="Назад" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"><ChevronLeft size={19} /></button>
      <h1 className="font-display text-xl font-bold">Настройки</h1>
    </header>

    <section aria-labelledby="pair-settings-title" className="flex flex-col gap-3">
      <h2 id="pair-settings-title" className="font-display text-sm font-semibold text-ink-muted">Ваша пара</h2>
      <div className="overflow-hidden rounded-[18px] border border-border bg-surface">
        <SettingRow icon={<Camera size={18} />} title="Фото пары" detail={pair?.photoUrl ? "Изменить или удалить фото" : "Добавить фото"} onClick={() => setEditing("photo")}>
          {pair?.photoUrl && <PhotoImage url={pair.photoUrl} alt="Фото пары" className="h-10 w-10 rounded-lg object-cover" />}
        </SettingRow>
        <SettingRow icon={<CalendarDays size={18} />} title="Дата знакомства" detail={pair?.anniversaryDate ? dateLabel(dayKey(pair.anniversaryDate)) : "Не указана"} onClick={() => setEditing("date")} />
        <SettingRow icon={<Sprout size={18} />} title="Имя ростка" detail={pair?.plantName ?? "Росток"} onClick={() => setEditing("name")} />
        <SettingRow icon={<UsersRound size={18} />} title="Цвета участников" detail={girl ? `${girl.displayName ?? girl.firstName} · красный, партнёр · зелёный` : "Выбрать девушку и парня"} onClick={() => setEditing("roles")} />
      </div>
    </section>

    <section aria-labelledby="app-settings-title" className="flex flex-col gap-3">
      <h2 id="app-settings-title" className="font-display text-sm font-semibold text-ink-muted">Приложение</h2>
      <button type="button" role="switch" aria-checked={me?.user.hidePersonalEvents ?? false} aria-label="Скрывать мои личные события от партнёра" disabled={!me || privacy.isPending} onClick={() => privacy.mutate(!me!.user.hidePersonalEvents)} className="flex min-h-[76px] w-full items-center gap-3 rounded-[18px] border border-border bg-surface px-4 py-3 text-left disabled:opacity-60">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent"><EyeOff size={18} /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Скрывать мои личные события</span><span className="mt-0.5 block text-xs text-ink-muted">От партнёра в календаре и на главной</span></span>
        <span aria-hidden="true" className={"relative h-6 w-11 shrink-0 rounded-full " + (me?.user.hidePersonalEvents ? "bg-accent" : "bg-ink-muted/40")}><span className={"absolute top-1 h-4 w-4 rounded-full bg-surface transition-[left] " + (me?.user.hidePersonalEvents ? "left-6" : "left-1")} /></span>
      </button>
      {privacy.isError && <p role="alert" className="text-sm text-partner">{privacy.error.message}</p>}
      <p className="-mt-1 text-xs text-ink-muted">Ваши личные события всегда видны вам. Общие события видны обоим.</p>
      <Link to="/us/notifications" className="flex min-h-[72px] items-center gap-3 rounded-[18px] border border-border bg-surface px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent"><Bell size={18} /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Уведомления</span><span className="mt-0.5 block text-xs text-ink-muted">Напоминания и сообщения от бота</span></span>
        <ChevronRight size={16} className="shrink-0 text-ink-faint" />
      </Link>
    </section>

    {editing === "roles" && pair && <PairRolesSheet pair={pair} onClose={() => setEditing(null)} />}
    {editing === "photo" && pair && <PairPhotoSheet pair={pair} onClose={() => setEditing(null)} />}
    {editing && editing !== "roles" && editing !== "photo" && pair && <PairSettingSheet key={editing} setting={editing} pair={pair} onClose={() => setEditing(null)} />}
  </main>;
}

function SettingRow({ icon, title, detail, onClick, children }: { icon: React.ReactNode; title: string; detail: string; onClick: () => void; children?: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="flex min-h-[76px] w-full items-center gap-3 border-b border-border px-4 py-3 text-left last:border-b-0">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block text-xs text-ink-muted">{detail}</span></span>
    {children}
    <ChevronRight size={16} className="shrink-0 text-ink-faint" />
  </button>;
}

function PairSettingSheet({ setting, pair, onClose }: { setting: Exclude<Setting, "roles" | "photo">; pair: Pair; onClose: () => void }) {
  const [value, setValue] = useState(setting === "name" ? pair.plantName : pair.anniversaryDate ? dayKey(pair.anniversaryDate) : "");
  const update = useUpdatePair();
  const titles = { name: "Имя ростка", date: "Дата знакомства" };
  const save = () => {
    const settings = setting === "name" ? { plantName: value.trim() } : { anniversaryDate: value || null };
    update.mutate(settings, { onSuccess: onClose });
  };
  return <BottomSheet title={titles[setting]} onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); save(); }} className="flex flex-col gap-4">
      {setting === "date" && <p className="text-sm text-ink-muted">Эта дата появится в вашей истории и в отсчёте до годовщины.</p>}
      <input autoFocus type={setting === "date" ? "date" : "text"} value={value} onChange={event => setValue(event.target.value)} max={setting === "date" ? dayKey(new Date()) : undefined} maxLength={setting === "name" ? 32 : undefined} placeholder={setting === "name" ? "Как зовут ваш росток?" : undefined} required={setting === "name"} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent" />
      {update.isError && <p role="alert" className="text-sm text-partner">{update.error.message}</p>}
      <button disabled={update.isPending || (setting === "name" && !value.trim())} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">{update.isPending ? "Сохраняем…" : "Сохранить"}</button>
    </form>
  </BottomSheet>;
}

function PairPhotoSheet({ pair, onClose }: { pair: Pair; onClose: () => void }) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const done = async () => { await client.invalidateQueries({ queryKey: ["me"] }); onClose(); };
  const save = useMutation({ mutationFn: () => uploadPhoto("/api/pair/photo", file!), onSuccess: done });
  const remove = useMutation({ mutationFn: () => apiFetch("/api/pair/photo", { method: "DELETE" }), onSuccess: done });
  return <BottomSheet title="Фото пары" onClose={onClose}>
    <div className="flex flex-col gap-4">
      <PhotoChooser currentUrl={pair.photoUrl} file={file} onSelect={setFile} />
      <p className="text-xs text-ink-muted">Загруженное фото доступно только вашей паре и сохранится после перезапуска приложения.</p>
      {(save.isError || remove.isError) && <p role="alert" className="text-sm text-partner">{save.error?.message ?? remove.error?.message}</p>}
      <button type="button" disabled={!file || save.isPending || remove.isPending} onClick={() => save.mutate()} className="rounded-xl bg-accent p-3.5 font-bold text-bg disabled:opacity-50">{save.isPending ? "Загружаем…" : "Сохранить фото"}</button>
      {pair.photoUrl && !file && <button type="button" disabled={save.isPending || remove.isPending} onClick={() => remove.mutate()} className="text-sm text-partner">Удалить текущее фото</button>}
    </div>
  </BottomSheet>;
}

function PairRolesSheet({ pair, onClose }: { pair: Pair; onClose: () => void }) {
  const [femaleUserId, setFemaleUserId] = useState(pair.femaleUserId ?? "");
  const update = useUpdatePair();
  return <BottomSheet title="Цвета участников" onClose={onClose}>
    <div className="flex flex-col gap-4 text-sm text-ink">
      <p className="text-ink-muted">Выберите девушку. Её значок будет красным у обоих, значок парня — зелёным.</p>
      {pair.users.map(user => <button key={user.id} type="button" aria-pressed={femaleUserId === user.id} onClick={() => setFemaleUserId(user.id)} className={"flex items-center gap-3 rounded-xl border p-3 text-left " + (femaleUserId === user.id ? "border-girl bg-girl-soft" : "border-border bg-surface")}>
        <Avatar label={(user.displayName ?? user.firstName).trim().charAt(0).toUpperCase()} variant={femaleUserId === user.id ? "girl" : femaleUserId ? "boy" : "unknown"} size={32} />
        <span className="flex-1 font-semibold">{user.displayName ?? user.firstName}</span>
        <span className="text-xs text-ink-muted">{femaleUserId === user.id ? "Девушка" : femaleUserId ? "Парень" : "Выбрать"}</span>
      </button>)}
      {update.isError && <p role="alert" className="text-partner">{update.error.message}</p>}
      <button type="button" disabled={!femaleUserId || update.isPending} onClick={() => update.mutate({ femaleUserId }, { onSuccess: onClose })} className="rounded-xl bg-accent p-3.5 font-bold text-bg disabled:opacity-50">{update.isPending ? "Сохраняем…" : "Сохранить"}</button>
    </div>
  </BottomSheet>;
}
