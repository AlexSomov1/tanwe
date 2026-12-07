import { customAlphabet } from "nanoid";
import type { Prisma, User } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/errors.js";
import { env } from "../lib/env.js";

// Excludes visually ambiguous characters (0/O, 1/I) since this code is read
// off a screen and typed by hand as a fallback to the t.me deep link.
const generateCode = customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 7);

const PAIR_USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  username: true,
  photoUrl: true,
  displayName: true,
} as const;

const PAIR_INCLUDE = { users: { select: PAIR_USER_SELECT } } as const;

type PairWithUsers = Prisma.PairGetPayload<{ include: typeof PAIR_INCLUDE }>;

export function buildInviteLink(inviteCode: string): string {
  return `https://t.me/${env.TELEGRAM_BOT_USERNAME}?start=${inviteCode}`;
}

function serializePair(pair: PairWithUsers) {
  return { ...pair, inviteLink: buildInviteLink(pair.inviteCode) };
}

async function generateUniqueInviteCode(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateCode();
    const existing = await tx.pair.findUnique({ where: { inviteCode: code }, select: { id: true } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique invite code after 10 attempts");
}

async function assertUserUnpaired(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  // Serialize all pairing actions for this user, including requests from the
  // bot and API. The caller's User object may already be stale by this point.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
  const current = await tx.user.findUnique({ where: { id: userId }, select: { pairId: true } });
  if (!current || current.pairId) {
    throw new ApiError(409, "ALREADY_PAIRED", "Вы уже состоите в паре");
  }
}

/**
 * Creates a brand-new pair with `user` as its sole member. Used both by
 * POST /api/pair (frontend Invite screen) and, once a user opens the bot
 * with no start payload, the bot's /start handler.
 */
export async function createPairForUser(user: User) {
  const pair = await prisma.$transaction(async tx => {
    await assertUserUnpaired(tx, user.id);
    const inviteCode = await generateUniqueInviteCode(tx);
    return tx.pair.create({
      data: { inviteCode, users: { connect: { id: user.id } } },
      include: PAIR_INCLUDE,
    });
  }, {
    timeout: 10_000,
  });

  return serializePair(pair);
}

/**
 * Adds `user` to the pair identified by `inviteCode`. Shared by
 * POST /api/pair/join and the bot's /start <code> handler — same rules
 * regardless of which surface the join comes through.
 */
export async function joinPairByInviteCode(user: User, inviteCode: string) {
  const updated = await prisma.$transaction(async tx => {
    await assertUserUnpaired(tx, user.id);

    // Lock the pair before counting members. A concurrent join must wait and
    // then see the newly committed second member under READ COMMITTED.
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM pairs WHERE invite_code = ${inviteCode} FOR UPDATE
    `;
    const pairId = rows[0]?.id;
    if (!pairId) {
      throw new ApiError(404, "INVITE_NOT_FOUND", "Приглашение не найдено — проверь код и попробуй снова");
    }
    const pair = await tx.pair.findUnique({ where: { id: pairId }, include: PAIR_INCLUDE });
    if (!pair) {
      throw new ApiError(404, "INVITE_NOT_FOUND", "Приглашение не найдено — проверь код и попробуй снова");
    }
    if (pair.users.length >= 2) {
      throw new ApiError(409, "PAIR_FULL", "В этой паре уже двое — приглашение больше не действует");
    }
    return tx.pair.update({
      where: { id: pairId },
      data: { users: { connect: { id: user.id } } },
      include: PAIR_INCLUDE,
    });
  }, {
    timeout: 10_000,
  });

  return serializePair(updated);
}
