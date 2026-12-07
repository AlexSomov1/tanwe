import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";

const db = vi.hoisted(() => ({ upsert: vi.fn(), findUnique: vi.fn() }));
vi.mock("../lib/env.js", () => ({ env: {
  TELEGRAM_BOT_TOKEN: "TEST:auth-plugin",
  INIT_DATA_MAX_AGE_SECONDS: 86400,
  INIT_DATA_RECOVERY_MAX_AGE_SECONDS: 7 * 86400,
  NODE_ENV: "test",
} }));
vi.mock("../lib/prisma.js", () => ({ prisma: { user: db } }));

import telegramAuthPlugin from "./telegram-auth.js";
import { registerErrorHandler } from "../lib/errors.js";

function signedInitData(id: number, ageSeconds: number): string {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - ageSeconds),
    user: JSON.stringify({ id, first_name: "Аня" }),
  });
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update("TEST:auth-plugin").digest();
  params.set("hash", crypto.createHmac("sha256", secret).update(check).digest("hex"));
  return params.toString();
}

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  db.upsert.mockResolvedValue({ id: "user", telegramId: 42n });
  db.findUnique.mockResolvedValue({ id: "user", telegramId: 42n });
  app = Fastify();
  registerErrorHandler(app);
  await app.register(telegramAuthPlugin);
  app.get("/private", { preHandler: app.authenticate }, async (request: FastifyRequest) => ({ id: request.currentUser?.id }));
});
afterEach(async () => { await app.close(); });

describe("Telegram auth session", () => {
  it("issues a cookie and accepts it after initData expires", async () => {
    const fresh = await app.inject({ url: "/private", headers: { authorization: `tma ${signedInitData(42, 0)}` } });
    expect(fresh.statusCode).toBe(200);
    const cookie = fresh.headers["set-cookie"];
    expect(cookie).toContain("rostok_session=");

    const expiredAuth = `tma ${signedInitData(42, 8 * 86400)}`;
    const expired = await app.inject({ url: "/private", headers: { authorization: expiredAuth } });
    expect(expired.statusCode).toBe(401);

    const authenticated = await app.inject({ url: "/private", headers: {
      authorization: expiredAuth,
      cookie: String(cookie).split(";", 1)[0],
      "x-rostok-request": "1",
    } });
    expect(authenticated.statusCode).toBe(200);
    expect(authenticated.json()).toEqual({ id: "user" });
  });

  it("recovers an existing user from recently expired Telegram data", async () => {
    const response = await app.inject({ url: "/private", headers: {
      authorization: `tma ${signedInitData(42, 3 * 86400)}`,
    } });
    expect(response.statusCode).toBe(200);
    expect(response.headers["set-cookie"]).toContain("rostok_session=");
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("does not use another Telegram account's cookie", async () => {
    const fresh = await app.inject({ url: "/private", headers: { authorization: `tma ${signedInitData(42, 0)}` } });
    const response = await app.inject({ url: "/private", headers: {
      authorization: `tma ${signedInitData(99, 8 * 86400)}`,
      cookie: String(fresh.headers["set-cookie"]).split(";", 1)[0],
    } });
    expect(response.statusCode).toBe(401);
  });

  it("rejects cookie-only requests without the app's custom header", async () => {
    const fresh = await app.inject({ url: "/private", headers: { authorization: `tma ${signedInitData(42, 0)}` } });
    const cookie = String(fresh.headers["set-cookie"]).split(";", 1)[0];
    const response = await app.inject({ url: "/private", headers: { cookie } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("CSRF_REJECTED");
    expect(db.findUnique).not.toHaveBeenCalled();
  });
});
