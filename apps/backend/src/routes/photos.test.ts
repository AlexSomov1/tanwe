import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyRequest } from "fastify";
import type { User } from "@prisma/client";
import { ApiError, registerErrorHandler } from "../lib/errors.js";
import { readFileSync } from "node:fs";

const db = vi.hoisted(() => {
  const pair = { findUnique: vi.fn(), update: vi.fn() };
  const wishlistItem = { findFirst: vi.fn(), update: vi.fn() };
  const uploadedPhoto = { findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() };
  return { pair, wishlistItem, uploadedPhoto };
});
vi.mock("../lib/prisma.js", () => ({
  prisma: { ...db, $transaction: async (run: (tx: typeof db) => unknown) => run(db) },
}));
import photoRoutes from "./photos.js";

const jpeg = readFileSync(new URL("../lib/fixtures/valid.jpg", import.meta.url));
const headers = { authorization: "test", "content-type": "image/jpeg" };
let app: ReturnType<typeof Fastify>;

beforeEach(async () => {
  vi.resetAllMocks();
  app = Fastify();
  registerErrorHandler(app);
  app.decorate("authenticate", async (request: FastifyRequest) => {
    if (!request.headers.authorization) throw new ApiError(401, "UNAUTHENTICATED", "Нет авторизации");
    request.currentUser = { id: "user", pairId: request.headers["x-no-pair"] ? null : "pair" } as User;
  });
  await app.register(photoRoutes);
});
afterEach(async () => { await app.close(); });

describe("uploaded photos", () => {
  it("requires a pair and does not return another pair's photo", async () => {
    expect((await app.inject({ method: "GET", url: "/api/photos/other" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/photos/other", headers: { authorization: "test", "x-no-pair": "1" } })).statusCode).toBe(409);
    db.uploadedPhoto.findFirst.mockResolvedValue(null);
    const response = await app.inject({ method: "GET", url: "/api/photos/other", headers: { authorization: "test" } });
    expect(response.statusCode).toBe(404);
    expect(db.uploadedPhoto.findFirst).toHaveBeenCalledWith({ where: { id: "other", pairId: "pair" }, select: { data: true } });
  });

  it("rejects data that is not a JPEG before storing it", async () => {
    const response = await app.inject({ method: "PUT", url: "/api/pair/photo", headers, payload: Buffer.from("not a photo") });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_PHOTO");
    expect(db.uploadedPhoto.create).not.toHaveBeenCalled();
  });

  it("stores a pair photo, returns a stable path, and serves its bytes", async () => {
    db.pair.findUnique.mockResolvedValue({ photoUrl: null });
    db.uploadedPhoto.create.mockResolvedValue({ id: "newphoto" });
    db.pair.update.mockResolvedValue({});
    const saved = await app.inject({ method: "PUT", url: "/api/pair/photo", headers, payload: jpeg });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ photoUrl: "/api/photos/newphoto" });
    expect(db.pair.update).toHaveBeenCalledWith({ where: { id: "pair" }, data: { photoUrl: "/api/photos/newphoto" } });

    db.uploadedPhoto.findFirst.mockResolvedValue({ data: db.uploadedPhoto.create.mock.calls[0][0].data.data });
    const loaded = await app.inject({ method: "GET", url: "/api/photos/newphoto", headers: { authorization: "test" } });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.headers["content-type"]).toContain("image/jpeg");
    expect(loaded.rawPayload).toEqual(db.uploadedPhoto.create.mock.calls[0][0].data.data);
  });

  it("does not attach a gift photo to an item outside the pair", async () => {
    db.wishlistItem.findFirst.mockResolvedValue(null);
    const response = await app.inject({ method: "PUT", url: "/api/wishlists/list/items/gift/photo", headers, payload: jpeg });
    expect(response.statusCode).toBe(404);
    expect(db.wishlistItem.findFirst).toHaveBeenCalledWith({
      where: { id: "gift", wishlistId: "list", wishlist: { is: { pairId: "pair" } } },
      select: { id: true, photoUrl: true },
    });
    expect(db.uploadedPhoto.create).not.toHaveBeenCalled();
  });
});
