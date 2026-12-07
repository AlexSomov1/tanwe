import {
  init,
  isTMA,
  isMiniAppDark,
  mountMiniAppSync,
  mountViewport,
  mountThemeParamsSync,
  mountSwipeBehavior,
  disableVerticalSwipes,
  expandViewport,
  retrieveRawInitData,
} from "@telegram-apps/sdk";

let initialized = false;

/**
 * Mounts the mini app SDK (viewport, theme sync, etc). Safe to call outside
 * Telegram (e.g. `npm run dev` in a plain browser tab) — every step is
 * guarded and silently no-ops in that case.
 */
export async function initTelegramApp(): Promise<void> {
  if (initialized || !isTMA()) return;
  initialized = true;

  // `isTMA()` can false-positive in a plain browser tab (our index.html
  // loads Telegram's own webview shim script, which stubs out enough of
  // `window.Telegram.WebApp` to trip the detection). Every mount below
  // touches real launch params, so guard each of them individually rather
  // than trusting `isTMA()` alone.
  try {
    init();

    if (mountMiniAppSync.isAvailable()) mountMiniAppSync();
    if (mountThemeParamsSync.isAvailable()) mountThemeParamsSync();

    if (mountViewport.isAvailable()) {
      // Some desktop clients never answer the viewport request. Its result is
      // optional for our layout, so it must not block the app's auth bootstrap.
      void mountViewport({ timeout: 2000 }).catch(() => {});
      if (expandViewport.isAvailable()) expandViewport();
    }

    // Telegram's own swipe-down-to-close/minimize gesture is on by default
    // and competes with any touch-and-hold interaction in the app (e.g. the
    // Tasks screen's long-press) for the same touchstart — the phone can
    // start tracking it as a vertical swipe before our 500ms timer fires,
    // silently eating the gesture. Turning it off is what the Tasks screen
    // needs to work at all on a real device.
    if (mountSwipeBehavior.isAvailable()) {
      mountSwipeBehavior();
      if (disableVerticalSwipes.isAvailable()) disableVerticalSwipes();
    }
  } catch {
    // Not actually running inside Telegram — ignore.
  }
}

/**
 * Returns the raw, unparsed `initData` string to send to the backend as
 * `Authorization: tma <raw>`. Returns null outside Telegram (or if launch
 * params can't be retrieved for any other reason).
 */
export function getInitDataRaw(): string | null {
  try {
    const raw = retrieveRawInitData();
    if (raw) return raw;
  } catch {
    // The SDK may fail to parse launch parameters on some Telegram clients.
  }

  // Telegram's official bridge exposes the same signed payload directly.
  // The backend still validates its signature and age on every request.
  const webApp = (window as Window & {
    Telegram?: { WebApp?: { initData?: string } };
  }).Telegram?.WebApp;
  return webApp?.initData || null;
}

/**
 * Keeps `<html class="dark">` in sync with the app's theme, so the CSS
 * custom properties in src/styles/index.css switch the whole app at once
 * (see tailwind.config.js — every color token resolves through them).
 *
 * Inside Telegram this follows `isMiniAppDark`, a live signal that updates
 * immediately if the user changes their Telegram theme while the app is
 * open — no reload needed. Outside Telegram (dev in a plain browser tab)
 * it falls back to the OS/browser's own light/dark preference.
 *
 * Call once during app bootstrap, after initTelegramApp().
 */
export function applyTelegramColorScheme(): void {
  const setDark = (dark: boolean) => {
    document.documentElement.classList.toggle("dark", dark);
  };

  if (!isTMA()) {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(media.matches);
    media.addEventListener("change", (e) => setDark(e.matches));
    return;
  }

  try {
    setDark(isMiniAppDark());
    isMiniAppDark.sub(() => setDark(isMiniAppDark()));
  } catch {
    // Signal isn't mounted (mini app wasn't mounted successfully) — leave
    // whatever's already on <html> rather than guessing.
  }
}
