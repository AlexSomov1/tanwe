import type { FastifyPluginAsync } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError, Errors } from "../lib/errors.js";
import { assertPairAccess, requirePairId } from "../lib/pair-access.js";

const nameSchema = z.object({ name: z.string().trim().min(1, "Название не может быть пустым").max(40) }).strict();

function throwCategoryConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ApiError(409, "TASK_CATEGORY_EXISTS", "Такой раздел уже есть");
  }
  throw error;
}

const taskCategoriesRoutes: FastifyPluginAsync = async fastify => {
  fastify.get("/api/task-categories", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const categories = await prisma.taskCategory.findMany({ where: { pairId }, orderBy: { createdAt: "asc" } });
    return { categories };
  });

  fastify.post("/api/task-categories", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    const { name } = nameSchema.parse(request.body);
    try {
      const category = await prisma.taskCategory.create({ data: { pairId, name } });
      return { category };
    } catch (error) {
      throwCategoryConflict(error);
    }
  });

  fastify.patch("/api/task-categories/:id", { preHandler: fastify.authenticate }, async request => {
    const user = request.currentUser!;
    const { id } = request.params as { id: string };
    const { name } = nameSchema.parse(request.body);
    const existing = await prisma.taskCategory.findUnique({ where: { id }, select: { pairId: true } });
    if (!existing) throw Errors.notFound("Раздел");
    assertPairAccess(user, existing.pairId, "Раздел");
    try {
      const category = await prisma.taskCategory.update({ where: { id }, data: { name } });
      return { category };
    } catch (error) {
      throwCategoryConflict(error);
    }
  });

  fastify.delete("/api/task-categories/:id", { preHandler: fastify.authenticate }, async (request, reply) => {
    const user = request.currentUser!;
    const { id } = request.params as { id: string };
    const existing = await prisma.taskCategory.findUnique({ where: { id }, select: { pairId: true } });
    if (!existing) throw Errors.notFound("Раздел");
    assertPairAccess(user, existing.pairId, "Раздел");
    await prisma.taskCategory.delete({ where: { id } });
    return reply.code(204).send();
  });
};

export default taskCategoriesRoutes;
