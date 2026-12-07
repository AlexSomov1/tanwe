import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      DATABASE_URL: "postgresql://127.0.0.1:1/tanwe_test",
      TELEGRAM_BOT_TOKEN: "TEST:tanwe-placeholder",
      TELEGRAM_BOT_USERNAME: "tanwe_test_bot",
    },
  },
});
