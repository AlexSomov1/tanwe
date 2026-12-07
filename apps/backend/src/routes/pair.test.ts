import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({ updatePair: vi.fn(), findUser: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({ prisma: { pair: { update: db.updatePair }, user: { findUnique: db.findUser } } }));
import pairRoutes from "./pair.js";

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(pairRoutes);
});
afterEach(async () => { await app.close(); });

describe("pair settings", () => {
  it("requires pair membership and validates the anniversary date", async () => {
    const headers = { authorization: "test" };
    expect((await app.inject({ method: "PATCH", url: "/api/pair", payload: { plantName: "Ростик" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "PATCH", url: "/api/pair", headers: { ...headers, "x-no-pair": "1" }, payload: { plantName: "Ростик" } })).statusCode).toBe(409);
    const invalid = await app.inject({ method: "PATCH", url: "/api/pair", headers, payload: { anniversaryDate: "2026-02-31" } });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("INVALID_ANNIVERSARY_DATE");
    expect(db.updatePair).not.toHaveBeenCalled();
  });

  it("updates only the caller's pair", async () => {
    db.updatePair.mockResolvedValue({ id: "pair", inviteCode: "ABCDEFG", plantName: "Ростик", users: [] });
    const response = await app.inject({ method: "PATCH", url: "/api/pair", headers: { authorization: "test" }, payload: { plantName: "Ростик" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().pair.plantName).toBe("Ростик");
    expect(db.updatePair.mock.calls[0][0]).toMatchObject({ where: { id: "pair" }, data: { plantName: "Ростик" } });
  });

  it("rejects choosing a member of another pair for the avatar role", async () => {
    db.findUser.mockResolvedValue({ pairId: "other-pair" });
    const response = await app.inject({ method: "PATCH", url: "/api/pair", headers: { authorization: "test" }, payload: { femaleUserId: "foreign" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_PAIR_MEMBER");
    expect(db.updatePair).not.toHaveBeenCalled();
  });
});
