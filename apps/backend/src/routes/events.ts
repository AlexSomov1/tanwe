import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError, Errors } from "../lib/errors.js";
import { requirePairId } from "../lib/pair-access.js";
import { expandOccurrences, validateRange } from "../services/recurrence.js";
import { currentGrowthStage, queueGrowthStageChange } from "../services/notifications.js";
import { eventVisibilityWhere } from "../lib/event-visibility.js";

const date = z.string().datetime({ offset: true }).transform(value => new Date(value));
const fields = z.object({
  title: z.string().trim().min(1, "Введите название").max(200),
  note: z.string().trim().max(2000).nullable().optional(),
  startsAt: date,
  isAllDay: z.boolean().optional(),
  recurrence: z.enum(["NONE", "WEEKLY", "MONTHLY", "YEARLY"]).optional(),
  recurrenceEnd: date.nullable().optional(),
  reminderOffsetMinutes: z.number().int().min(0).max(10080).nullable().optional(),
  ownerId: z.string().min(1).nullable().optional(),
  color: z.enum(["GREEN", "FOREST", "BLUE", "VIOLET", "AMBER", "ROSE"]).nullable().optional(),
}).strict();
function checkEnd(event: { startsAt: Date; recurrenceEnd?: Date | null }) {
  if (event.recurrenceEnd && event.recurrenceEnd < event.startsAt)
    throw new ApiError(400, "INVALID_RECURRENCE_END", "Конец повторения не может быть раньше события");
}
function moscowDay(date: Date) {
  return new Date(+date + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
async function checkOwnerInPair(ownerId: string | null | undefined, pairId: string) {
  if (ownerId == null) return;
  const owner = await prisma.user.findFirst({ where: { id: ownerId, pairId }, select: { id: true } });
  if (!owner) throw new ApiError(400, "INVALID_EVENT_OWNER", "Участник события должен состоять в вашей паре");
}
const eventsRoutes: FastifyPluginAsync = async fastify => {
  fastify.get("/api/events", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { from, to } = z.object({ from: date, to: date }).parse(request.query);
    validateRange(from, to);
    const events = await prisma.event.findMany({ where: { pairId, startsAt: { lte: to }, AND: [
      eventVisibilityWhere(user.id),
      { OR: [
        { recurrence: "NONE", startsAt: { gte: from } },
        { recurrence: { not: "NONE" }, OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: from } }] },
      ] },
    ] } });
    return { events: events.flatMap(event => expandOccurrences(event, from, to)).sort((a, b) => +a.occurrenceAt - +b.occurrenceAt), timeZone: "Europe/Moscow" };
  });
  fastify.post("/api/events", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const body = fields.parse(request.body);
    checkEnd(body);
    if (moscowDay(body.startsAt) < moscowDay(new Date()))
      throw new ApiError(400, "EVENT_DATE_IN_PAST", "Нельзя создать событие на прошедшую дату");
    await checkOwnerInPair(body.ownerId, pairId);
    const event = await prisma.$transaction(async tx => {
      const previousStage = body.ownerId == null ? await currentGrowthStage(tx, pairId) : null;
      const created = await tx.event.create({ data: { ...body, pairId, createdById: user.id } });
      if (body.ownerId == null) {
        await tx.growthActivity.create({ data: {
          pairId, actorId: user.id, kind: "SHARED_EVENT_CREATED", sourceId: created.id, occurredAt: created.createdAt,
        } });
        await queueGrowthStageChange(tx, pairId, previousStage!);
      }
      return created;
    });
    return reply.code(201).send({ event });
  });
  fastify.patch("/api/events/:id", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = fields.partial().parse(request.body);
    const existing = await prisma.event.findFirst({ where: { id, pairId, ...eventVisibilityWhere(user.id) } });
    if (!existing) throw Errors.notFound("Событие");
    if (existing.createdById !== user.id) throw Errors.forbidden("Изменять событие может только его создатель");
    checkEnd({ ...existing, ...body });
    await checkOwnerInPair(body.ownerId, pairId);
    const event = await prisma.$transaction(async tx => {
      const updated = await tx.event.update({ where: { id, pairId, createdById: user.id }, data: body });
      await tx.notificationDelivery.deleteMany({ where: { eventId: id, processedAt: null } });
      return updated;
    });
    return { event };
  });
  fastify.delete("/api/events/:id", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const existing = await prisma.event.findFirst({ where: { id, pairId, ...eventVisibilityWhere(user.id) } });
    if (!existing) throw Errors.notFound("Событие");
    if (existing.createdById !== user.id) throw Errors.forbidden("Удалять событие может только его создатель");
    const deleted = await prisma.event.deleteMany({ where: { id, pairId, createdById: user.id } });
    if (!deleted.count) throw Errors.notFound("Событие");
    return reply.code(204).send();
  });
};
export default eventsRoutes;
