# Tanwe

Telegram Mini App для совместного планирования. У пары есть общий календарь, список задач, вишлисты и растение, которое растёт по мере совместной активности.

- Задачи с назначением, категориями и сроками. Календарь с личными и общими событиями, повторениями и напоминаниями.
- Вход через Telegram и приглашение партнёра по ссылке или коду.
- Telegram-бот доставляет уведомления из очереди PostgreSQL и повторяет отправку при временных ошибках.

## Стек

| Компонент | Технологии |
| --- | --- |
| [Сервер и Telegram-бот](apps/backend) | TypeScript, Fastify, Prisma, PostgreSQL |
| [Мини-приложение](apps/frontend) | React, TypeScript, Vite, Tailwind CSS, Telegram Mini Apps SDK |

## Локальный запуск

Понадобятся Node.js 22, npm, Docker Compose и собственный тестовый бот от [@BotFather](https://t.me/BotFather).

```bash
npm ci
docker compose up -d --wait postgres
cp apps/backend/.env.example apps/backend/.env
```

В `apps/backend/.env` укажите токен тестового бота в `TELEGRAM_BOT_TOKEN` и его имя без `@` в `TELEGRAM_BOT_USERNAME`. Параметры PostgreSQL в примере подходят для базы из Docker Compose.

```bash
npm run db:generate
npm exec -w apps/backend -- prisma migrate deploy
npm run dev
```

Сервер слушает порт `3001`, фронтенд — `5173`. Проверить доступность API можно запросом `GET /api/health`. Для уведомлений и приглашений запустите в отдельном терминале `npm run dev:bot`.

Чтобы открыть приложение в Telegram, настройте для тестового бота HTTPS-адрес мини-приложения. Для общей точки входа соберите фронтенд и бэкенд корневым Dockerfile. При раздельном размещении укажите HTTPS-адрес API в `VITE_API_URL` при сборке фронтенда, а адрес фронтенда — в `CORS_ORIGIN` и `MINI_APP_URL` на сервере.

## Проверки

Тесты используют заглушки для Telegram и базы данных. Для тестов достаточно установить зависимости и сгенерировать Prisma Client.

```bash
npm run db:generate
npm run build
npm test -w apps/backend
```

В бэкенде есть тесты HTTP-маршрутов, проверки доступа и очереди уведомлений. Например, [тест задач](apps/backend/src/routes/tasks.test.ts) проверяет, что при создании задачи без срока API передаёт в слой хранения `null`.
