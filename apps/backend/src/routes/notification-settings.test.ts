import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({ upsert: vi.fn(), update: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({ prisma: { notificationSettings: db } }));
import routes from "./notification-settings.js";

const defaults = {
  eventReminders: true, newTask: true, taskCompleted: false,
  newWishlistItem: true, growthStageChanged: true,
};
let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  db.upsert.mockResolvedValue({ id: "settings", userId: "user", ...defaults });
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user" } as User;
  });
  await app.register(routes);
});
afterEach(async () => { await app.close(); });

describe("notification settings", () => {
  it("creates the caller's row with schema defaults on first read", async () => {
    expect((await app.inject({ url: "/api/notification-settings" })).statusCode).toBe(401);
    const response = await app.inject({ url: "/api/notification-settings", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().settings).toEqual(defaults);
    expect(db.upsert).toHaveBeenCalledWith({ where: { userId: "user" }, create: { userId: "user" }, update: {} });
  });

  it("updates only booleans on the caller's row", async () => {
    db.update.mockResolvedValue({ ...defaults, taskCompleted: true });
    const response = await app.inject({ method: "PATCH", url: "/api/notification-settings", headers: { authorization: "test" }, payload: { taskCompleted: true } });
    expect(response.statusCode).toBe(200);
    expect(response.json().settings.taskCompleted).toBe(true);
    expect(db.update).toHaveBeenCalledWith({ where: { userId: "user" }, data: { taskCompleted: true } });
    for (const payload of [{ taskCompleted: "yes" }, { stranger: true }, {}]) {
      expect((await app.inject({ method: "PATCH", url: "/api/notification-settings", headers: { authorization: "test" }, payload })).statusCode).toBe(400);
    }
  });
});
