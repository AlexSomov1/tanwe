import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";

const db = vi.hoisted(() => ({
  lists: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  items: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
  users: { findFirst: vi.fn() },
  photos: { deleteMany: vi.fn() },
}));
const notify = vi.hoisted(() => ({ pair: vi.fn() }));
vi.mock("../services/notifications.js", () => ({ queuePairNotification: notify.pair }));
vi.mock("../lib/prisma.js", () => {
  const client = { wishlist: db.lists, wishlistItem: db.items, user: db.users, uploadedPhoto: db.photos };
  return { prisma: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});
import wishlistsRoutes from "./wishlists.js";

let app: ReturnType<typeof Fastify>;
const headers = { authorization: "test" };
const item = (ownerId: string, reservedById: string | null) => ({
  id: `gift-${ownerId}`, wishlistId: "list", ownerId, title: "Подарок", note: null,
  priceRub: 100, url: null, photoUrl: null, reservedById,
  reservedAt: reservedById ? new Date("2026-09-27T12:00:00Z") : null,
  createdAt: new Date("2026-09-27T10:00:00Z"), updatedAt: new Date("2026-09-27T10:00:00Z"),
});
beforeEach(async () => {
  vi.resetAllMocks();
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "me", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(wishlistsRoutes);
});
afterEach(async () => { await app.close(); });

describe("wishlist API", () => {
  it("requires a pair and hides another pair's list and items", async () => {
    expect((await app.inject({ url: "/api/wishlists" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/wishlists", headers: { ...headers, "x-no-pair": "1" } })).statusCode).toBe(409);
    db.lists.findFirst.mockResolvedValue(null);
    expect((await app.inject({ url: "/api/wishlists/foreign", headers })).statusCode).toBe(404);
    expect((await app.inject({ url: "/api/wishlists/foreign/items/gift", headers })).statusCode).toBe(404);
    expect(db.items.findFirst).not.toHaveBeenCalled();
    expect(db.lists.findFirst).toHaveBeenCalledWith({ where: { id: "foreign", pairId: "pair" } });
  });
  it("never returns a recipient's reservation or includes it in counts", async () => {
    const own = item("me", "partner");
    const partner = item("partner", "me");
    db.lists.findMany.mockResolvedValue([{ id: "list", pairId: "pair", title: "Праздник", items: [own, partner] }]);
    const summary = (await app.inject({ url: "/api/wishlists", headers })).json().wishlists[0];
    expect(summary.itemCount).toBe(2);
    expect(summary.visibleReservedCount).toBe(1);
    expect(JSON.stringify(summary)).not.toContain("reservedById");
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair", title: "Праздник" });
    db.items.findMany.mockResolvedValue([own, partner]);
    const detail = (await app.inject({ url: "/api/wishlists/list", headers })).json();
    expect(detail.visibleReservedCount).toBe(1);
    expect(detail.items[0]).not.toHaveProperty("reservation");
    expect(detail.items[0]).not.toHaveProperty("reservedById");
    expect(detail.items[0]).not.toHaveProperty("reservedAt");
    expect(detail.items[0]).not.toHaveProperty("updatedAt");
    expect(detail.items[1].reservation).toEqual({ reserved: true, byMe: true });
    db.items.findFirst.mockResolvedValue(own);
    const direct = (await app.inject({ url: "/api/wishlists/list/items/gift-me", headers })).json().item;
    expect(direct).not.toHaveProperty("reservation");
    expect(direct).not.toHaveProperty("reservedById");
  });
  it("rejects gift owners outside the pair", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.users.findFirst.mockResolvedValue(null);
    const response = await app.inject({ method: "POST", url: "/api/wishlists/list/items", headers, payload: { title: "Подарок", ownerId: "stranger" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_GIFT_OWNER");
    expect(db.items.create).not.toHaveBeenCalled();
  });
  it("allows only a non-recipient to reserve and makes the claim atomic", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.items.findFirst.mockResolvedValueOnce(item("me", null)).mockResolvedValueOnce(item("partner", null)).mockResolvedValueOnce(item("partner", null));
    const url = "/api/wishlists/list/items/gift/reservation";
    expect((await app.inject({ method: "POST", url, headers })).statusCode).toBe(403);
    expect(db.items.updateMany).not.toHaveBeenCalled();
    db.items.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect((await app.inject({ method: "POST", url, headers })).statusCode).toBe(200);
    expect(db.items.updateMany.mock.calls[0][0].where).toMatchObject({ id: "gift", wishlistId: "list", reservedById: null, ownerId: { not: "me" } });
    const duplicate = await app.inject({ method: "POST", url, headers });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe("GIFT_RESERVED");
  });
  it("does not let a recipient inspect or cancel a reservation", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.items.findFirst.mockResolvedValue(item("me", "partner"));
    expect((await app.inject({ method: "DELETE", url: "/api/wishlists/list/items/gift/reservation", headers })).statusCode).toBe(403);
    expect(db.items.updateMany).not.toHaveBeenCalled();
  });
  it("releases only the viewer's reservation", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.items.findFirst.mockResolvedValue(item("partner", "me"));
    db.items.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const url = "/api/wishlists/list/items/gift/reservation";
    expect((await app.inject({ method: "DELETE", url, headers })).statusCode).toBe(200);
    expect(db.items.updateMany.mock.calls[0][0].where).toEqual({ id: "gift", wishlistId: "list", reservedById: "me" });
    const second = await app.inject({ method: "DELETE", url, headers });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("NOT_RESERVED_BY_YOU");
  });
  it("keeps the gift recipient fixed without disclosing reservation state", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.items.findFirst.mockResolvedValue(item("me", "partner"));
    const response = await app.inject({ method: "PATCH", url: "/api/wishlists/list/items/gift-me", headers, payload: { ownerId: "partner" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("GIFT_OWNER_IMMUTABLE");
    expect(db.items.update).not.toHaveBeenCalled();
  });
  it("removes an uploaded photo when its gift is deleted", async () => {
    db.lists.findFirst.mockResolvedValue({ id: "list", pairId: "pair" });
    db.items.findFirst.mockResolvedValue({ ...item("me", null), photoUrl: "/api/photos/photo123" });
    db.items.deleteMany.mockResolvedValue({ count: 1 });
    const response = await app.inject({ method: "DELETE", url: "/api/wishlists/list/items/gift-me", headers });
    expect(response.statusCode).toBe(204);
    expect(db.photos.deleteMany).toHaveBeenCalledWith({ where: { id: "photo123", pairId: "pair" } });
  });
  it("removes uploaded photos when their wishlist is deleted", async () => {
    db.items.findMany.mockResolvedValue([{ photoUrl: "/api/photos/photo123" }, { photoUrl: "https://example.com/old.jpg" }]);
    db.lists.deleteMany.mockResolvedValue({ count: 1 });
    const response = await app.inject({ method: "DELETE", url: "/api/wishlists/list", headers });
    expect(response.statusCode).toBe(204);
    expect(db.photos.deleteMany).toHaveBeenCalledWith({ where: { pairId: "pair", id: { in: ["photo123"] } } });
  });
});
