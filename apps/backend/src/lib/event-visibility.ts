import type { Prisma } from "@prisma/client";

/** The owner always sees their own personal events; shared events stay visible to both. */
export function eventVisibilityWhere(userId: string): Prisma.EventWhereInput {
  return { OR: [
    { ownerId: null },
    { ownerId: userId },
    { owner: { is: { hidePersonalEvents: false } } },
  ] };
}
