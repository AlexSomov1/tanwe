import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { queuePairNotification } from "./notifications.js";

describe("notification recipient selection", () => {
  it("queues only the intended partner and uses a recipient-specific dedupe key", async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: "actor" }, { id: "partner" }]);
    const createMany = vi.fn();
    const tx = { user: { findMany }, notificationDelivery: { createMany } } as unknown as Prisma.TransactionClient;
    await queuePairNotification(tx, {
      pairId: "pair", kind: "NEW_TASK", dedupeKey: "task-created:task",
      text: "Новая задача", excludeUserId: "actor", recipientIds: ["partner"],
    });
    expect(findMany).toHaveBeenCalledWith({ where: { pairId: "pair" }, select: { id: true } });
    expect(createMany).toHaveBeenCalledWith({ data: [{
      recipientId: "partner", kind: "NEW_TASK", dedupeKey: "task-created:task:partner", text: "Новая задача",
    }], skipDuplicates: true });
  });

  it("does not queue a notification to its own actor", async () => {
    const createMany = vi.fn();
    const tx = { user: { findMany: vi.fn().mockResolvedValue([{ id: "actor" }, { id: "partner" }]) },
      notificationDelivery: { createMany } } as unknown as Prisma.TransactionClient;
    await queuePairNotification(tx, {
      pairId: "pair", kind: "NEW_TASK", dedupeKey: "task-created:task",
      text: "Новая задача", excludeUserId: "actor", recipientIds: ["actor"],
    });
    expect(createMany).not.toHaveBeenCalled();
  });
});
