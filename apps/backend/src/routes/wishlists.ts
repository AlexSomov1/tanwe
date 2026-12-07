import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError, Errors } from "../lib/errors.js";
import { requirePairId } from "../lib/pair-access.js";
import { queuePairNotification } from "../services/notifications.js";
import { uploadedPhotoId } from "../lib/uploaded-photo.js";

const idParams = z.object({ wishlistId: z.string().min(1) });
const itemParams = idParams.extend({ itemId: z.string().min(1) });
const date = z.string().datetime({ offset: true }).transform(value => new Date(value));
const webUrl = z.string().url().max(2000).refine(value => /^https?:\/\//i.test(value), "Нужна ссылка http или https");
const wishlistFields = z.object({
  title: z.string().trim().min(1).max(120),
  occasionDate: date.nullable().optional(),
}).strict();
const itemFields = z.object({
  ownerId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  note: z.string().trim().max(2000).nullable().optional(),
  priceRub: z.number().int().min(0).max(100000000).nullable().optional(),
  url: webUrl.nullable().optional(),
  photoUrl: webUrl.nullable().optional(),
}).strict();

type Gift = {
  ownerId: string;
  reservedById: string | null;
  reservedAt: Date | null;
  [key: string]: unknown;
};
function visibleItem(item: Gift, viewerId: string) {
  const { reservedById, reservedAt: _reservedAt, updatedAt: _updatedAt, ...fields } = item;
  if (item.ownerId === viewerId) return fields;
  return { ...fields, reservation: { reserved: reservedById !== null, byMe: reservedById === viewerId } };
}
async function requireWishlist(wishlistId: string, pairId: string) {
  const wishlist = await prisma.wishlist.findFirst({ where: { id: wishlistId, pairId } });
  if (!wishlist) throw Errors.notFound("Виш-лист");
  return wishlist;
}
async function requireItem(wishlistId: string, itemId: string) {
  const item = await prisma.wishlistItem.findFirst({ where: { id: itemId, wishlistId } });
  if (!item) throw Errors.notFound("Подарок");
  return item;
}
async function assertOwnerInPair(ownerId: string, pairId: string) {
  const owner = await prisma.user.findFirst({ where: { id: ownerId, pairId }, select: { id: true } });
  if (!owner) throw new ApiError(400, "INVALID_GIFT_OWNER", "Получатель подарка должен состоять в вашей паре");
}

const wishlistsRoutes: FastifyPluginAsync = async fastify => {
  fastify.get("/api/wishlists", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const lists = await prisma.wishlist.findMany({ where: { pairId }, include: { items: true }, orderBy: { createdAt: "desc" } });
    return { wishlists: lists.map(({ items, ...list }) => ({
      ...list,
      itemCount: items.length,
      // Never include a reservation for an item intended for this viewer.
      visibleReservableCount: items.filter(item => item.ownerId !== user.id).length,
      visibleReservedCount: items.filter(item => item.ownerId !== user.id && item.reservedById !== null).length,
    })) };
  });
  fastify.post("/api/wishlists", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const body = wishlistFields.parse(request.body);
    const wishlist = await prisma.wishlist.create({ data: { ...body, pairId, createdById: user.id } });
    return reply.code(201).send({ wishlist });
  });
  fastify.get("/api/wishlists/:wishlistId", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId } = idParams.parse(request.params);
    const wishlist = await requireWishlist(wishlistId, pairId);
    const items = await prisma.wishlistItem.findMany({ where: { wishlistId }, orderBy: { createdAt: "desc" } });
    return {
      wishlist,
      items: items.map(item => visibleItem(item, user.id)),
      itemCount: items.length,
      visibleReservableCount: items.filter(item => item.ownerId !== user.id).length,
      visibleReservedCount: items.filter(item => item.ownerId !== user.id && item.reservedById !== null).length,
    };
  });
  fastify.patch("/api/wishlists/:wishlistId", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const { wishlistId } = idParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const body = wishlistFields.partial().parse(request.body);
    const wishlist = await prisma.wishlist.update({ where: { id: wishlistId, pairId }, data: body });
    return { wishlist };
  });
  fastify.delete("/api/wishlists/:wishlistId", { preHandler: fastify.authenticate }, async (request, reply) => {
    const pairId = requirePairId(request.currentUser!);
    const { wishlistId } = idParams.parse(request.params);
    const items = await prisma.wishlistItem.findMany({ where: { wishlistId, wishlist: { is: { pairId } } }, select: { photoUrl: true } });
    const photoIds = items.flatMap(item => { const id = uploadedPhotoId(item.photoUrl); return id ? [id] : []; });
    const deleted = await prisma.$transaction(async tx => {
      const result = await tx.wishlist.deleteMany({ where: { id: wishlistId, pairId } });
      if (result.count && photoIds.length) await tx.uploadedPhoto.deleteMany({ where: { pairId, id: { in: photoIds } } });
      return result;
    });
    if (!deleted.count) throw Errors.notFound("Виш-лист");
    return reply.code(204).send();
  });
  fastify.post("/api/wishlists/:wishlistId/items", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId } = idParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const body = itemFields.parse(request.body);
    await assertOwnerInPair(body.ownerId, pairId);
    const item = await prisma.$transaction(async tx => {
      const created = await tx.wishlistItem.create({ data: { ...body, wishlistId } });
      await queuePairNotification(tx, {
        pairId, kind: "NEW_WISHLIST_ITEM", dedupeKey: `wishlist-item:${created.id}`,
        text: `🎁 В виш-листе появилось желание: ${created.title}`,
        excludeUserId: user.id,
      });
      return created;
    });
    return reply.code(201).send({ item: visibleItem(item, user.id) });
  });
  fastify.get("/api/wishlists/:wishlistId/items/:itemId", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId, itemId } = itemParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const item = await requireItem(wishlistId, itemId);
    return { item: visibleItem(item, user.id) };
  });
  fastify.patch("/api/wishlists/:wishlistId/items/:itemId", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId, itemId } = itemParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const existing = await requireItem(wishlistId, itemId);
    const body = itemFields.partial().parse(request.body);
    if (body.ownerId && body.ownerId !== existing.ownerId)
      throw new ApiError(400, "GIFT_OWNER_IMMUTABLE", "Получателя подарка нельзя изменить после добавления");
    const item = await prisma.wishlistItem.update({ where: { id: itemId, wishlistId }, data: body });
    return { item: visibleItem(item, user.id) };
  });
  fastify.delete("/api/wishlists/:wishlistId/items/:itemId", { preHandler: fastify.authenticate }, async (request, reply) => {
    const pairId = requirePairId(request.currentUser!);
    const { wishlistId, itemId } = itemParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const item = await requireItem(wishlistId, itemId);
    const photoId = uploadedPhotoId(item.photoUrl);
    const deleted = await prisma.$transaction(async tx => {
      const result = await tx.wishlistItem.deleteMany({ where: { id: itemId, wishlistId } });
      if (result.count && photoId) await tx.uploadedPhoto.deleteMany({ where: { id: photoId, pairId } });
      return result;
    });
    if (!deleted.count) throw Errors.notFound("Подарок");
    return reply.code(204).send();
  });
  fastify.post("/api/wishlists/:wishlistId/items/:itemId/reservation", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId, itemId } = itemParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const item = await requireItem(wishlistId, itemId);
    if (item.ownerId === user.id) throw Errors.forbidden("Нельзя бронировать подарок для себя");
    const updated = await prisma.wishlistItem.updateMany({ where: { id: itemId, wishlistId, reservedById: null, ownerId: { not: user.id } }, data: { reservedById: user.id, reservedAt: new Date() } });
    if (!updated.count) throw new ApiError(409, "GIFT_RESERVED", "Подарок уже забронирован");
    return { reservation: { reserved: true, byMe: true } };
  });
  fastify.delete("/api/wishlists/:wishlistId/items/:itemId/reservation", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { wishlistId, itemId } = itemParams.parse(request.params);
    await requireWishlist(wishlistId, pairId);
    const item = await requireItem(wishlistId, itemId);
    if (item.ownerId === user.id) throw Errors.forbidden("Нельзя видеть или менять бронь своего подарка");
    const updated = await prisma.wishlistItem.updateMany({ where: { id: itemId, wishlistId, reservedById: user.id }, data: { reservedById: null, reservedAt: null } });
    if (!updated.count) throw new ApiError(409, "NOT_RESERVED_BY_YOU", "Ты не бронировал(а) этот подарок");
    return { reservation: { reserved: false, byMe: false } };
  });
};
export default wishlistsRoutes;
