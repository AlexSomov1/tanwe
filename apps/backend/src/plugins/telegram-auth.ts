import fp from "fastify-plugin";
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { InitDataValidationError, validateInitData } from "../lib/telegram.js";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/errors.js";
import { createSession, getSessionCookie, readSession, sessionCookie } from "../lib/auth-session.js";
import { env } from "../lib/env.js";
import type { User } from "@prisma/client";

function telegramIdInHeader(initData: string): bigint | null {
  try {
    const user = JSON.parse(new URLSearchParams(initData).get("user") ?? "null") as { id?: unknown } | null;
    if (!user || typeof user.id !== "number" || !Number.isSafeInteger(user.id)) return null;
    return BigInt(user.id);
  } catch {
    return null;
  }
}

declare module "fastify" {
  interface FastifyRequest {
    /** Populated by `authenticate` for routes that require a Telegram user. */
    currentUser?: User;
  }
}

/**
 * Registers a global `authenticate` decorator. Routes opt in with:
 *   fastify.get("/api/me", { preHandler: fastify.authenticate }, handler)
 *
 * Accepts a fresh `Authorization: tma <initData>` header or a signed,
 * HttpOnly session cookie issued after Telegram verification.
 */
const telegramAuthPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorate(
    "authenticate",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const authHeader = request.headers.authorization;
      const initData = authHeader?.startsWith("tma ") ? authHeader.slice("tma ".length) : null;
      let expiredInitData = false;

      if (initData) {
        try {
          const parsed = validateInitData(initData);

          const user = await prisma.user.upsert({
            where: { telegramId: BigInt(parsed.user.id) },
            update: {
              firstName: parsed.user.first_name,
              lastName: parsed.user.last_name,
              username: parsed.user.username,
              photoUrl: parsed.user.photo_url,
              languageCode: parsed.user.language_code,
            },
            create: {
              telegramId: BigInt(parsed.user.id),
              firstName: parsed.user.first_name,
              lastName: parsed.user.last_name,
              username: parsed.user.username,
              photoUrl: parsed.user.photo_url,
              languageCode: parsed.user.language_code,
            },
          });

          request.currentUser = user;
          reply.header("Set-Cookie", sessionCookie(createSession(user.telegramId)));
          return;
        } catch (err) {
          if (!(err instanceof InitDataValidationError)) throw err;
          if (err.message !== "initData has expired") {
            throw new ApiError(401, "UNAUTHENTICATED", "Не удалось подтвердить вход через Telegram");
          }
          expiredInitData = true;
        }
      }

      const token = getSessionCookie(request.headers.cookie);
      const session = token ? readSession(token) : null;
      if (session && (!initData || telegramIdInHeader(initData) === session.telegramId)) {
        // The cookie is sent automatically by browsers. Require a custom
        // header for cookie-only access so a form or embedded resource on
        // another origin cannot act as the user. CORS allows the frontend's
        // origin to send this header.
        if (request.headers["x-rostok-request"] !== "1") {
          throw new ApiError(403, "CSRF_REJECTED", "Не удалось подтвердить запрос приложения");
        }
        const user = await prisma.user.findUnique({ where: { telegramId: session.telegramId } });
        if (user) {
          request.currentUser = user;
          if (session.expiresAt - Date.now() / 1000 < 7 * 24 * 60 * 60) {
            reply.header("Set-Cookie", sessionCookie(createSession(user.telegramId)));
          }
          return;
        }
      }

      // Some Telegram clients keep the same signed launch data even after the
      // Mini App is closed. Let an existing user exchange it once for a
      // server session, within a bounded recovery window.
      if (expiredInitData && initData) {
        try {
          const parsed = validateInitData(initData, env.INIT_DATA_RECOVERY_MAX_AGE_SECONDS);
          const user = await prisma.user.findUnique({ where: { telegramId: BigInt(parsed.user.id) } });
          if (user) {
            request.currentUser = user;
            reply.header("Set-Cookie", sessionCookie(createSession(user.telegramId)));
            return;
          }
        } catch (err) {
          if (!(err instanceof InitDataValidationError)) throw err;
        }
      }

      throw new ApiError(401, "UNAUTHENTICATED", expiredInitData
        ? "Срок входа истёк. Закрой приложение и открой его через Telegram заново"
        : "Открой приложение через Telegram");
    }
  );
};

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export default fp(telegramAuthPlugin, { name: "telegram-auth" });
