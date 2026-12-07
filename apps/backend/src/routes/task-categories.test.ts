import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({ prisma: { taskCategory: {
  findMany: db.findMany, findUnique: db.findUnique, create: db.create, update: db.update, delete: db.remove,
} } }));
import routes from "./task-categories.js";

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(routes);
});
afterEach(async () => { await app.close(); });

describe("task category access", () => {
  it("lists only categories belonging to the current pair", async () => {
    db.findMany.mockResolvedValue([]);
    const response = await app.inject({ method: "GET", url: "/api/task-categories", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(200);
    expect(db.findMany).toHaveBeenCalledWith({ where: { pairId: "pair" }, orderBy: { createdAt: "asc" } });
  });

  it("does not let another pair rename or delete a category", async () => {
    db.findUnique.mockResolvedValue({ pairId: "other-pair" });
    for (const method of ["PATCH", "DELETE"] as const) {
      const response = await app.inject({ method, url: "/api/task-categories/foreign", headers: { authorization: "test" }, ...(method === "PATCH" ? { payload: { name: "Новое" } } : {}) });
      expect(response.statusCode).toBe(404);
    }
    expect(db.update).not.toHaveBeenCalled();
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("creates a category in the current pair", async () => {
    db.create.mockResolvedValue({ id: "groceries", pairId: "pair", name: "Продукты" });
    const response = await app.inject({ method: "POST", url: "/api/task-categories", headers: { authorization: "test" }, payload: { name: " Продукты " } });
    expect(response.statusCode).toBe(200);
    expect(db.create).toHaveBeenCalledWith({ data: { pairId: "pair", name: "Продукты" } });
  });
});
