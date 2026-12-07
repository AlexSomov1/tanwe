// Prisma's `telegram_id` column is a BigInt, but JSON.stringify (used by
// Fastify's serializer) throws on BigInt values by default. Telegram IDs are
// safely representable in a JS number/string, so we serialize them as
// strings. Import this once, before any response is serialized.
declare global {
  interface BigInt {
    toJSON(): string;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (
  this: bigint
) {
  return this.toString();
};

export {};
