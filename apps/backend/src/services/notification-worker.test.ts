import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  events: { findMany: vi.fn(), findUnique: vi.fn() },
  deliveries: { findMany: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  reminders: { findUnique: vi.fn(), createMany: vi.fn() },
  settings: { upsert: vi.fn() },
}));
vi.mock("../lib/prisma.js", () => ({ prisma: {
  event: db.events, notificationDelivery: db.deliveries,
  eventReminder: db.reminders, notificationSettings: db.settings,
  $transaction: (run: (tx: unknown) => unknown) => run({ eventReminder: db.reminders, notificationDelivery: db.deliveries }),
} }));
import { deliverQueuedNotifications, enqueueDueEventReminders } from "./notification-worker.js";

beforeEach(() => {
  vi.resetAllMocks();
  db.deliveries.updateMany.mockResolvedValue({ count: 1 });
  db.settings.upsert.mockResolvedValue({
    eventReminders: true, newTask: true, taskCompleted: false,
    newWishlistItem: true, growthStageChanged: true,
  });
});

describe("event reminder scheduler", () => {
  it("queues one reminder per recipient and only the owner for a personal event", async () => {
    const now = new Date("2026-10-19T08:00:00Z");
    const event = {
      id: "event", title: "Встреча", startsAt: new Date("2026-10-19T09:00:00Z"),
      recurrence: "NONE", recurrenceEnd: null, reminderOffsetMinutes: 60, isAllDay: false,
      ownerId: null, pair: { users: [{ id: "one" }, { id: "two" }] },
    };
    db.events.findMany.mockResolvedValueOnce([event]).mockResolvedValueOnce([{ ...event, ownerId: "one" }]);
    expect(await enqueueDueEventReminders(now)).toBe(2);
    const first = db.deliveries.createMany.mock.calls[0][0];
    expect(first.skipDuplicates).toBe(true);
    expect(first.data.map((row: { recipientId: string }) => row.recipientId)).toEqual(["one", "two"]);
    expect(first.data[0].dedupeKey).toContain("event:event:2026-10-19T09:00:00.000Z:one");
    expect(await enqueueDueEventReminders(now)).toBe(1);
    expect(db.deliveries.createMany.mock.calls[1][0].data).toHaveLength(1);
    expect(db.deliveries.createMany.mock.calls[1][0].data[0].recipientId).toBe("one");
  });
});

describe("notification delivery", () => {
  it("checks settings and marks an event occurrence sent for this recipient", async () => {
    const now = new Date();
    const occurrenceAt = new Date(+now + 59 * 60_000);
    const event = { id: "event", title: "Встреча", startsAt: occurrenceAt,
      recurrence: "NONE", recurrenceEnd: null, reminderOffsetMinutes: 60 };
    const delivery = { id: "delivery", kind: "EVENT_REMINDER", recipientId: "one", recipient: { telegramId: 123n },
      eventId: "event", occurrenceAt, text: "Напоминание", attempts: 0 };
    db.deliveries.findMany.mockResolvedValue([delivery]);
    db.events.findUnique.mockResolvedValue(event);
    db.reminders.findUnique.mockResolvedValue(null);
    const send = vi.fn().mockResolvedValue(undefined);
    expect(await deliverQueuedNotifications(send, now)).toBe(1);
    expect(send).toHaveBeenCalledWith("123", "Напоминание");
    expect(db.reminders.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      eventId: "event", occurrenceAt, recipientId: "one",
    })], skipDuplicates: true });
    expect(db.deliveries.update).toHaveBeenCalledWith({ where: { id: "delivery" }, data: expect.objectContaining({ processedAt: expect.any(Date), sentAt: expect.any(Date) }) });
  });

  it("skips disabled notifications without sending or retrying them", async () => {
    db.deliveries.findMany.mockResolvedValue([{ id: "disabled", kind: "TASK_COMPLETED", recipientId: "one",
      recipient: { telegramId: 123n }, eventId: null, occurrenceAt: null, attempts: 0 }]);
    const send = vi.fn();
    expect(await deliverQueuedNotifications(send)).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(db.deliveries.update).toHaveBeenCalledWith({ where: { id: "disabled" }, data: expect.objectContaining({
      processedAt: expect.any(Date), sentAt: null,
    }) });
  });

  it("retries a temporary Telegram error", async () => {
    db.deliveries.findMany.mockResolvedValue([{ id: "retry", kind: "NEW_TASK", recipientId: "one",
      recipient: { telegramId: 123n }, eventId: null, occurrenceAt: null, attempts: 0 }]);
    const send = vi.fn().mockRejectedValue(new Error("Telegram unavailable"));
    expect(await deliverQueuedNotifications(send)).toBe(0);
    expect(db.deliveries.update).toHaveBeenCalledWith({ where: { id: "retry" }, data: expect.objectContaining({
      processedAt: null, nextAttemptAt: expect.any(Date), lastError: "Telegram unavailable",
    }) });
  });
});
