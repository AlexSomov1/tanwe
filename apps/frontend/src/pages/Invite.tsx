import { useEffect, useRef, useState } from "react";
import { Copy, Check } from "lucide-react";
import { PlantMascot } from "@/components/PlantMascot";
import { useMeWhileWaitingForPartner, useCreatePair, useJoinPair } from "@/hooks/useMe";

/**
 * The first partner to land here has no pair yet — we create one on mount
 * and show its invite link/code. The second partner normally joins by
 * following that link into the bot (its /start <code> handler joins them
 * directly, no app interaction needed) but can also paste the code here if
 * they open the app first.
 */
export default function Invite() {
  const { data } = useMeWhileWaitingForPartner();
  const createPair = useCreatePair();
  const attemptedCreate = useRef(false);

  useEffect(() => {
    if (data && !data.pair && !attemptedCreate.current) {
      attemptedCreate.current = true;
      createPair.mutate();
    }
  }, [data, createPair]);

  const pair = data?.pair;

  return (
    <div className="flex min-h-screen flex-col items-center gap-6 bg-bg px-6 py-8 text-center">
      <span className="font-display text-xl font-bold tracking-wide text-ink">Росток</span>
      <div className="-mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface">
        <div className="h-full w-2/3 rounded-full bg-accent" />
      </div>

      <PlantMascot stage={0} size={200} shadow={false} />

      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-bold leading-tight text-ink">
          Посади росток
          <br />
          вместе
        </h1>
        <p className="max-w-[280px] text-sm leading-relaxed text-ink-muted">
          Пригласи вторую половинку — росток начнёт расти, когда вы вместе планируете дела и события
        </p>
      </div>

      {pair ? (
        <InviteCard inviteCode={pair.inviteCode} inviteLink={pair.inviteLink} />
      ) : (
        <div className="flex w-full flex-col gap-3 rounded-[20px] border border-border bg-surface p-[18px]">
          <p className="text-sm text-ink-muted">
            {createPair.isError ? createPair.error.message : "Создаём приглашение…"}
          </p>
        </div>
      )}

      <JoinByCode />

      <div className="flex items-center gap-2 text-[13px] text-ink-faint">
        <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
        Ждём вторую половинку…
      </div>
    </div>
  );
}

function InviteCard({ inviteCode, inviteLink }: { inviteCode: string; inviteLink: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable (e.g. insecure context) — nothing to fall
      // back to here since the link is already visible to select by hand.
    }
  };

  const handleShare = async () => {
    try {
      const { shareURL } = await import("@telegram-apps/sdk");
      if (shareURL.isAvailable()) {
        shareURL(inviteLink, "Давай посадим росток вместе 🌱");
        return;
      }
    } catch {
      // Not running inside Telegram — fall through to clipboard copy.
    }
    handleCopy();
  };

  return (
    <div className="flex w-full flex-col gap-3 rounded-[20px] border border-border bg-surface p-[18px]">
      <p className="text-left text-xs text-ink-faint">Ссылка-приглашение</p>
      <button
        onClick={handleCopy}
        className="flex items-center gap-2.5 rounded-xl border border-border bg-bg px-3 py-2.5 text-left"
      >
        <span className="flex-1 truncate text-sm text-ink">{inviteLink}</span>
        {copied ? (
          <Check size={18} className="shrink-0 text-accent" />
        ) : (
          <Copy size={18} className="shrink-0 text-ink-faint" />
        )}
      </button>
      <button
        onClick={handleShare}
        className="rounded-xl bg-accent py-3 text-[15px] font-bold text-bg"
      >
        Поделиться в Telegram
      </button>
      <p className="text-xs text-ink-faint">
        Или код: <span className="font-bold text-ink">{inviteCode}</span>
      </p>
    </div>
  );
}

function JoinByCode() {
  const [code, setCode] = useState("");
  const joinPair = useJoinPair();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    joinPair.mutate(trimmed);
  };

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-2 text-[13px] text-ink-faint">
        <span className="h-px flex-1 bg-border" />
        Есть код от партнёра?
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Код приглашения"
          maxLength={16}
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!code.trim() || joinPair.isPending}
          className="shrink-0 rounded-xl bg-surface px-4 py-2.5 text-sm font-bold text-ink border border-border disabled:opacity-50"
        >
          {joinPair.isPending ? "…" : "Войти"}
        </button>
      </div>
      {joinPair.isError && <p className="text-left text-xs text-partner">{joinPair.error.message}</p>}
    </form>
  );
}
