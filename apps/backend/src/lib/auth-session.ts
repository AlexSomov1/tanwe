import crypto from "node:crypto";
import { env } from "./env.js";

const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_COOKIE_NAME = "rostok_session";

const sessionKey = crypto
  .createHmac("sha256", env.TELEGRAM_BOT_TOKEN)
  .update("rostok-session-v1")
  .digest();

function signature(payload: string): Buffer {
  return crypto.createHmac("sha256", sessionKey).update(payload).digest();
}

export function createSession(telegramId: bigint, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload = Buffer.from(JSON.stringify({
    telegramId: telegramId.toString(),
    expiresAt: nowSeconds + SESSION_LIFETIME_SECONDS,
  })).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}

export function readSession(token: string, nowSeconds = Math.floor(Date.now() / 1000)):
  { telegramId: bigint; expiresAt: number } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, suppliedSignature] = parts;
  if (!payload || !suppliedSignature) return null;

  const expected = signature(payload);
  const supplied = Buffer.from(suppliedSignature, "base64url");
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;

  try {
    const data: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data !== "object") return null;
    const { telegramId, expiresAt } = data as Record<string, unknown>;
    if (typeof telegramId !== "string" || !/^\d+$/.test(telegramId)) return null;
    if (typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) || expiresAt <= nowSeconds) return null;
    return { telegramId: BigInt(telegramId), expiresAt };
  } catch {
    return null;
  }
}

export function sessionCookie(token: string): string {
  const secure = env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_LIFETIME_SECONDS}${secure}`;
}

export function getSessionCookie(header: string | undefined): string | null {
  const entry = header?.split(";").map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  return entry?.slice(SESSION_COOKIE_NAME.length + 1) || null;
}
