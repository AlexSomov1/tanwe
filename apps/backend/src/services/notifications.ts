import type { NotificationKind, NotificationSettings, Prisma } from "@prisma/client";
import { getPairGrowth } from "./growth-stats.js";

type SettingsField = "eventReminders" | "newTask" | "taskCompleted" | "newWishlistItem" | "growthStageChanged";

export const settingForKind: Record<NotificationKind, SettingsField> = {
  EVENT_REMINDER: "eventReminders",
  NEW_TASK: "newTask",
  TASK_COMPLETED: "taskCompleted",
  NEW_WISHLIST_ITEM: "newWishlistItem",
  GROWTH_STAGE_CHANGED: "growthStageChanged",
};

export function notificationEnabled(settings: NotificationSettings, kind: NotificationKind): boolean {
  return settings[settingForKind[kind]];
}

export async function getOrCreateNotificationSettings(db: Pick<Prisma.TransactionClient, "notificationSettings">, userId: string) {
  // Prisma schema defaults are the sole source of truth for new users.
  return db.notificationSettings.upsert({ where: { userId }, create: { userId }, update: {} });
}

type QueuePairOptions = {
  pairId: string;
  kind: NotificationKind;
  dedupeKey: string;
  text: string;
  excludeUserId?: string;
  recipientIds?: string[];
};

export async function queuePairNotification(tx: Prisma.TransactionClient, options: QueuePairOptions) {
  const users = await tx.user.findMany({ where: { pairId: options.pairId }, select: { id: true } });
  const recipients = users.filter(user => user.id !== options.excludeUserId &&
    (!options.recipientIds || options.recipientIds.includes(user.id)));
  if (!recipients.length) return;
  await tx.notificationDelivery.createMany({
    data: recipients.map(user => ({
      recipientId: user.id,
      kind: options.kind,
      dedupeKey: `${options.dedupeKey}:${user.id}`,
      text: options.text,
    })),
    skipDuplicates: true,
  });
}

export async function currentGrowthStage(tx: Prisma.TransactionClient, pairId: string) {
  return (await getPairGrowth(pairId, new Date(), tx)).growth.rawStage;
}

export async function queueGrowthStageChange(tx: Prisma.TransactionClient, pairId: string, previousStage: number) {
  const stage = await currentGrowthStage(tx, pairId);
  if (stage <= previousStage) return;
  const pair = await tx.pair.findUniqueOrThrow({ where: { id: pairId }, select: { plantName: true } });
  await queuePairNotification(tx, {
    pairId,
    kind: "GROWTH_STAGE_CHANGED",
    dedupeKey: `growth:${pairId}:${stage}`,
    text: `🌱 ${pair.plantName} вырос! Теперь у вас стадия ${stage + 1} из 5.`,
  });
}
