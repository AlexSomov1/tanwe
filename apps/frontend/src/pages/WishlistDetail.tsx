import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Gift, Pencil, Plus } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { BottomSheet } from "@/components/BottomSheet";
import { GiftSheet } from "@/components/GiftSheet";
import { PhotoImage } from "@/components/PhotoImage";
import { useMe } from "@/hooks/useMe";
import { apiFetch } from "@/lib/api";
import { occasionInputValue, occasionLabel, priceLabel } from "@/lib/wishlists";
import type { WishlistDetailResponse, Wishlist } from "@/lib/wishlists";

export default function WishlistDetail() {
  const { wishlistId = "" } = useParams();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [settings, setSettings] = useState(false);
  const { data: me } = useMe();
  const query = useQuery({ queryKey: ["wishlists", wishlistId], queryFn: () => apiFetch<WishlistDetailResponse>(`/api/wishlists/${wishlistId}`), enabled: !!wishlistId, refetchInterval: 5000 });
  const data = query.data;
  return <main className="relative flex min-h-screen flex-col gap-[18px] bg-bg px-5 pb-28 pt-6 text-ink">
    <header className="flex items-center gap-3">
      <button onClick={() => navigate("/us/wishlists")} aria-label="Назад" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface"><ChevronLeft size={19} /></button>
      <div className="min-w-0 flex-1"><h1 className="truncate font-display text-xl font-bold">{data?.wishlist.title ?? "Виш-лист"}</h1>{data && <p className="text-xs text-ink-muted">{occasionLabel(data.wishlist.occasionDate)} · общий лист</p>}</div>
      {data && <button onClick={() => setSettings(true)} aria-label="Настройки виш-листа" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface"><Pencil size={16} /></button>}
    </header>
    {query.isLoading && <p className="py-10 text-center text-sm text-ink-muted">Загружаем подарки…</p>}
    {query.isError && <div className="py-10 text-center text-sm"><p className="text-ink-muted">Не удалось открыть виш-лист</p><button onClick={() => query.refetch()} className="mt-3 text-accent">Повторить</button></div>}
    {data && <>
      {data.visibleReservableCount > 0 && <div className="flex items-center gap-2.5"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(data.visibleReservedCount / data.visibleReservableCount * 100)}%` }} /></div><span className="whitespace-nowrap text-xs text-ink-muted">{data.visibleReservedCount} из {data.visibleReservableCount} забронировано</span></div>}
      {data.items.length === 0 && <p className="py-10 text-center text-sm text-ink-muted">В этом листе пока нет подарков. Добавьте первый.</p>}
      <div className="flex flex-col gap-3">{data.items.map(item => <button key={item.id} onClick={() => navigate(`/us/wishlists/${wishlistId}/items/${item.id}`)} className={"flex items-center gap-3 rounded-[16px] border p-3 text-left " + (item.reservation?.reserved ? "border-accent-soft-border bg-accent-soft" : "border-border bg-surface")}>
        <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-hover text-ink-faint">{item.photoUrl ? <PhotoImage url={item.photoUrl} alt="" className="h-full w-full object-cover" /> : <Gift size={24} />}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.title}</span><span className={"mt-0.5 block text-xs " + (item.reservation?.reserved ? "text-accent" : "text-ink-muted")}>{item.reservation?.reserved ? "Забронировано" : priceLabel(item.priceRub)} · для {me?.pair?.users.find(user => user.id === item.ownerId)?.displayName ?? me?.pair?.users.find(user => user.id === item.ownerId)?.firstName ?? "партнёра"}</span></span>
        <ChevronRight size={16} className="shrink-0 text-ink-faint" />
      </button>)}</div>
    </>}
    {data && <button onClick={() => setCreating(true)} aria-label="Добавить подарок" className="fixed bottom-6 right-5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent text-bg shadow-[0_8px_20px_rgb(var(--color-accent)/0.35)]"><Plus size={22} /></button>}
    {creating && me && <GiftSheet wishlistId={wishlistId} members={me.pair?.users ?? []} selfId={me.user.id} onClose={() => setCreating(false)} onSaved={id => { setCreating(false); navigate(`/us/wishlists/${wishlistId}/items/${id}`); }} />}
    {settings && data && <ListSettingsSheet wishlist={data.wishlist} onClose={() => setSettings(false)} onDeleted={() => navigate("/us/wishlists")} />}
  </main>;
}

function ListSettingsSheet({ wishlist, onClose, onDeleted }: { wishlist: Wishlist; onClose: () => void; onDeleted: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(wishlist.title);
  const [date, setDate] = useState(occasionInputValue(wishlist.occasionDate));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useMutation({
    mutationFn: () => apiFetch(`/api/wishlists/${wishlist.id}`, { method: "PATCH", body: JSON.stringify({ title: title.trim(), occasionDate: date ? new Date(`${date}T12:00:00+03:00`).toISOString() : null }) }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["wishlists"] }); onClose(); },
  });
  const remove = useMutation({
    mutationFn: () => apiFetch(`/api/wishlists/${wishlist.id}`, { method: "DELETE" }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["wishlists"] }); onDeleted(); },
  });
  return <BottomSheet title="Настройки виш-листа" onClose={onClose}><form onSubmit={event => { event.preventDefault(); save.mutate(); }} className="flex flex-col gap-4">
    <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Название<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={120} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent" /></label>
    <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Дата повода<input type="date" value={date} onChange={event => setDate(event.target.value)} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent" /></label>
    {save.isError && <p role="alert" className="text-sm text-partner">{save.error.message}</p>}
    <button disabled={save.isPending || !title.trim()} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">Сохранить</button>
    {confirmDelete ? <div className="text-center text-sm"><p>Удалить виш-лист вместе со всеми подарками?</p><button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className="mt-2 p-2 text-partner">Да, удалить</button><button type="button" onClick={() => setConfirmDelete(false)} className="ml-3 p-2 text-ink-muted">Отмена</button></div> : <button type="button" onClick={() => setConfirmDelete(true)} className="p-2 text-sm text-partner">Удалить виш-лист</button>}
    {remove.isError && <p role="alert" className="text-sm text-partner">{remove.error.message}</p>}
  </form></BottomSheet>;
}
