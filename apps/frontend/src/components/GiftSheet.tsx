import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BottomSheet } from "@/components/BottomSheet";
import { PhotoChooser } from "@/components/PhotoChooser";
import { apiFetch } from "@/lib/api";
import { uploadPhoto } from "@/lib/photos";
import type { PairUser } from "@/hooks/useMe";
import type { GiftItem } from "@/lib/wishlists";

const fieldClass = "w-full rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none focus:border-accent";
function name(user: PairUser) { return user.displayName ?? user.firstName; }

export function GiftSheet({ wishlistId, members, selfId, item, onClose, onSaved }: {
  wishlistId: string;
  members: PairUser[];
  selfId: string;
  item?: GiftItem;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const client = useQueryClient();
  const createdItemId = useRef<string | null>(null);
  const [ownerId, setOwnerId] = useState(item?.ownerId ?? selfId);
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(item?.priceRub?.toString() ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [note, setNote] = useState(item?.note ?? "");
  const mutation = useMutation({
    mutationFn: async () => {
      const existingId = item?.id ?? createdItemId.current;
      const saved = await apiFetch<{ item: GiftItem }>(existingId ? `/api/wishlists/${wishlistId}/items/${existingId}` : `/api/wishlists/${wishlistId}/items`, {
        method: existingId ? "PATCH" : "POST",
        body: JSON.stringify({ ...(!existingId ? { ownerId } : {}), title: title.trim(), priceRub: price ? Number(price) : null, url: url.trim() || null, note: note.trim() || null }),
      });
      const id = saved.item.id;
      if (!item) createdItemId.current = id;
      const photoPath = `/api/wishlists/${wishlistId}/items/${id}/photo`;
      if (photoFile) await uploadPhoto(photoPath, photoFile);
      else if (removePhoto && item?.photoUrl) await apiFetch(photoPath, { method: "DELETE" });
      return id;
    },
    onSuccess: async id => { await client.invalidateQueries({ queryKey: ["wishlists"] }); onSaved(id); },
  });
  return <BottomSheet title={item ? "Изменить подарок" : "Новый подарок"} onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); mutation.mutate(); }} className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto">
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Для кого<select value={ownerId} required disabled={!!item} onChange={event => setOwnerId(event.target.value)} className={fieldClass + " disabled:opacity-60"}>{members.map(member => <option key={member.id} value={member.id}>{name(member)}{member.id === selfId ? " (для меня)" : ""}</option>)}</select></label>
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Название<input autoFocus required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder="Что хочется получить?" className={fieldClass} /></label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex min-w-0 flex-col gap-1.5 text-xs text-ink-faint">Цена, ₽<input type="number" min="0" max="100000000" step="1" value={price} onChange={event => setPrice(event.target.value)} placeholder="Необязательно" className={fieldClass} /></label>
        <label className="flex min-w-0 flex-col gap-1.5 text-xs text-ink-faint">Ссылка<input type="url" value={url} maxLength={2000} onChange={event => setUrl(event.target.value)} placeholder="https://…" className={fieldClass} /></label>
      </div>
      <PhotoChooser currentUrl={removePhoto ? null : item?.photoUrl ?? null} file={photoFile} onSelect={selected => { setPhotoFile(selected); setRemovePhoto(false); }} />
      {(photoFile || (item?.photoUrl && !removePhoto)) && <button type="button" onClick={() => { setPhotoFile(null); setRemovePhoto(true); }} className="self-start text-xs text-partner">Убрать фото</button>}
      <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Заметка (необязательно)<textarea rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} placeholder="Например, желаемый цвет или размер" className={fieldClass + " resize-none"} /></label>
      {mutation.isError && <p role="alert" className="text-sm text-partner">{createdItemId.current && !item ? "Подарок сохранён, но фото не загрузилось. Повтори сохранение. " : ""}{mutation.error.message}</p>}
      <button disabled={mutation.isPending || !title.trim() || !ownerId} className="rounded-[14px] bg-accent p-[15px] text-[15px] font-bold text-bg disabled:opacity-50">{mutation.isPending ? "Сохраняем…" : item ? "Сохранить" : "Добавить в лист"}</button>
    </form>
  </BottomSheet>;
}
