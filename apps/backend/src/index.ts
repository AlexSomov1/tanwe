import "./lib/bigint-json.js";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { fileURLToPath } from "node:url";
import { env } from "./lib/env.js";
import { ApiError, registerErrorHandler } from "./lib/errors.js";
import telegramAuthPlugin from "./plugins/telegram-auth.js";
import { registerApiRateLimits } from "./plugins/api-rate-limit.js";
import { registerSecurityHeaders } from "./plugins/security-headers.js";
import healthRoutes from "./routes/health.js";
import meRoutes from "./routes/me.js";
import pairRoutes from "./routes/pair.js";
import tasksRoutes from "./routes/tasks.js";
import taskCategoriesRoutes from "./routes/task-categories.js";
import eventsRoutes from "./routes/events.js";
import wishlistsRoutes from "./routes/wishlists.js";
import growthRoutes from "./routes/growth.js";
import notificationSettingsRoutes from "./routes/notification-settings.js";
import photoRoutes from "./routes/photos.js";

async function main() {
  const fastify = Fastify({
    // Northflank places one ingress proxy in front of the service. Trust only
    // that hop so per-IP rate limits do not group all users by the proxy IP.
    trustProxy: (_address, hop) => env.NODE_ENV === "production" && hop === 0,
    logger: {
      level: env.NODE_ENV === "development" ? "info" : "warn",
      transport:
        env.NODE_ENV === "development"
          ? { target: "pino-pretty", options: { colorize: true } }
          : undefined,
    },
  });

  await fastify.register(cors, {
    origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
  });

  registerErrorHandler(fastify);
  registerApiRateLimits(fastify);
  registerSecurityHeaders(fastify, env.CSP_API_ORIGIN);

  await fastify.register(telegramAuthPlugin);
  await fastify.register(healthRoutes);
  await fastify.register(meRoutes);
  await fastify.register(pairRoutes);
  await fastify.register(tasksRoutes);
  await fastify.register(taskCategoriesRoutes);
  await fastify.register(eventsRoutes);
  await fastify.register(wishlistsRoutes);
  await fastify.register(growthRoutes);
  await fastify.register(notificationSettingsRoutes);
  await fastify.register(photoRoutes);

  if (env.NODE_ENV === "production") {
    await fastify.register(fastifyStatic, {
      root: fileURLToPath(new URL("../../frontend/dist/", import.meta.url)),
      wildcard: false,
    });

    // Direct links to React Router pages must load the SPA entry point.
    fastify.setNotFoundHandler((request, reply) => {
      const path = request.url.split("?", 1)[0];
      if (request.method === "GET" && !path.startsWith("/api") && !path.startsWith("/assets/")) {
        return reply.sendFile("index.html");
      }
      throw new ApiError(404, "NOT_FOUND", "Страница не найдена");
    });
  }

  await fastify.listen({ port: env.PORT, host: "0.0.0.0" });
}

main().catch((err) => {
  console.error("Fatal error starting server:", err);
  process.exit(1);
});
