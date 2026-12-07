import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";
import { growthDayKey } from "../services/growth-stats.js";

const db = vi.hoisted(() => ({ findPair: vi.fn(), createVisits: vi.fn(), updateUser: vi.fn() }));
const notify = vi.hoisted(() => ({ stage: vi.fn(), growth: vi.fn() }));
vi.mock("../services/notifications.js", () => ({ currentGrowthStage: notify.stage, queueGrowthStageChange: notify.growth }));
vi.mock("../lib/prisma.js", () => {
  const client = { pair: { findUnique: db.findPair }, user: { update: db.updateUser }, growthActivity: { createMany: db.createVisits } };
  return { prisma: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});
import meRoutes from "./me.js";

let app: ReturnType<typeof Fastify>;
beforeEach(async () => {
  vi.resetAllMocks();
  notify.stage.mockResolvedValue(0);
  db.createVisits.mockResolvedValue({ count: 1 });
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair", displayName: "Аня", firstName: "Аня", hidePersonalEvents: false } as User;
  });
  await app.register(meRoutes);
});
afterEach(async () => { await app.close(); });

describe("daily app visits", () => {
  it("records one visit milestone per member and Moscow day after pairing", async () => {
    db.findPair.mockResolvedValue({ id: "pair", inviteCode: "ABCDEFG", users: [{ id: "user" }, { id: "partner" }] });
    const response = await app.inject({ url: "/api/me", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(200);
    expect(db.createVisits).toHaveBeenCalledWith({ data: [{
      pairId: "pair", actorId: "user", kind: "APP_VISIT",
      sourceId: expect.stringMatching(/^pair:user:\d{4}-\d{2}-\d{2}$/),
      occurredAt: expect.any(Date),
    }], skipDuplicates: true });
    const visit = db.createVisits.mock.calls[0][0].data[0];
    expect(visit.sourceId).toBe(`pair:user:${growthDayKey(visit.occurredAt)}`);
    expect(notify.growth).toHaveBeenCalledWith(expect.anything(), "pair", 0);
  });

  it("does not start a pair streak while waiting for a partner", async () => {
    db.findPair.mockResolvedValue({ id: "pair", inviteCode: "ABCDEFG", users: [{ id: "user" }] });
    const response = await app.inject({ url: "/api/me", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().needsPair).toBe(true);
    expect(db.createVisits).not.toHaveBeenCalled();
  });
});

describe("personal event privacy setting", () => {
  it("returns only the caller's setting and lets them change it", async () => {
    db.findPair.mockResolvedValue({ id: "pair", inviteCode: "ABCDEFG", users: [{ id: "user" }, { id: "partner" }] });
    const current = await app.inject({ url: "/api/me", headers: { authorization: "test" } });
    expect(current.json().user.hidePersonalEvents).toBe(false);
    expect(current.json().pair.users[1].hidePersonalEvents).toBeUndefined();

    db.updateUser.mockResolvedValue({ id: "user", firstName: "Аня", displayName: "Аня", hidePersonalEvents: true });
    const updated = await app.inject({ method: "PATCH", url: "/api/me", headers: { authorization: "test" }, payload: { hidePersonalEvents: true } });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().user.hidePersonalEvents).toBe(true);
    expect(db.updateUser).toHaveBeenCalledWith({ where: { id: "user" }, data: { hidePersonalEvents: true } });
  });

  it("rejects non-boolean privacy values", async () => {
    const response = await app.inject({ method: "PATCH", url: "/api/me", headers: { authorization: "test" }, payload: { hidePersonalEvents: "yes" } });
    expect(response.statusCode).toBe(400);
    expect(db.updateUser).not.toHaveBeenCalled();
  });
});
