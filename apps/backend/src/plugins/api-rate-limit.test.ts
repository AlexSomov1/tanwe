import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerErrorHandler } from "../lib/errors.js";
import { registerApiRateLimits } from "./api-rate-limit.js";

afterEach(() => vi.useRealTimers());

function appWithRateLimits() {
  const app = Fastify();
  registerErrorHandler(app);
  registerApiRateLimits(app);
  app.get("/api/health", async () => ({ status: "ok" }));
  app.get("/api/me", async () => ({ ok: true }));
  app.post("/api/pair/join", async () => ({ ok: true }));
  app.put("/api/pair/photo", async () => ({ ok: true }));
  app.put("/api/wishlists/:wishlistId/items/:itemId/photo", async () => ({ ok: true }));
  app.get("/", async () => ({ ok: true }));
  return app;
}

describe("API rate limits", () => {
  it("limits repeated invite attempts before the route handler", async () => {
    const app = appWithRateLimits();
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await app.inject({ method: "POST", url: "/api/pair/join" })).statusCode).toBe(200);
    }
    const blocked = await app.inject({ method: "POST", url: "/api/pair/join" });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({ error: { code: "RATE_LIMITED", message: "Слишком много запросов. Попробуйте позже" } });
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    await app.close();
  });

  it("applies the invite limit to percent-encoded route segments", async () => {
    const app = appWithRateLimits();
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await app.inject({ method: "POST", url: "/api/pair/%6Aoin" })).statusCode).toBe(200);
    }
    const blocked = await app.inject({ method: "POST", url: "/api/pair/join" });
    expect(blocked.statusCode).toBe(429);
    await app.close();
  });

  it("limits photo uploads separately and lets the bucket refill", async () => {
    vi.useFakeTimers();
    const app = appWithRateLimits();
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await app.inject({ method: "PUT", url: "/api/pair/photo" })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: "PUT", url: "/api/pair/photo" })).statusCode).toBe(429);
    vi.advanceTimersByTime(20_000);
    expect((await app.inject({ method: "PUT", url: "/api/pair/photo" })).statusCode).toBe(200);
    await app.close();
  });

  it("applies the photo limit to encoded gift-photo paths", async () => {
    const app = appWithRateLimits();
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await app.inject({ method: "PUT", url: "/api/wishlists/list/items/gift/%70hoto" })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: "PUT", url: "/api/wishlists/list/items/gift/photo" })).statusCode).toBe(429);
    await app.close();
  });

  it("protects other API calls while leaving health and static paths available", async () => {
    const app = appWithRateLimits();
    for (let attempt = 0; attempt < 120; attempt++) {
      expect((await app.inject({ url: "/api/me" })).statusCode).toBe(200);
    }
    expect((await app.inject({ url: "/api/me" })).statusCode).toBe(429);
    expect((await app.inject({ url: "/api/health" })).statusCode).toBe(200);
    expect((await app.inject({ url: "/" })).statusCode).toBe(200);
    await app.close();
  });
});
