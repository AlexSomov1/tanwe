import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requirePairId } from "../lib/pair-access.js";
import { buildInviteLink, createPairForUser, joinPairByInviteCode } from "../services/pair.js";
import { growthDayKey } from "../services/growth-stats.js";
import { ApiError } from "../lib/errors.js";

const joinPairSchema = z.object({
  inviteCode: z.string().trim().min(1, "Введи код приглашения").toUpperCase(),
});
const pairSettingsSchema = z.object({
  plantName: z.string().trim().min(1, "Назови росток").max(32).optional(),
  anniversaryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Некорректная дата").nullable().optional(),
  photoUrl: z.string().url("Некорректная ссылка").max(2000).refine(url => url.startsWith("https://"), "Нужна ссылка HTTPS").nullable().optional(),
  femaleUserId: z.string().nullable().optional(),
}).strict().refine(value => Object.keys(value).length > 0, "Нет изменений");

/**
 * POST /api/pair and POST /api/pair/join back the Invite screen: the first
 * partner to open the app creates a pair and shares its invite link, the
 * second either follows that link into the bot (which joins them directly)
 * or, if the app is open before the bot, pastes the code here.
 */
const pairRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/api/pair", { preHandler: fastify.authenticate }, async (request) => {
    const pair = await createPairForUser(request.currentUser!);
    return { pair };
  });

  fastify.post("/api/pair/join", { preHandler: fastify.authenticate }, async (request) => {
    const { inviteCode } = joinPairSchema.parse(request.body);
    const pair = await joinPairByInviteCode(request.currentUser!, inviteCode);
    return { pair };
  });

  fastify.patch("/api/pair", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const body = pairSettingsSchema.parse(request.body);
    const anniversaryDate = body.anniversaryDate === undefined ? undefined :
      body.anniversaryDate === null ? null : new Date(`${body.anniversaryDate}T12:00:00+03:00`);
    if (anniversaryDate && (
      !Number.isFinite(+anniversaryDate) || growthDayKey(anniversaryDate) !== body.anniversaryDate ||
      body.anniversaryDate! > growthDayKey(new Date())
    )) throw new ApiError(400, "INVALID_ANNIVERSARY_DATE", "Выбери прошедшую дату годовщины");
    if (body.femaleUserId) {
      const member = await prisma.user.findUnique({ where: { id: body.femaleUserId }, select: { pairId: true } });
      if (!member || member.pairId !== pairId) throw new ApiError(400, "INVALID_PAIR_MEMBER", "Выбери участницу вашей пары");
    }
    const pair = await prisma.pair.update({
      where: { id: pairId },
      data: { plantName: body.plantName, photoUrl: body.photoUrl, anniversaryDate, femaleUserId: body.femaleUserId },
      include: { users: { select: { id: true, firstName: true, lastName: true, username: true, photoUrl: true, displayName: true } } },
    });
    return { pair: { ...pair, inviteLink: buildInviteLink(pair.inviteCode) } };
  });
};

export default pairRoutes;
