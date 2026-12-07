import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Errors } from "../lib/errors.js";
import { requirePairId } from "../lib/pair-access.js";
import { uploadedPhotoId } from "../lib/uploaded-photo.js";
import { sanitizeJpeg } from "../lib/jpeg.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const photoParams = z.object({ photoId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/) });
const giftParams = z.object({ wishlistId: z.string().min(1), itemId: z.string().min(1) });

function photoUrl(id: string) { return `/api/photos/${id}`; }

async function requireGift(pairId: string, wishlistId: string, itemId: string) {
  const item = await prisma.wishlistItem.findFirst({
    where: { id: itemId, wishlistId, wishlist: { is: { pairId } } },
    select: { id: true, photoUrl: true },
  });
  if (!item) throw Errors.notFound("Подарок");
  return item;
}

const photoRoutes: FastifyPluginAsync = async fastify => {
  // The browser sends a processed JPEG directly, without a multipart wrapper.
  fastify.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: MAX_PHOTO_BYTES }, (_request, body, done) => done(null, body));

  fastify.get("/api/photos/:photoId", { preHandler: fastify.authenticate }, async (request, reply) => {
    const pairId = requirePairId(request.currentUser!);
    const { photoId } = photoParams.parse(request.params);
    const photo = await prisma.uploadedPhoto.findFirst({ where: { id: photoId, pairId }, select: { data: true } });
    if (!photo) throw Errors.notFound("Фото");
    return reply.header("Content-Type", "image/jpeg")
      .header("Cache-Control", "private, max-age=31536000, immutable")
      .header("X-Content-Type-Options", "nosniff")
      .send(photo.data);
  });

  fastify.put("/api/pair/photo", { preHandler: fastify.authenticate, bodyLimit: MAX_PHOTO_BYTES }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const data = sanitizeJpeg(request.body);
    const nextUrl = await prisma.$transaction(async tx => {
      const pair = await tx.pair.findUnique({ where: { id: pairId }, select: { photoUrl: true } });
      if (!pair) throw Errors.noPair();
      const photo = await tx.uploadedPhoto.create({ data: { pairId, data }, select: { id: true } });
      await tx.pair.update({ where: { id: pairId }, data: { photoUrl: photoUrl(photo.id) } });
      const oldId = uploadedPhotoId(pair.photoUrl);
      if (oldId) await tx.uploadedPhoto.deleteMany({ where: { id: oldId, pairId } });
      return photoUrl(photo.id);
    });
    return { photoUrl: nextUrl };
  });

  fastify.delete("/api/pair/photo", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    await prisma.$transaction(async tx => {
      const pair = await tx.pair.findUnique({ where: { id: pairId }, select: { photoUrl: true } });
      if (!pair) throw Errors.noPair();
      await tx.pair.update({ where: { id: pairId }, data: { photoUrl: null } });
      const oldId = uploadedPhotoId(pair.photoUrl);
      if (oldId) await tx.uploadedPhoto.deleteMany({ where: { id: oldId, pairId } });
    });
    return { photoUrl: null };
  });

  fastify.put("/api/wishlists/:wishlistId/items/:itemId/photo", { preHandler: fastify.authenticate, bodyLimit: MAX_PHOTO_BYTES }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const { wishlistId, itemId } = giftParams.parse(request.params);
    const data = sanitizeJpeg(request.body);
    const item = await requireGift(pairId, wishlistId, itemId);
    const nextUrl = await prisma.$transaction(async tx => {
      const photo = await tx.uploadedPhoto.create({ data: { pairId, data }, select: { id: true } });
      await tx.wishlistItem.update({ where: { id: item.id }, data: { photoUrl: photoUrl(photo.id) } });
      const oldId = uploadedPhotoId(item.photoUrl);
      if (oldId) await tx.uploadedPhoto.deleteMany({ where: { id: oldId, pairId } });
      return photoUrl(photo.id);
    });
    return { photoUrl: nextUrl };
  });

  fastify.delete("/api/wishlists/:wishlistId/items/:itemId/photo", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const { wishlistId, itemId } = giftParams.parse(request.params);
    const item = await requireGift(pairId, wishlistId, itemId);
    await prisma.$transaction(async tx => {
      await tx.wishlistItem.update({ where: { id: item.id }, data: { photoUrl: null } });
      const oldId = uploadedPhotoId(item.photoUrl);
      if (oldId) await tx.uploadedPhoto.deleteMany({ where: { id: oldId, pairId } });
    });
    return { photoUrl: null };
  });
};

export default photoRoutes;
