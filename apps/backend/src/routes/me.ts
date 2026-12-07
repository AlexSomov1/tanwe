import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { buildInviteLink } from "../services/pair.js";
import { growthDayKey } from "../services/growth-stats.js";
import { currentGrowthStage, queueGrowthStageChange } from "../services/notifications.js";

const patchMeSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Имя не может быть пустым")
    .max(32, "Слишком длинное имя")
    .optional(),
  hidePersonalEvents: z.boolean().optional(),
});

/**
 * GET /api/me
 *
 * The frontend calls this on launch (and after mutations) with
 * `Authorization: tma <initData>`. The `authenticate` preHandler validates
 * the signature and upserts the Telegram user; here we attach their pair
 * (if any) and the two flags the router uses to decide which screen to
 * land on: needsName (→ /name) and needsPair (→ /invite).
 */
const meRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/api/me",
    { preHandler: fastify.authenticate },
    async (request) => {
      const user = request.currentUser!;

      const pairRow = user.pairId
        ? await prisma.pair.findUnique({
            where: { id: user.pairId },
            include: {
              users: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  username: true,
                  photoUrl: true,
                  displayName: true,
                },
              },
            },
          })
        : null;
      const pair = pairRow ? { ...pairRow, inviteLink: buildInviteLink(pairRow.inviteCode) } : null;

      // GET /me is called when the Mini App opens. A unique milestone per
      // partner and Moscow day records visits without inflating the streak
      // from later polling or profile refreshes on the same day.
      if (pairRow && pairRow.users.length >= 2) {
        const now = new Date();
        await prisma.$transaction(async tx => {
          const previousStage = await currentGrowthStage(tx, pairRow.id);
          const added = await tx.growthActivity.createMany({ data: [{
            pairId: pairRow.id,
            actorId: user.id,
            kind: "APP_VISIT",
            sourceId: `${pairRow.id}:${user.id}:${growthDayKey(now)}`,
            occurredAt: now,
          }], skipDuplicates: true });
          if (added.count) await queueGrowthStageChange(tx, pairRow.id, previousStage);
        });
      }

      return {
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          username: user.username,
          photoUrl: user.photoUrl,
          displayName: user.displayName,
          hidePersonalEvents: user.hidePersonalEvents,
        },
        pair,
        needsName: !user.displayName,
        // Not just "no pair" — a solo user who has created a pair and is
        // waiting for their partner to join is still on /invite, not /home.
        needsPair: !pairRow || pairRow.users.length < 2,
      };
    }
  );

  fastify.patch(
    "/api/me",
    { preHandler: fastify.authenticate },
    async (request) => {
      const body = patchMeSchema.parse(request.body);
      const user = request.currentUser!;

      const updated = await prisma.user.update({
        where: { id: user.id },
        data: body,
      });

      return {
        user: {
          id: updated.id,
          firstName: updated.firstName,
          lastName: updated.lastName,
          username: updated.username,
          photoUrl: updated.photoUrl,
          displayName: updated.displayName,
          hidePersonalEvents: updated.hidePersonalEvents,
        },
      };
    }
  );
};

export default meRoutes;
