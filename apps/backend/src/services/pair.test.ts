import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";

const db = vi.hoisted(() => ({
  transaction: vi.fn(),
  queryRaw: vi.fn(),
  findUser: vi.fn(),
  findPair: vi.fn(),
  createPair: vi.fn(),
  updatePair: vi.fn(),
}));
vi.mock("../lib/env.js", () => ({ env: { TELEGRAM_BOT_USERNAME: "testbot" } }));
vi.mock("../lib/prisma.js", () => ({ prisma: {
  $transaction: db.transaction,
} }));

import { createPairForUser, joinPairByInviteCode } from "./pair.js";

const user = { id: "joining-user", pairId: null } as User;
const pair = { id: "pair", inviteCode: "ABCDEFG", users: [{ id: "first-user" }] };

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation((callback: (tx: unknown) => unknown) => callback({
    $queryRaw: db.queryRaw,
    user: { findUnique: db.findUser },
    pair: { findUnique: db.findPair, create: db.createPair, update: db.updatePair },
  }));
  db.findUser.mockResolvedValue({ pairId: null });
});

describe("atomic pairing", () => {
  it("checks current membership under the user lock even when the passed user is stale", async () => {
    db.findUser.mockResolvedValue({ pairId: "another-pair" });
    await expect(createPairForUser(user)).rejects.toMatchObject({ code: "ALREADY_PAIRED" });
    expect(db.queryRaw).toHaveBeenCalledOnce();
    expect(db.createPair).not.toHaveBeenCalled();
  });

  it("locks the pair before checking capacity and joining", async () => {
    const order: string[] = [];
    db.queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      order.push(sql.includes("FROM users") ? "lock-user" : "lock-pair");
      return sql.includes("FROM pairs") ? [{ id: "pair" }] : [{ id: user.id }];
    });
    db.findPair.mockImplementation(async () => { order.push("read-pair"); return pair; });
    db.updatePair.mockImplementation(async () => { order.push("join"); return { ...pair, users: [...pair.users, { id: user.id }] }; });

    const result = await joinPairByInviteCode(user, pair.inviteCode);
    expect(order).toEqual(["lock-user", "lock-pair", "read-pair", "join"]);
    expect(result.users).toHaveLength(2);
    expect(result.inviteLink).toBe("https://t.me/testbot?start=ABCDEFG");
  });

  it("rejects a pair that became full while a join waited for the lock", async () => {
    db.queryRaw.mockResolvedValueOnce([{ id: user.id }]).mockResolvedValueOnce([{ id: "pair" }]);
    db.findPair.mockResolvedValue({ ...pair, users: [...pair.users, { id: "second-user" }] });

    await expect(joinPairByInviteCode(user, pair.inviteCode)).rejects.toMatchObject({ code: "PAIR_FULL" });
    expect(db.updatePair).not.toHaveBeenCalled();
  });
});
