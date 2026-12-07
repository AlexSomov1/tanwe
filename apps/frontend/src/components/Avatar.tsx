/** One-letter avatar with a role color shared by both members' screens. */
export function Avatar({
  label,
  variant,
  size = 26,
}: {
  label: string;
  variant: "girl" | "boy" | "unknown";
  size?: number;
}) {
  return (
    <div
      className={
        "flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold " +
        (variant === "girl" ? "bg-girl text-bg" : variant === "boy" ? "bg-accent-hover text-bg" : "bg-surface-hover text-ink-muted")
      }
      style={{ width: size, height: size }}
    >
      {label}
    </div>
  );
}
