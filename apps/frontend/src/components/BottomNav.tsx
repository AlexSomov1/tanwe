import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";

interface NavItem {
  to: string;
  label: string;
  icon: (color: string) => ReactNode;
}

const ITEMS: NavItem[] = [
  {
    to: "/home",
    label: "Главная",
    icon: (c) => (
      <>
        <path d="M4 11.5L12 4l8 7.5" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path
          d="M6.5 10v8a1 1 0 0 0 1 1H10v-5h4v5h2.5a1 1 0 0 0 1-1v-8"
          stroke={c}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  {
    to: "/calendar",
    label: "Календарь",
    icon: (c) => (
      <>
        <rect x="4" y="5.5" width="16" height="15" rx="2.5" stroke={c} strokeWidth="2" />
        <path d="M4 9.5H20" stroke={c} strokeWidth="2" />
        <path d="M8 3.5V6.5M16 3.5V6.5" stroke={c} strokeWidth="2" strokeLinecap="round" />
        <circle cx="8.5" cy="13.5" r="1.2" fill={c} />
        <circle cx="12" cy="13.5" r="1.2" fill={c} />
      </>
    ),
  },
  {
    to: "/tasks",
    label: "Задачи",
    icon: (c) => (
      <>
        <rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke={c} strokeWidth="2" />
        <path d="M8 12l2.3 2.3L16 9" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  {
    to: "/us",
    label: "Мы",
    icon: (c) => (
      <path
        d="M12 21s-7.5-4.6-10-9.2C.5 8.2 2.7 4.5 6.4 4.5c2 0 3.6 1.1 5.6 3.3 2-2.2 3.6-3.3 5.6-3.3 3.7 0 5.9 3.7 4.4 7.3-2.5 4.6-10 9.2-10 9.2Z"
        stroke={c}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    ),
  },
];

const ON = "rgb(var(--color-accent))";
const OFF = "rgb(var(--color-ink-faint))";

export function BottomNav() {
  return (
    <nav className="z-10 flex shrink-0 items-center justify-around border-t border-border bg-surface px-2 pb-3.5 pt-2.5">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className="flex flex-col items-center gap-1"
        >
          {({ isActive }) => {
            const color = isActive ? ON : OFF;
            return (
              <>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  {item.icon(color)}
                </svg>
                <span
                  className="text-[11px]"
                  style={{ color, fontWeight: isActive ? 600 : 400 }}
                >
                  {item.label}
                </span>
              </>
            );
          }}
        </NavLink>
      ))}
    </nav>
  );
}
