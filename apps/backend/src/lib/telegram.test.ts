import crypto from "node:crypto";
import { describe, expect, it, beforeAll } from "vitest";

const BOT_TOKEN = "TEST:validation-only-token";

beforeAll(() => {
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  process.env.DATABASE_URL ??= "postgresql://localhost:5432/pair_calendar_test";
});

function signInitData(params: Record<string, string>, token = BOT_TOKEN): string {
  const usp = new URLSearchParams(params);
  const dataCheckString = [...usp.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  usp.set("hash", hash);
  return usp.toString();
}

describe("validateInitData", () => {
  it("accepts a correctly signed payload and parses the user", async () => {
    const { validateInitData } = await import("./telegram.js");
    const raw = signInitData({
      user: JSON.stringify({ id: 42, first_name: "Аня" }),
      auth_date: String(Math.floor(Date.now() / 1000)),
    });

    const parsed = validateInitData(raw);
    expect(parsed.user.id).toBe(42);
    expect(parsed.user.first_name).toBe("Аня");
  });

  it("rejects a payload signed with the wrong bot token", async () => {
    const { validateInitData, InitDataValidationError } = await import("./telegram.js");
    const raw = signInitData(
      { user: JSON.stringify({ id: 42, first_name: "Аня" }), auth_date: String(Math.floor(Date.now() / 1000)) },
      "some-other-token"
    );

    expect(() => validateInitData(raw)).toThrow(InitDataValidationError);
  });

  it("rejects a tampered payload (valid hash, but for different data)", async () => {
    const { validateInitData, InitDataValidationError } = await import("./telegram.js");
    const raw = signInitData({
      user: JSON.stringify({ id: 42, first_name: "Аня" }),
      auth_date: String(Math.floor(Date.now() / 1000)),
    });
    // Flip a plain-ASCII digit post-signing (Cyrillic in `user` comes through
    // percent-encoded, so a literal string replace on it would silently no-op).
    const tampered = raw.replace(/auth_date=(\d+)/, (_match, d: string) => `auth_date=${Number(d) + 1}`);

    expect(() => validateInitData(tampered)).toThrow(InitDataValidationError);
  });

  it("rejects an expired auth_date", async () => {
    const { validateInitData, InitDataValidationError } = await import("./telegram.js");
    const twoDaysAgo = Math.floor(Date.now() / 1000) - 2 * 24 * 60 * 60;
    const raw = signInitData({
      user: JSON.stringify({ id: 42, first_name: "Аня" }),
      auth_date: String(twoDaysAgo),
    });

    expect(() => validateInitData(raw)).toThrow(InitDataValidationError);
  });

  it("rejects an empty string", async () => {
    const { validateInitData, InitDataValidationError } = await import("./telegram.js");
    expect(() => validateInitData("")).toThrow(InitDataValidationError);
  });
});
