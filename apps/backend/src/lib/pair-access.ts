import type { User } from "@prisma/client";
import { ApiError, Errors } from "./errors.js";

/**
 * Returns the current user's pairId, or throws 409 NO_PAIR.
 * Call this before touching any pair-scoped table (events, tasks,
 * wishlists) so an unpaired user gets a clear error instead of an empty
 * list or a Prisma error.
 */
export function requirePairId(user: User): string {
  if (!user.pairId) {
    throw Errors.noPair();
  }
  return user.pairId;
}

/**
 * Asserts that a resource's own `pairId` matches the current user's pair.
 * Every route that loads a single event/task/wishlist/item by id must call
 * this before returning or mutating it — otherwise any authenticated user
 * could read or edit another pair's data just by guessing a cuid.
 *
 * Throws 404 (not 403) so the response doesn't confirm the resource exists
 * in someone else's pair.
 */
export function assertPairAccess(user: User, resourcePairId: string, what: string): void {
  if (!user.pairId || resourcePairId !== user.pairId) {
    throw new ApiError(404, "NOT_FOUND", `${what} не найден(о)`);
  }
}
