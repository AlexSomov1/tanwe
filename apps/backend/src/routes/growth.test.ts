import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({ findPair: vi.fn(), findActivities: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({ prisma: {
  pair: { findUnique: db.findPair },
  growthActivity: { findMany: db.findActivities },
} }));
import growthRoutes from "./growth.js";

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "a", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(growthRoutes);
});
afterEach(async () => { await app.close(); });

describe("growth API", () => {
  it("requires a validated user in a pair", async () => {
    expect((await app.inject({ url: "/api/growth" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/growth", headers: { authorization: "test", "x-no-pair": "1" } })).statusCode).toBe(409);
    expect(db.findPair).not.toHaveBeenCalled();
  });

  it("only loads the caller's pair and its milestones", async () => {
    db.findPair.mockResolvedValue({ createdAt: new Date("2026-09-01T09:00:00Z"), anniversaryDate: null, users: [{ id: "a" }, { id: "b" }] });
    db.findActivities.mockResolvedValue([{ kind: "TASK_CREATED", actorId: "a", occurredAt: new Date("2026-09-02T09:00:00Z") }]);
    const response = await app.inject({ url: "/api/growth", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().growth.stage).toBe(1);
    expect(db.findPair.mock.calls[0][0].where).toEqual({ id: "pair" });
    expect(db.findActivities.mock.calls[0][0].where.pairId).toBe("pair");
  });
});
