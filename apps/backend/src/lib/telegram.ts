import crypto from "node:crypto";
import { z } from "zod";
import { env } from "./env.js";

/**
 * Validation of Telegram WebApp `initData`, per:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */

const telegramUserSchema = z.object({
  id: z.number(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  language_code: z.string().optional(),
  photo_url: z.string().optional(),
});

export type TelegramUser = z.infer<typeof telegramUserSchema>;

export interface ParsedInitData {
  user: TelegramUser;
  authDate: number;
  startParam?: string;
  raw: string;
}

export class InitDataValidationError extends Error {}

/**
 * Verifies the HMAC signature of a raw `initData` string and returns its
 * parsed, typed contents. Throws InitDataValidationError on any failure
 * (bad signature, missing user, stale auth_date, malformed payload).
 */
export function validateInitData(initData: string, maxAgeSeconds = env.INIT_DATA_MAX_AGE_SECONDS): ParsedInitData {
  if (!initData) {
    throw new InitDataValidationError("initData is empty");
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) {
    throw new InitDataValidationError("initData is missing hash");
  }
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(env.TELEGRAM_BOT_TOKEN)
    .digest();

  const computedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const computedHashBuffer = Buffer.from(computedHash, "hex");
  const providedHashBuffer = Buffer.from(hash, "hex");

  const isValid =
    providedHashBuffer.length === computedHashBuffer.length &&
    crypto.timingSafeEqual(computedHashBuffer, providedHashBuffer);

  if (!isValid) {
    throw new InitDataValidationError("initData signature mismatch");
  }

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? Number(authDateRaw) : NaN;
  if (!authDateRaw || Number.isNaN(authDate)) {
    throw new InitDataValidationError("initData is missing auth_date");
  }

  const ageSeconds = Date.now() / 1000 - authDate;
  if (ageSeconds > maxAgeSeconds) {
    throw new InitDataValidationError("initData has expired");
  }

  const userRaw = params.get("user");
  if (!userRaw) {
    throw new InitDataValidationError("initData is missing user");
  }

  let user: TelegramUser;
  try {
    user = telegramUserSchema.parse(JSON.parse(userRaw));
  } catch {
    throw new InitDataValidationError("initData user payload is malformed");
  }

  return {
    user,
    authDate,
    startParam: params.get("start_param") ?? undefined,
    raw: initData,
  };
}
