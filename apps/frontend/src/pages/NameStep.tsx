import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMe, useSetDisplayName } from "@/hooks/useMe";

export default function NameStep() {
  const { data } = useMe();
  const setDisplayName = useSetDisplayName();
  const navigate = useNavigate();
  const [name, setName] = useState(data?.user.displayName ?? data?.user.firstName ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setDisplayName.mutate(trimmed, {
      onSuccess: () => navigate("/invite", { replace: true }),
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg px-6 py-8">
      <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-7">
        <div className="flex justify-center pt-2">
          <span className="font-display text-xl font-bold tracking-wide text-ink">Росток</span>
        </div>

        <div className="-mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface">
          <div className="h-full w-1/3 rounded-full bg-accent" />
        </div>

        <div className="flex flex-col gap-2 text-center">
          <h1 className="font-display text-2xl font-bold leading-tight text-ink">Как тебя называть?</h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            Партнёр увидит это имя в приложении — можно оставить своё из Telegram или придумать другое
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="displayName" className="text-xs text-ink-faint">
            Имя
          </label>
          <input
            id="displayName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            autoFocus
            className="rounded-2xl border-[1.5px] border-accent bg-surface px-4 py-3.5 text-base text-ink outline-none"
          />
        </div>

        {setDisplayName.isError && (
          <p className="text-sm text-partner">{setDisplayName.error.message}</p>
        )}

        <div className="flex-1" />

        <button
          type="submit"
          disabled={!name.trim() || setDisplayName.isPending}
          className="rounded-2xl bg-accent py-3.5 text-[15px] font-bold text-bg disabled:opacity-50"
        >
          {setDisplayName.isPending ? "Сохраняем…" : "Продолжить"}
        </button>
        <p className="-mt-3.5 text-center text-[11px] text-ink-faint">
          Можно изменить позже в разделе «Мы»
        </p>
      </form>
    </div>
  );
}
