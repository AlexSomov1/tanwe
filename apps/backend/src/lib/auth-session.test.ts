import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.TELEGRAM_BOT_TOKEN = "TEST:session-token";
  process.env.DATABASE_URL ??= "postgresql://localhost:5432/pair_calendar_test";
});

describe("signed auth session", () => {
  it("accepts a valid token and rejects tampering or expiration", async () => {
    const { createSession, readSession } = await import("./auth-session.js");
    const token = createSession(123456789n, 1000);
    expect(readSession(token, 1001)?.telegramId).toBe(123456789n);
    expect(readSession(token, 1000 + 30 * 86400)).toBeNull();

    const [payload, signature] = token.split(".");
    const changedPayload = Buffer.from(JSON.stringify({ telegramId: "987654321", expiresAt: 9999999 }))
      .toString("base64url");
    expect(readSession(`${changedPayload}.${signature}`, 1001)).toBeNull();
    expect(readSession(`${payload}.invalid`, 1001)).toBeNull();
  });

  it("reads only the intended cookie", async () => {
    const { createSession, getSessionCookie, sessionCookie } = await import("./auth-session.js");
    const token = createSession(42n);
    expect(getSessionCookie(`other=abc; rostok_session=${token}; another=xyz`)).toBe(token);
    expect(getSessionCookie("rostok_session_extra=abc")).toBeNull();
    expect(sessionCookie(token)).toContain("HttpOnly; SameSite=Strict");
  });
});
