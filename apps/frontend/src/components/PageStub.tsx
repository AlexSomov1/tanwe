/** Placeholder body for a page not built out yet — keeps navigation between
 * tabs honest (a real screen with a real heading, not a blank div) while the
 * actual content lands in its own phase. */
export function PageStub({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-col gap-6 px-5 pb-4 pt-6">
      <h1 className="font-display text-[22px] font-bold text-ink">{title}</h1>
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-6 text-center">
        <p className="max-w-xs text-sm text-ink-muted">{note}</p>
      </div>
    </div>
  );
}
