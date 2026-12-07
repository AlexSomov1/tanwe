import { getInitDataRaw } from "./telegram";

const API_BASE_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? window.location.origin : "http://localhost:3001");

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string = "UNKNOWN"
  ) {
    super(message);
  }
}

async function apiRequest(path: string, init?: RequestInit): Promise<Response> {
  const initDataRaw = getInitDataRaw();

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(initDataRaw ? { Authorization: `tma ${initDataRaw}` } : {}),
      // Cookie-only requests must carry a header a cross-origin form cannot send.
      "X-Rostok-Request": "1",
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Backend error shape: { error: { code, message } }.
    const message = body?.error?.message ?? `Request failed: ${res.status}`;
    const code = body?.error?.code ?? "UNKNOWN";
    throw new ApiError(message, res.status, code);
  }

  return res;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiRequest(path, init);

  // 204 No Content etc — nothing to parse.
  if (res.status === 204) return undefined as T;

  return res.json() as Promise<T>;
}

export async function apiFetchBlob(path: string): Promise<Blob> {
  return (await apiRequest(path)).blob();
}
