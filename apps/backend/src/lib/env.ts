import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  TELEGRAM_BOT_TOKEN: z.string().min(1, "TELEGRAM_BOT_TOKEN is required"),
  // Username of the bot this token belongs to (no leading @) — used to build
  // t.me invite links. Kept as its own var instead of an api.getMe() call so
  // building a link never depends on the bot process being up.
  TELEGRAM_BOT_USERNAME: z.string().min(1, "TELEGRAM_BOT_USERNAME is required"),
  // Public HTTPS URL the frontend is reachable at (a tunnel in dev, the real
  // deploy URL in prod). Optional — when unset, the bot's replies just skip
  // the "open the app" button instead of sending a broken one.
  MINI_APP_URL: z.string().url().optional(),
  // Comma-separated list of allowed frontend origins for CORS
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  // Only needed when Fastify serves the production HTML but its API is on a
  // different HTTPS origin (matching the frontend build's VITE_API_URL).
  CSP_API_ORIGIN: z.string().url().refine(value => value.startsWith("https://"), "CSP_API_ORIGIN must use HTTPS").optional(),
  // Normal freshness check and a limited recovery window for Telegram
  // clients that reuse launch data after reopening.
  INIT_DATA_MAX_AGE_SECONDS: z.coerce.number().default(86400),
  INIT_DATA_RECOVERY_MAX_AGE_SECONDS: z.coerce.number().default(7 * 86400),
  // Calendar days for growth use the same explicit zone as the calendar.
  APP_TIMEZONE: z.literal("Europe/Moscow").default("Europe/Moscow"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
