import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";
const db = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn(), findUser: vi.fn(), createActivity: vi.fn(), deletePending: vi.fn() }));
const notify = vi.hoisted(() => ({ stage: vi.fn(), growth: vi.fn() }));
vi.mock("../services/notifications.js", () => ({ currentGrowthStage: notify.stage, queueGrowthStageChange: notify.growth }));
vi.mock("../lib/prisma.js", () => {
  const client = { event: db, user: { findFirst: db.findUser }, growthActivity: { create: db.createActivity }, notificationDelivery: { deleteMany: db.deletePending } };
  return { prisma: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});
import eventsRoutes from "./events.js";
let app: ReturnType<typeof Fastify>;
const headers = { authorization: "test" };
beforeEach(async () => {
  vi.resetAllMocks();
  notify.stage.mockResolvedValue(0);
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(eventsRoutes);
});
afterEach(async () => { await app.close(); });
describe("event API", () => {
  it("requires authentication and a pair", async () => {
    expect((await app.inject({ url: "/api/events" })).statusCode).toBe(401);
    const response = await app.inject({ url: "/api/events", headers: { ...headers, "x-no-pair": "1" } });
    expect(response.statusCode).toBe(409);
    expect(db.findMany).not.toHaveBeenCalled();
  });
  it("rejects missing and excessive ranges before querying", async () => {
    expect((await app.inject({ url: "/api/events", headers })).statusCode).toBe(400);
    const response = await app.inject({ url: "/api/events?from=2026-01-01T00:00:00Z&to=2030-01-01T00:00:00Z", headers });
    expect(response.json().error.code).toBe("RANGE_TOO_LARGE");
    expect(db.findMany).not.toHaveBeenCalled();
  });
  it("expands old annual events for the requested year", async () => {
    db.findMany.mockResolvedValue([{ id: "event", startsAt: new Date("2020-02-29T12:00:00Z"), recurrence: "YEARLY", recurrenceEnd: null, color: "ROSE" }]);
    const response = await app.inject({ url: "/api/events?from=2027-01-01T00:00:00Z&to=2027-12-31T23:59:59Z", headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().events[0].occurrenceAt).toBe("2027-02-28T12:00:00.000Z");
    expect(response.json().events[0].color).toBe("ROSE");
    expect(db.findMany.mock.calls[0][0].where.pairId).toBe("pair");
  });
  it("asks the database only for shared, own, or partner-visible personal events", async () => {
    db.findMany.mockResolvedValue([]);
    const response = await app.inject({ url: "/api/events?from=2026-01-01T00:00:00Z&to=2026-01-08T00:00:00Z", headers });
    expect(response.statusCode).toBe(200);
    expect(db.findMany.mock.calls[0][0].where.AND).toContainEqual({ OR: [
      { ownerId: null }, { ownerId: "user" }, { owner: { is: { hidePersonalEvents: false } } },
    ] });
  });
  it("rejects foreign event changes and deletion", async () => {
    db.findFirst.mockResolvedValue(null);
    db.deleteMany.mockResolvedValue({ count: 0 });
    expect((await app.inject({ method: "PATCH", url: "/api/events/foreign", headers, payload: { title: "edit" } })).statusCode).toBe(404);
    expect(db.findFirst).toHaveBeenCalledWith({ where: { id: "foreign", pairId: "pair", OR: [
      { ownerId: null }, { ownerId: "user" }, { owner: { is: { hidePersonalEvents: false } } },
    ] } });
    expect(db.update).not.toHaveBeenCalled();
    expect((await app.inject({ method: "DELETE", url: "/api/events/foreign", headers })).statusCode).toBe(404);
    expect(db.deleteMany).not.toHaveBeenCalled();
  });
  it("rejects reversed recurrence dates on create and partial edit", async () => {
    const response = await app.inject({ method: "POST", url: "/api/events", headers, payload: { title: "Test", startsAt: "2026-03-01T12:00:00Z", recurrenceEnd: "2026-02-01T12:00:00Z" } });
    expect(response.statusCode).toBe(400);
    expect(db.create).not.toHaveBeenCalled();
    db.findFirst.mockResolvedValue({ startsAt: new Date("2026-01-01"), recurrenceEnd: new Date("2026-02-01"), createdById: "user" });
    expect((await app.inject({ method: "PATCH", url: "/api/events/own", headers, payload: { startsAt: "2026-03-01T12:00:00Z" } })).statusCode).toBe(400);
    expect(db.update).not.toHaveBeenCalled();
  });
  it("rejects creation on a past Moscow date but allows today", async () => {
    const moscowNow = Date.now() + 3 * 60 * 60 * 1000;
    const yesterday = new Date(moscowNow - 86400000).toISOString().slice(0, 10);
    const today = new Date(moscowNow).toISOString().slice(0, 10);
    const past = await app.inject({ method: "POST", url: "/api/events", headers, payload: { title: "Прошедшее", startsAt: `${yesterday}T23:59:00+03:00` } });
    expect(past.statusCode).toBe(400);
    expect(past.json().error.code).toBe("EVENT_DATE_IN_PAST");
    expect(db.create).not.toHaveBeenCalled();
    db.create.mockResolvedValue({ id: "today", createdAt: new Date(), ownerId: null });
    expect((await app.inject({ method: "POST", url: "/api/events", headers, payload: { title: "Сегодня", startsAt: `${today}T00:00:00+03:00` } })).statusCode).toBe(201);
  });
  it("creates an event under the caller pair and edits the original series", async () => {
    db.create.mockResolvedValue({ id: "own", createdAt: new Date(), ownerId: null });
    expect((await app.inject({ method: "POST", url: "/api/events", headers, payload: { title: "  Ужин  ", startsAt: new Date(Date.now() + 86400000).toISOString() } })).statusCode).toBe(201);
    expect(db.create.mock.calls[0][0].data).toMatchObject({ title: "Ужин", pairId: "pair", createdById: "user" });
    expect(db.createActivity).toHaveBeenCalledWith({ data: expect.objectContaining({ pairId: "pair", actorId: "user", kind: "SHARED_EVENT_CREATED", sourceId: "own" }) });
    db.findFirst.mockResolvedValue({ startsAt: new Date("2026-01-01"), recurrenceEnd: null, createdById: "user" });
    db.update.mockResolvedValue({ id: "own", title: "Новое" });
    expect((await app.inject({ method: "PATCH", url: "/api/events/own", headers, payload: { title: "Новое" } })).statusCode).toBe(200);
    expect(db.update.mock.calls[0][0].where).toEqual({ id: "own", pairId: "pair", createdById: "user" });
    expect(db.deletePending).toHaveBeenCalledWith({ where: { eventId: "own", processedAt: null } });
  });
  it("lets only the creator edit or delete an event", async () => {
    db.findFirst.mockResolvedValue({ id: "own", pairId: "pair", createdById: "partner", startsAt: new Date(), recurrenceEnd: null });
    const edit = await app.inject({ method: "PATCH", url: "/api/events/own", headers, payload: { title: "Чужое" } });
    expect(edit.statusCode).toBe(403);
    expect(edit.json().error.code).toBe("FORBIDDEN");
    const remove = await app.inject({ method: "DELETE", url: "/api/events/own", headers });
    expect(remove.statusCode).toBe(403);
    expect(db.update).not.toHaveBeenCalled();
    expect(db.deleteMany).not.toHaveBeenCalled();
  });
  it("does not let a creator fetch or mutate the partner's hidden personal event by id", async () => {
    db.findFirst.mockResolvedValue(null);
    const edit = await app.inject({ method: "PATCH", url: "/api/events/hidden", headers, payload: { title: "Новый заголовок" } });
    const remove = await app.inject({ method: "DELETE", url: "/api/events/hidden", headers });
    expect(edit.statusCode).toBe(404);
    expect(remove.statusCode).toBe(404);
    expect(db.findFirst).toHaveBeenCalledWith({ where: { id: "hidden", pairId: "pair", OR: [
      { ownerId: null }, { ownerId: "user" }, { owner: { is: { hidePersonalEvents: false } } },
    ] } });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.deleteMany).not.toHaveBeenCalled();
  });
  it("lets the creator delete their own event", async () => {
    db.findFirst.mockResolvedValue({ id: "own", pairId: "pair", createdById: "user" });
    db.deleteMany.mockResolvedValue({ count: 1 });
    expect((await app.inject({ method: "DELETE", url: "/api/events/own", headers })).statusCode).toBe(204);
    expect(db.deleteMany).toHaveBeenCalledWith({ where: { id: "own", pairId: "pair", createdById: "user" } });
  });
  it("accepts a personal owner only from the pair", async () => {
    const startsAt = new Date(Date.now() + 86400000).toISOString();
    const payload = { title: "Личное", startsAt, ownerId: "partner" };
    db.findUser.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "partner" });
    const invalid = await app.inject({ method: "POST", url: "/api/events", headers, payload });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("INVALID_EVENT_OWNER");
    expect(db.create).not.toHaveBeenCalled();
    db.create.mockResolvedValue({ id: "personal", createdAt: new Date(), ownerId: "partner" });
    expect((await app.inject({ method: "POST", url: "/api/events", headers, payload })).statusCode).toBe(201);
    expect(db.findUser).toHaveBeenCalledWith({ where: { id: "partner", pairId: "pair" }, select: { id: true } });
    expect(db.create.mock.calls[0][0].data.ownerId).toBe("partner");
    expect(db.createActivity).not.toHaveBeenCalled();
  });
  it("saves a chosen color and rejects unsupported colors", async () => {
    const startsAt = new Date(Date.now() + 86400000).toISOString();
    db.create.mockResolvedValue({ id: "colored", createdAt: new Date(), ownerId: null, color: "BLUE" });
    const created = await app.inject({ method: "POST", url: "/api/events", headers, payload: { title: "Поездка", startsAt, color: "BLUE" } });
    expect(created.statusCode).toBe(201);
    expect(db.create.mock.calls[0][0].data.color).toBe("BLUE");

    db.findFirst.mockResolvedValue({ id: "colored", startsAt: new Date(startsAt), recurrenceEnd: null, createdById: "user", color: "BLUE" });
    db.update.mockResolvedValue({ id: "colored", color: null });
    const reset = await app.inject({ method: "PATCH", url: "/api/events/colored", headers, payload: { color: null } });
    expect(reset.statusCode).toBe(200);
    expect(db.update.mock.calls[0][0].data.color).toBeNull();

    const invalid = await app.inject({ method: "PATCH", url: "/api/events/colored", headers, payload: { color: "#ff0000" } });
    expect(invalid.statusCode).toBe(400);
    expect(db.update).toHaveBeenCalledTimes(1);
  });
});
