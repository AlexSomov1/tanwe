import { prisma } from "../lib/prisma.js";
import { expandOccurrences } from "./recurrence.js";
import { getOrCreateNotificationSettings, notificationEnabled } from "./notifications.js";

const MINUTE = 60_000;
const MAX_OFFSET_MINUTES = 10_080;
const LATE_GRACE_MS = 5 * MINUTE;
const LOCK_MS = 2 * MINUTE;

export type NotificationSender = (telegramId: string, text: string) => Promise<unknown>;

function reminderText(title: string, occurrenceAt: Date, isAllDay: boolean) {
  const date = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric",
    ...(isAllDay ? {} : { hour: "2-digit", minute: "2-digit" }),
  }).format(occurrenceAt);
  return `🔔 Напоминание: ${title}\n${date} (МСК)`;
}

/** Queue reminders that have become due. EventReminder is written only after a successful send. */
export async function enqueueDueEventReminders(now = new Date()) {
  const from = new Date(+now - LATE_GRACE_MS);
  const horizon = new Date(+now + MAX_OFFSET_MINUTES * MINUTE);
  const events = await prisma.event.findMany({
    where: {
      reminderOffsetMinutes: { not: null },
      startsAt: { lte: horizon },
      OR: [{ recurrence: "NONE", startsAt: { gte: from } },
        { recurrence: { not: "NONE" }, OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: from } }] }],
    },
    include: { pair: { include: { users: { select: { id: true } } } } },
  });

  const data = events.flatMap(event => {
    const recipients = event.ownerId
      ? event.pair.users.filter(user => user.id === event.ownerId)
      : event.pair.users;
    return expandOccurrences(event, from, horizon).flatMap(occurrence => {
      const dueAt = +occurrence.occurrenceAt - event.reminderOffsetMinutes! * MINUTE;
      if (dueAt > +now || +occurrence.occurrenceAt + LATE_GRACE_MS < +now) return [];
      return recipients.map(user => ({
        kind: "EVENT_REMINDER" as const,
        dedupeKey: `event:${event.id}:${occurrence.occurrenceAt.toISOString()}:${user.id}`,
        recipientId: user.id,
        eventId: event.id,
        occurrenceAt: occurrence.occurrenceAt,
        text: reminderText(event.title, occurrence.occurrenceAt, event.isAllDay),
      }));
    });
  });
  if (data.length) await prisma.notificationDelivery.createMany({ data, skipDuplicates: true });
  return data.length;
}

async function finish(id: string, at: Date, sent: boolean) {
  await prisma.notificationDelivery.update({
    where: { id },
    data: { processedAt: at, sentAt: sent ? at : null, lockedUntil: null, lastError: null },
  });
}

async function eventStillScheduled(eventId: string, occurrenceAt: Date, now: Date) {
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || event.reminderOffsetMinutes === null) return false;
  if (+occurrenceAt + LATE_GRACE_MS < +now) return false;
  if (+occurrenceAt - event.reminderOffsetMinutes * MINUTE > +now) return false;
  return expandOccurrences(event, occurrenceAt, occurrenceAt).length > 0;
}

/** Claim each row before calling Telegram; retries transient failures with backoff. */
export async function deliverQueuedNotifications(send: NotificationSender, now = new Date(), limit = 30) {
  const pending = await prisma.notificationDelivery.findMany({
    where: {
      processedAt: null,
      nextAttemptAt: { lte: now },
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
    },
    include: { recipient: { select: { telegramId: true } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  for (const delivery of pending) {
    const claimed = await prisma.notificationDelivery.updateMany({
      where: { id: delivery.id, processedAt: null, nextAttemptAt: { lte: now },
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { lockedUntil: new Date(+now + LOCK_MS), attempts: { increment: 1 } },
    });
    if (!claimed.count) continue;

    try {
      const settings = await getOrCreateNotificationSettings(prisma, delivery.recipientId);
      if (!notificationEnabled(settings, delivery.kind)) {
        await finish(delivery.id, new Date(), false);
        continue;
      }
      if (delivery.eventId && delivery.occurrenceAt) {
        if (!(await eventStillScheduled(delivery.eventId, delivery.occurrenceAt, new Date()))) {
          await finish(delivery.id, new Date(), false);
          continue;
        }
        const alreadySent = await prisma.eventReminder.findUnique({ where: {
          eventId_occurrenceAt_recipientId: {
            eventId: delivery.eventId, occurrenceAt: delivery.occurrenceAt, recipientId: delivery.recipientId,
          },
        } });
        if (alreadySent) {
          await finish(delivery.id, new Date(), false);
          continue;
        }
      }

      await send(delivery.recipient.telegramId.toString(), delivery.text);
      const sentAt = new Date();
      await prisma.$transaction(async tx => {
        if (delivery.eventId && delivery.occurrenceAt) {
          await tx.eventReminder.createMany({ data: [{
            eventId: delivery.eventId, occurrenceAt: delivery.occurrenceAt,
            recipientId: delivery.recipientId, sentAt,
          }], skipDuplicates: true });
        }
        await tx.notificationDelivery.update({ where: { id: delivery.id }, data: {
          processedAt: sentAt, sentAt, lockedUntil: null, lastError: null,
        } });
      });
      sent++;
    } catch (error) {
      const telegramCode = (error as { error_code?: unknown })?.error_code;
      const permanent = telegramCode === 400 || telegramCode === 403;
      const retryAfter = (error as { parameters?: { retry_after?: number } })?.parameters?.retry_after;
      const delay = retryAfter ? retryAfter * 1000 : Math.min(60 * MINUTE, 30_000 * 2 ** Math.min(delivery.attempts, 7));
      await prisma.notificationDelivery.update({ where: { id: delivery.id }, data: {
        lockedUntil: null,
        processedAt: permanent ? new Date() : null,
        nextAttemptAt: new Date(Date.now() + delay),
        lastError: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
      } });
      console.error("Notification delivery failed:", delivery.id, error);
    }
  }
  return sent;
}
