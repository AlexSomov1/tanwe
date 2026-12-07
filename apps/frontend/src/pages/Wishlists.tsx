import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Gift, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BottomSheet } from "@/components/BottomSheet";
import { apiFetch } from "@/lib/api";
import { occasionLabel } from "@/lib/wishlists";
import type { WishlistSummary } from "@/lib/wishlists";

export default function Wishlists() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const query = useQuery({ queryKey: ["wishlists"], queryFn: () => apiFetch<{ wishlists: WishlistSummary[] }>("/api/wishlists"), refetchInterval: 5000 });
  const lists = query.data?.wishlists ?? [];
  return <main className="flex min-h-screen flex-col gap-5 bg-bg px-5 pb-8 pt-6 text-ink">
    <header className="flex items-center gap-3">
      <button onClick={() => navigate("/us")} aria-label="Назад" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"><ChevronLeft size={19} /></button>
      <h1 className="font-display text-xl font-bold">Виш-листы</h1>
    </header>
    <button onClick={() => setCreating(true)} className="flex items-center justify-center gap-2 rounded-[16px] border-[1.5px] border-dashed border-border px-4 py-[15px] text-sm font-semibold text-accent"><Plus size={18} />Новый виш-лист</button>
    {query.isLoading && <p className="py-10 text-center text-sm text-ink-muted">Загружаем виш-листы…</p>}
    {query.isError && <div className="py-10 text-center text-sm"><p className="text-ink-muted">Не удалось загрузить виш-листы</p><button onClick={() => query.refetch()} className="mt-3 text-accent">Повторить</button></div>}
    {!query.isLoading && !query.isError && lists.length === 0 && <p className="py-10 text-center text-sm text-ink-muted">Пока нет виш-листов. Создайте первый для праздника или другого повода.</p>}
    <div className="flex flex-col gap-3">{lists.map((list, index) => <button key={list.id} onClick={() => navigate(`/us/wishlists/${list.id}`)} className="flex items-center gap-3 rounded-[16px] border border-border bg-surface p-3.5 text-left">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] ${index % 2 ? "bg-partner-soft text-partner" : "bg-accent-soft text-accent"}`}><Gift size={20} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{list.title}</span><span className="mt-0.5 block text-xs text-ink-muted">{occasionLabel(list.occasionDate)} · {list.itemCount} подарков{list.visibleReservedCount > 0 ? ` · ${list.visibleReservedCount} забронировано` : ""}</span></span>
      <ChevronRight size={16} className="shrink-0 text-ink-faint" />
    </button>)}</div>
    {lists.length > 0 && <p className="text-center text-xs text-ink-faint">Бронирование подарков для тебя скрыто — сюрприз останется сюрпризом.</p>}
    {creating && <CreateWishlistSheet onClose={() => setCreating(false)} onCreated={id => { setCreating(false); navigate(`/us/wishlists/${id}`); }} />}
  </main>;
}

function CreateWishlistSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const mutation = useMutation({
    mutationFn: () => apiFetch<{ wishlist: { id: string } }>("/api/wishlists", { method: "POST", body: JSON.stringify({ title: title.trim(), occasionDate: date ? new Date(`${date}T12:00:00+03:00`).toISOString() : null }) }),
    onSuccess: async data => { await client.invalidateQueries({ queryKey: ["wishlists"] }); onCreated(data.wishlist.id); },
  });
  return <BottomSheet title="Новый виш-лист" onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); mutation.mutate(); }} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Название<input autoFocus required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, Новый год" className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent" /></label>
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Дата повода (необязательно)<input type="date" value={date} onChange={event => setDate(event.target.value)} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent" /></label>
      {mutation.isError && <p role="alert" className="text-sm text-partner">{mutation.error.message}</p>}
      <button disabled={mutation.isPending || !title.trim()} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">{mutation.isPending ? "Создаём…" : "Создать виш-лист"}</button>
    </form>
  </BottomSheet>;
}
