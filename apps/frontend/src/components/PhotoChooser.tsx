import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { PhotoImage } from "./PhotoImage";

export function PhotoChooser({ currentUrl, file, onSelect }: {
  currentUrl: string | null;
  file: File | null;
  onSelect: (file: File) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return <label className="flex cursor-pointer flex-col gap-2 text-xs text-ink-faint">
    Фото
    <span className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-bg text-ink-muted">
      {preview ? <img src={preview} alt="Выбранное фото" className="h-full w-full object-cover" /> : currentUrl ? <PhotoImage url={currentUrl} alt="Текущее фото" className="h-full w-full object-cover" /> : <span className="flex items-center gap-2"><Camera size={20} />Фото пока не выбрано</span>}
    </span>
    <span className="self-start rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink">Выбрать из фото или файлов</span>
    <input type="file" accept="image/*,.heic,.heif" onChange={event => { const selected = event.target.files?.[0]; if (selected) onSelect(selected); event.target.value = ""; }} className="sr-only" />
  </label>;
}
