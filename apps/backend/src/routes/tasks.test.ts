import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({
  findTask: vi.fn(), findTaskAfterUpdate: vi.fn(), createTask: vi.fn(), updateTasks: vi.fn(), deleteTask: vi.fn(),
  findUser: vi.fn(), createActivity: vi.fn(), createActivities: vi.fn(),
  findCategory: vi.fn(),
}));
const notify = vi.hoisted(() => ({ stage: vi.fn(), growth: vi.fn(), pair: vi.fn() }));
vi.mock("../services/notifications.js", () => ({
  currentGrowthStage: notify.stage,
  queueGrowthStageChange: notify.growth,
  queuePairNotification: notify.pair,
}));
vi.mock("../lib/prisma.js", () => {
  const client = {
    task: { findUnique: db.findTask, findUniqueOrThrow: db.findTaskAfterUpdate, create: db.createTask, updateMany: db.updateTasks, delete: db.deleteTask },
    user: { findUnique: db.findUser },
    taskCategory: { findUnique: db.findCategory },
    growthActivity: { create: db.createActivity, createMany: db.createActivities },
  };
  return { prisma: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});

import tasksRoutes from "./tasks.js";

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  notify.stage.mockResolvedValue(0);
  db.updateTasks.mockResolvedValue({ count: 1 });
  db.findTaskAfterUpdate.mockResolvedValue({ id: "task", status: "OPEN", completedAt: null });
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(tasksRoutes);
});
afterEach(async () => { await app.close(); });

describe("task categories", () => {
  it("rejects a category belonging to another pair when creating a task", async () => {
    db.findCategory.mockResolvedValue({ pairId: "other-pair" });
    const response = await app.inject({ method: "POST", url: "/api/tasks", headers: { authorization: "test" }, payload: { title: "Купить хлеб", categoryId: "foreign" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_TASK_CATEGORY");
    expect(db.createTask).not.toHaveBeenCalled();
  });

  it("saves a category from the current pair", async () => {
    db.findCategory.mockResolvedValue({ pairId: "pair" });
    db.createTask.mockResolvedValue({ id: "task", title: "Купить хлеб", createdAt: new Date() });
    const response = await app.inject({ method: "POST", url: "/api/tasks", headers: { authorization: "test" }, payload: { title: "Купить хлеб", categoryId: "groceries" } });
    expect(response.statusCode).toBe(200);
    expect(db.createTask).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ categoryId: "groceries" }) }));
  });
});

describe("task due dates", () => {
  it("keeps a null date empty when creating a task", async () => {
    db.createTask.mockResolvedValue({ id: "task", title: "Без срока", createdAt: new Date() });
    const response = await app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { authorization: "test" },
      payload: { title: "Без срока", dueAt: null },
    });

    expect(response.statusCode).toBe(200);
    expect(db.createTask).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ dueAt: null }),
    }));
  });
});

describe("task growth milestones", () => {
  it("records a created task atomically with its row", async () => {
    const createdAt = new Date("2026-09-29T10:00:00Z");
    db.createTask.mockResolvedValue({ id: "task", createdAt });
    const response = await app.inject({ method: "POST", url: "/api/tasks", headers: { authorization: "test" }, payload: { title: "Общее дело" } });
    expect(response.statusCode).toBe(200);
    expect(db.createActivity).toHaveBeenCalledWith({ data: {
      pairId: "pair", actorId: "user", kind: "TASK_CREATED", sourceId: "task", occurredAt: createdAt,
    } });
    expect(notify.pair).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: "NEW_TASK", excludeUserId: "user" }));
  });

  it("records the first completion with the actor and uses a unique milestone", async () => {
    db.findTask.mockResolvedValue({ pairId: "pair", status: "OPEN", assignedToId: "user", startedFree: false });
    const completedAt = new Date("2026-09-29T10:00:00Z");
    db.findTaskAfterUpdate.mockResolvedValue({ id: "task", status: "DONE", completedAt });
    const response = await app.inject({ method: "PATCH", url: "/api/tasks/task", headers: { authorization: "test" }, payload: { status: "DONE" } });
    expect(response.statusCode).toBe(200);
    expect(db.createActivities).toHaveBeenCalledWith({ data: [{
      pairId: "pair", actorId: "user", kind: "TASK_COMPLETED", sourceId: "task", occurredAt: completedAt,
    }], skipDuplicates: true });
    expect(notify.pair).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: "TASK_COMPLETED", excludeUserId: "user" }));
    db.createActivities.mockClear();
    db.findTask.mockResolvedValue({ pairId: "pair", status: "DONE", assignedToId: "user", startedFree: false });
    expect((await app.inject({ method: "PATCH", url: "/api/tasks/task", headers: { authorization: "test" }, payload: { status: "DONE" } })).statusCode).toBe(200);
    expect(db.createActivities).not.toHaveBeenCalled();
  });

  it("does not record another partner's attempted completion", async () => {
    db.findTask.mockResolvedValue({ pairId: "pair", status: "OPEN", assignedToId: "partner", startedFree: false });
    const response = await app.inject({ method: "PATCH", url: "/api/tasks/task", headers: { authorization: "test" }, payload: { status: "DONE" } });
    expect(response.statusCode).toBe(403);
    expect(db.updateTasks).not.toHaveBeenCalled();
    expect(db.createActivities).not.toHaveBeenCalled();
  });

  it("does not let a partner take or release someone else's claimed free task", async () => {
    db.findTask.mockResolvedValue({ pairId: "pair", status: "IN_PROGRESS", assignedToId: "partner", startedFree: true });
    for (const assignedToId of ["user", null]) {
      const response = await app.inject({
        method: "PATCH", url: "/api/tasks/task", headers: { authorization: "test" },
        payload: { assignedToId },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    }
    expect(db.updateTasks).not.toHaveBeenCalled();
  });

  it("rejects a status change if another request claimed the free task before the write", async () => {
    db.findTask.mockResolvedValue({ pairId: "pair", status: "OPEN", assignedToId: null, startedFree: true });
    db.updateTasks.mockResolvedValue({ count: 0 });
    const response = await app.inject({
      method: "PATCH", url: "/api/tasks/task", headers: { authorization: "test" },
      payload: { status: "DONE" },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe("TASK_CHANGED");
    expect(db.updateTasks).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "task", pairId: "pair", status: "OPEN", assignedToId: null }),
    }));
    expect(db.createActivities).not.toHaveBeenCalled();
    expect(notify.pair).not.toHaveBeenCalled();
  });
});
