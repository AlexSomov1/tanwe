import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { TaskStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { ApiError, Errors } from "../lib/errors.js";
import { requirePairId, assertPairAccess } from "../lib/pair-access.js";
import { currentGrowthStage, queueGrowthStageChange, queuePairNotification } from "../services/notifications.js";

const TASK_SELECT = {
  id: true,
  title: true,
  note: true,
  status: true,
  dueAt: true,
  categoryId: true,
  assignedToId: true,
  startedFree: true,
  createdById: true,
  completedById: true,
  completedAt: true,
  pairId: true,
  createdAt: true,
  updatedAt: true,
} as const;

const listQuerySchema = z.object({
  scope: z.enum(["shared", "mine"]).default("shared"),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Название не может быть пустым").max(200),
  note: z.string().trim().max(2000).nullable().optional(),
  assignedToId: z.string().nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  categoryId: z.string().nullable().optional(),
});

const patchTaskSchema = z.object({
  title: z.string().trim().min(1, "Название не может быть пустым").max(200).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  assignedToId: z.string().nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  status: z.nativeEnum(TaskStatus).optional(),
});

/** Throws if assignedToId is set but isn't a member of the given pair. */
async function assertAssigneeInPair(assignedToId: string | null | undefined, pairId: string) {
  if (!assignedToId) return;
  const assignee = await prisma.user.findUnique({ where: { id: assignedToId }, select: { pairId: true } });
  if (!assignee || assignee.pairId !== pairId) {
    throw new ApiError(400, "INVALID_ASSIGNEE", "Этого пользователя нет в вашей паре");
  }
}

async function assertCategoryInPair(categoryId: string | null | undefined, pairId: string) {
  if (!categoryId) return;
  const category = await prisma.taskCategory.findUnique({ where: { id: categoryId }, select: { pairId: true } });
  if (!category || category.pairId !== pairId) {
    throw new ApiError(400, "INVALID_TASK_CATEGORY", "Такого раздела задач нет в вашей паре");
  }
}

const tasksRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/api/tasks", { preHandler: fastify.authenticate }, async (request) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { scope } = listQuerySchema.parse(request.query);

    const tasks = await prisma.task.findMany({
      where: scope === "mine" ? { pairId, assignedToId: user.id } : { pairId },
      select: TASK_SELECT,
      // Soonest due date first; Postgres puts NULLs last on an ASC sort, so
      // undated tasks fall to the end ordered by when they were created.
      orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
    });

    return { tasks };
  });

  fastify.post("/api/tasks", { preHandler: fastify.authenticate }, async (request) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const body = createTaskSchema.parse(request.body);

    await assertAssigneeInPair(body.assignedToId, pairId);
    await assertCategoryInPair(body.categoryId, pairId);

    const task = await prisma.$transaction(async tx => {
      const previousStage = await currentGrowthStage(tx, pairId);
      const created = await tx.task.create({
        data: {
          pairId,
          title: body.title,
          note: body.note,
          assignedToId: body.assignedToId ?? null,
          startedFree: !body.assignedToId,
          dueAt: body.dueAt,
          categoryId: body.categoryId ?? null,
          createdById: user.id,
        },
        select: TASK_SELECT,
      });
      await tx.growthActivity.create({ data: {
        pairId, actorId: user.id, kind: "TASK_CREATED", sourceId: created.id, occurredAt: created.createdAt,
      } });
      await queuePairNotification(tx, {
        pairId, kind: "NEW_TASK", dedupeKey: `task-created:${created.id}`,
        text: `📝 Новая задача: ${created.title}`,
        excludeUserId: user.id,
        recipientIds: created.assignedToId ? [created.assignedToId] : undefined,
      });
      await queueGrowthStageChange(tx, pairId, previousStage);
      return created;
    });

    return { task };
  });

  fastify.patch("/api/tasks/:id", { preHandler: fastify.authenticate }, async (request) => {
    const user = request.currentUser!;
    const pairId = requirePairId(user);
    const { id } = request.params as { id: string };
    const body = patchTaskSchema.parse(request.body);

    const existing = await prisma.task.findUnique({
      where: { id },
      select: { pairId: true, status: true, assignedToId: true, startedFree: true },
    });
    if (!existing) throw Errors.notFound("Задача");
    assertPairAccess(user, existing.pairId, "Задача");

    // A free task can be claimed by anyone; once it's someone's, only that
    // person moves it — checked against who it's assigned to *now*, not
    // whatever assignedToId this same request might also be trying to set,
    // so a status change can't be smuggled in behind a reassignment.
    if (body.status !== undefined && existing.assignedToId && existing.assignedToId !== user.id) {
      throw Errors.forbidden("Статус может менять только тот, на кого назначена задача");
    }

    if ("assignedToId" in body) {
      // A task created for a specific person (startedFree: false) is stuck
      // with that person — it was never a shared pickup, so it can't be
      // given up or handed to the other partner, only a still-free task
      // (or one that started free and is being reclaimed) can change hands.
      if (!existing.startedFree && body.assignedToId !== existing.assignedToId) {
        throw new ApiError(
          400,
          "TASK_NOT_TRANSFERABLE",
          "Эта задача создана для конкретного человека — её нельзя передать"
        );
      }
      if (existing.assignedToId && existing.assignedToId !== user.id &&
          body.assignedToId !== existing.assignedToId) {
        throw Errors.forbidden("Назначение может менять только исполнитель задачи");
      }
      await assertAssigneeInPair(body.assignedToId, pairId);
    }
    if ("categoryId" in body) await assertCategoryInPair(body.categoryId, pairId);

    // Server owns completedAt/completedById — never trust the client for these.
    const uncompleting = body.status !== undefined && body.status !== TaskStatus.DONE && existing.status === TaskStatus.DONE;
    const completionFields =
      body.status === undefined
        ? {}
        : body.status === TaskStatus.DONE && existing.status !== TaskStatus.DONE
          ? { completedAt: new Date(), completedById: user.id }
          : uncompleting
            ? { completedAt: null, completedById: null }
            : {};

    // Undoing a task that started free hands it back to the pair — it was
    // never really "someone's" task, so it shouldn't stay claimed forever
    // just because whoever finished it changed their mind.
    const releaseFields =
      uncompleting && existing.startedFree && !("assignedToId" in body) ? { assignedToId: null } : {};

    const firstCompletion = body.status === TaskStatus.DONE && existing.status !== TaskStatus.DONE;
    const data = { ...body, ...completionFields, ...releaseFields };
    const task = await prisma.$transaction(async tx => {
      const previousStage = firstCompletion ? await currentGrowthStage(tx, pairId) : null;
      // The read above is for validation and transition fields. Keep its
      // security-relevant values in the UPDATE predicate so another request
      // cannot claim or complete the task between that read and this write.
      const changed = await tx.task.updateMany({
        where: {
          id,
          pairId,
          status: existing.status,
          assignedToId: existing.assignedToId,
          startedFree: existing.startedFree,
        },
        data,
      });
      if (!changed.count) {
        throw new ApiError(409, "TASK_CHANGED", "Задача изменилась. Обнови список и попробуй снова");
      }
      const updated = await tx.task.findUniqueOrThrow({ where: { id }, select: TASK_SELECT });
      if (firstCompletion) {
        const milestone = await tx.growthActivity.createMany({ data: [{
          pairId, actorId: user.id, kind: "TASK_COMPLETED", sourceId: id, occurredAt: updated.completedAt!,
        }], skipDuplicates: true });
        await queuePairNotification(tx, {
          pairId, kind: "TASK_COMPLETED", dedupeKey: `task-completed:${id}:${updated.completedAt!.toISOString()}`,
          text: `✅ ${user.displayName ?? user.firstName} выполнил(а) задачу: ${updated.title}`,
          excludeUserId: user.id,
        });
        if (milestone?.count) await queueGrowthStageChange(tx, pairId, previousStage!);
      }
      return updated;
    });

    return { task };
  });

  fastify.delete("/api/tasks/:id", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const { id } = request.params as { id: string };

    const existing = await prisma.task.findUnique({ where: { id }, select: { pairId: true } });
    if (!existing) throw Errors.notFound("Задача");
    assertPairAccess(user, existing.pairId, "Задача");

    await prisma.task.delete({ where: { id } });
    return reply.code(204).send();
  });
};

export default tasksRoutes;
