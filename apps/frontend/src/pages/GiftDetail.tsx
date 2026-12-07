import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronLeft, ExternalLink, Pencil } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { GiftSheet } from "@/components/GiftSheet";
import { PhotoImage } from "@/components/PhotoImage";
import { useMe } from "@/hooks/useMe";
import { apiFetch } from "@/lib/api";
import { priceLabel } from "@/lib/wishlists";
import type { GiftItem, Wishlist } from "@/lib/wishlists";

export default function GiftDetail() {
  const { wishlistId = "", itemId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { data: me } = useMe();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const query = useQuery({ queryKey: ["wishlists", wishlistId, "items", itemId], queryFn: () => apiFetch<{ item: GiftItem }>(`/api/wishlists/${wishlistId}/items/${itemId}`), enabled: !!wishlistId && !!itemId, refetchInterval: 5000 });
  const listQuery = useQuery({ queryKey: ["wishlists", wishlistId, "meta"], queryFn: () => apiFetch<{ wishlist: Wishlist }>(`/api/wishlists/${wishlistId}`), enabled: !!wishlistId });
  const item = query.data?.item;
  const owner = me?.pair?.users.find(user => user.id === item?.ownerId);
  const isRecipient = item?.ownerId === me?.user.id;
  const reservation = useMutation({
    mutationFn: (reserve: boolean) => apiFetch(`/api/wishlists/${wishlistId}/items/${itemId}/reservation`, { method: reserve ? "POST" : "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["wishlists"] }),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch(`/api/wishlists/${wishlistId}/items/${itemId}`, { method: "DELETE" }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["wishlists"] }); navigate(`/us/wishlists/${wishlistId}`); },
  });
  return <main className="flex min-h-screen flex-col gap-5 bg-bg px-5 pb-5 pt-6 text-ink">
    <header className="flex items-center gap-3">
      <button onClick={() => navigate(`/us/wishlists/${wishlistId}`)} aria-label="Назад" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"><ChevronLeft size={19} /></button>
      <span className="min-w-0 flex-1 truncate text-xs text-ink-muted">{listQuery.data?.wishlist.title ?? "Виш-лист"}</span>
      {item && <button onClick={() => setEditing(true)} aria-label="Изменить подарок" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"><Pencil size={16} /></button>}
    </header>
    {query.isLoading && <p className="py-10 text-center text-sm text-ink-muted">Загружаем подарок…</p>}
    {query.isError && <div className="py-10 text-center text-sm"><p className="text-ink-muted">Не удалось открыть подарок</p><button onClick={() => query.refetch()} className="mt-3 text-accent">Повторить</button></div>}
    {item && <>
      <div className="flex h-[200px] w-full items-center justify-center overflow-hidden rounded-[20px] border border-border bg-surface text-ink-faint">{item.photoUrl ? <PhotoImage url={item.photoUrl} alt={item.title} className="h-full w-full object-cover" /> : <Camera size={54} strokeWidth={1.4} />}</div>
      <div><h1 className="break-words font-display text-xl font-bold leading-tight">{item.title}</h1><p className="mt-1 text-base font-semibold text-accent">{priceLabel(item.priceRub)}</p><p className="mt-1 text-xs text-ink-muted">Для {owner?.displayName ?? owner?.firstName ?? "партнёра"}</p></div>
      {item.note && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-body">{item.note}</p>}
      {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[14px] border border-border bg-surface p-4 text-sm"><ExternalLink size={18} className="text-accent" /><span className="flex-1">Открыть ссылку на подарок</span></a>}
      <div className="flex-1" />
      {isRecipient ? <p className="text-center text-xs text-ink-faint">Если кто-то забронирует этот подарок, ты об этом не узнаешь.</p> : <>
        <button disabled={reservation.isPending || (item.reservation?.reserved && !item.reservation.byMe)} onClick={() => reservation.mutate(!item.reservation?.reserved)} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">{reservation.isPending ? "Сохраняем…" : item.reservation?.byMe ? "Отменить бронь" : item.reservation?.reserved ? "Уже забронировано" : "Забронировать подарок"}</button>
        <p className="-mt-3 text-center text-[11px] text-ink-faint">Получатель не увидит, что ты забронировал(а) подарок.</p>
      </>}
      {reservation.isError && <p role="alert" className="text-center text-sm text-partner">{reservation.error.message}</p>}
      {confirmDelete ? <div className="text-center text-sm"><p>Удалить подарок?</p><button onClick={() => remove.mutate()} disabled={remove.isPending} className="mt-2 p-2 text-partner">Да, удалить</button><button onClick={() => setConfirmDelete(false)} className="ml-3 p-2 text-ink-muted">Отмена</button></div> : <button onClick={() => setConfirmDelete(true)} className="p-2 text-sm text-partner">Удалить подарок</button>}
      {remove.isError && <p role="alert" className="text-center text-sm text-partner">{remove.error.message}</p>}
    </>}
    {editing && item && me && <GiftSheet wishlistId={wishlistId} members={me.pair?.users ?? []} selfId={me.user.id} item={item} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
  </main>;
}
