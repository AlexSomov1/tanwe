import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerSecurityHeaders } from "./security-headers.js";

describe("security headers", () => {
  it("applies a Mini App compatible CSP to HTML", async () => {
    const app = Fastify();
    registerSecurityHeaders(app);
    app.get("/", async (_request, reply) => reply.type("text/html").send("<html></html>"));

    const response = await app.inject({ url: "/" });
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["content-security-policy"]).toContain("script-src 'self' https://telegram.org");
    expect(response.headers["content-security-policy"]).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(response.headers["content-security-policy"]).toContain("img-src 'self' data: blob: https:");
    await app.close();
  });

  it("disables API caching unless the route sets a private policy", async () => {
    const app = Fastify();
    registerSecurityHeaders(app);
    app.get("/api/me", async () => ({ id: "user" }));
    app.get("/api/photos/id", async (_request, reply) => reply.header("Cache-Control", "private, max-age=60").send("photo"));

    const me = await app.inject({ url: "/api/me" });
    const photo = await app.inject({ url: "/api/photos/id" });
    expect(me.headers["cache-control"]).toBe("no-store");
    expect(me.headers["content-security-policy"]).toBeUndefined();
    expect(photo.headers["cache-control"]).toBe("private, max-age=60");
    await app.close();
  });

  it("allows an explicitly configured separate production API origin", async () => {
    const app = Fastify();
    registerSecurityHeaders(app, "https://api.example.com/v1");
    app.get("/", async (_request, reply) => reply.type("text/html").send("<html></html>"));
    const response = await app.inject({ url: "/" });
    expect(response.headers["content-security-policy"]).toContain("connect-src 'self' https://api.example.com");
    await app.close();
  });
});
