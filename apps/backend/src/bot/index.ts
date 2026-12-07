import "../lib/bigint-json.js";
import { Bot, InlineKeyboard } from "grammy";
import type { User as TelegramUser } from "@grammyjs/types";
import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/errors.js";
import { createPairForUser, joinPairByInviteCode } from "../services/pair.js";
import { deliverQueuedNotifications, enqueueDueEventReminders } from "../services/notification-worker.js";

/**
 * Standalone long-polling bot process (run separately from the API — see
 * `npm run bot` / `npm run dev:bot`). It handles pairing: /start with
 * no payload creates a pair and shows its invite link the same way the
 * Invite screen's "create" flow does; /start <code> joins the pair that
 * code belongs to. Both share the pair service with the HTTP routes so the
 * rules (ALREADY_PAIRED, PAIR_FULL, ...) are identical either way.
 */
async function upsertUserFromTelegram(from: TelegramUser) {
  return prisma.user.upsert({
    where: { telegramId: BigInt(from.id) },
    update: {
      firstName: from.first_name,
      lastName: from.last_name,
      username: from.username,
      languageCode: from.language_code,
    },
    create: {
      telegramId: BigInt(from.id),
      firstName: from.first_name,
      lastName: from.last_name,
      username: from.username,
      languageCode: from.language_code,
    },
  });
}

const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

bot.command("start", async (ctx) => {
  if (!ctx.from) return;
  const user = await upsertUserFromTelegram(ctx.from);
  const payload = ctx.match?.trim();

  const reply = async (message: string) => {
    // Inline Web App buttons receive signed initData. Reply-keyboard Web App
    // buttons do not, so the latter cannot authenticate to our API.
    if (ctx.chat?.type === "private" && env.MINI_APP_URL) {
      await ctx.reply(message, {
        reply_markup: new InlineKeyboard().webApp("Открыть Tanwe", env.MINI_APP_URL),
      });
      return;
    }
    await ctx.reply(message);
  };

  try {
    if (!payload) {
      const pair = await createPairForUser(user);
      await reply(
        `Пара создана 🌱\n\nОтправь эту ссылку своей второй половинке, чтобы росток начал расти вместе с вами:\n${pair.inviteLink}`
      );
      return;
    }

    const pair = await joinPairByInviteCode(user, payload.toUpperCase());
    await reply(`Готово! Вы теперь в одной паре 🌿 Открой приложение — ${pair.plantName} уже ждёт вас обоих.`);
  } catch (err) {
    if (err instanceof ApiError) {
      // ALREADY_PAIRED isn't really an error here — it's what /start says
      // every time after the first, so treat it as "you're set, go in".
      const message =
        err.code === "ALREADY_PAIRED" ? "Вы уже в паре 🌿 Открой приложение:" : err.message;
      await reply(message);
      return;
    }
    throw err;
  }
});

bot.catch((err) => {
  console.error("Bot error:", err);
});

// Unlike a reply keyboard, the default menu button reaches existing private
// chats without sending them another message or requiring /start again.
if (env.MINI_APP_URL) {
  try {
    await bot.api.setChatMenuButton({
      menu_button: { type: "web_app", text: "Открыть Tanwe", web_app: { url: env.MINI_APP_URL } },
    });
    console.log("Bot Mini App menu button configured");
  } catch (error) {
    console.error("Could not configure Mini App menu button:", error);
  }
}

bot.start();
console.log("Bot started (long polling)");

let notificationTickRunning = false;
async function notificationTick() {
  if (notificationTickRunning) return;
  notificationTickRunning = true;
  try {
    await enqueueDueEventReminders();
    await deliverQueuedNotifications((chatId, text) => bot.api.sendMessage(chatId, text));
  } catch (error) {
    console.error("Notification scheduler failed:", error);
  } finally {
    notificationTickRunning = false;
  }
}
void notificationTick();
setInterval(() => void notificationTick(), 30_000);
