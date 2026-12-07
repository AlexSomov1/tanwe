import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { getOrCreateNotificationSettings } from "../services/notifications.js";

const fields = z.object({
  eventReminders: z.boolean(),
  newTask: z.boolean(),
  taskCompleted: z.boolean(),
  newWishlistItem: z.boolean(),
  growthStageChanged: z.boolean(),
}).strict();

function publicSettings(settings: Awaited<ReturnType<typeof getOrCreateNotificationSettings>>) {
  const { eventReminders, newTask, taskCompleted, newWishlistItem, growthStageChanged } = settings;
  return { eventReminders, newTask, taskCompleted, newWishlistItem, growthStageChanged };
}

const notificationSettingsRoutes: FastifyPluginAsync = async fastify => {
  fastify.get("/api/notification-settings", { preHandler: fastify.authenticate }, async request => {
    const settings = await getOrCreateNotificationSettings(prisma, request.currentUser!.id);
    return { settings: publicSettings(settings) };
  });

  fastify.patch("/api/notification-settings", { preHandler: fastify.authenticate }, async request => {
    const body = fields.partial().refine(value => Object.keys(value).length > 0, "Выберите настройку").parse(request.body);
    const userId = request.currentUser!.id;
    await getOrCreateNotificationSettings(prisma, userId);
    const settings = await prisma.notificationSettings.update({ where: { userId }, data: body });
    return { settings: publicSettings(settings) };
  });
};

export default notificationSettingsRoutes;
