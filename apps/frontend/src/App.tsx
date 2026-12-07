import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { Loader2, TriangleAlert } from "lucide-react";
import { initTelegramApp, applyTelegramColorScheme, getInitDataRaw } from "@/lib/telegram";
import { useMe } from "@/hooks/useMe";
import { BottomNav } from "@/components/BottomNav";

import NameStep from "@/pages/NameStep";
import Invite from "@/pages/Invite";
import Home from "@/pages/Home";
import CalendarPage from "@/pages/Calendar";
import Tasks from "@/pages/Tasks";
import Us from "@/pages/Us";
import PairSettings from "@/pages/PairSettings";
import Wishlists from "@/pages/Wishlists";
import WishlistDetail from "@/pages/WishlistDetail";
import GiftDetail from "@/pages/GiftDetail";
import NotificationSettings from "@/pages/NotificationSettings";

export default function App() {
  const [sdkReady, setSdkReady] = useState(false);

  useEffect(() => {
    initTelegramApp().finally(() => {
      applyTelegramColorScheme();
      setSdkReady(true);
    });
  }, []);

  if (!sdkReady) {
    return <CenteredState icon={<Loader2 className="animate-spin" />} label="Запуск…" />;
  }

  return (
    <BrowserRouter>
      <AuthedRoutes />
    </BrowserRouter>
  );
}

/**
 * Auth + onboarding gate. Nothing below here renders until GET /api/me has
 * answered, and every route redirects to /name or /invite first if the
 * user hasn't finished onboarding — even on a direct link or a stale
 * bookmark, not just on the very first launch.
 */
function AuthedRoutes() {
  const { data, isLoading, isError, error } = useMe();
  const location = useLocation();

  if (!getInitDataRaw() && import.meta.env.PROD) {
    return (
      <CenteredState
        icon={<TriangleAlert className="text-accent" />}
        label="Открой это приложение через Telegram"
      />
    );
  }

  if (isLoading) {
    return <CenteredState icon={<Loader2 className="animate-spin" />} label="Проверяем тебя…" />;
  }

  if (isError) {
    return (
      <CenteredState
        icon={<TriangleAlert className="text-accent" />}
        label={error instanceof Error ? error.message : "Не удалось авторизоваться"}
      />
    );
  }

  const { needsName, needsPair } = data!;

  if (needsName && location.pathname !== "/name") {
    return <Navigate to="/name" replace />;
  }
  if (!needsName && needsPair && location.pathname !== "/invite") {
    return <Navigate to="/invite" replace />;
  }
  if (!needsName && !needsPair && (location.pathname === "/name" || location.pathname === "/invite" || location.pathname === "/")) {
    return <Navigate to="/home" replace />;
  }

  return (
    <Routes>
      <Route path="/name" element={<NameStep />} />
      <Route path="/invite" element={<Invite />} />

      <Route element={<TabLayout />}>
        <Route path="/home" element={<Home />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/us" element={<Us />} />
      </Route>

      <Route path="/us/wishlists" element={<Wishlists />} />
      <Route path="/us/settings" element={<PairSettings />} />
      <Route path="/us/notifications" element={<NotificationSettings />} />
      <Route path="/us/wishlists/:wishlistId" element={<WishlistDetail />} />
      <Route path="/us/wishlists/:wishlistId/items/:itemId" element={<GiftDetail />} />

      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}

/** Shell for the four bottom-nav tabs — everything else (name/invite/pushed
 * wishlist screens) renders full-bleed with no nav bar. */
function TabLayout() {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-bg">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Outlet />
      </div>
      <BottomNav />
    </div>
  );
}

function CenteredState({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg px-6 text-center">
      <div className="text-2xl text-ink-muted">{icon}</div>
      <p className="text-sm text-ink-muted">{label}</p>
    </div>
  );
}
