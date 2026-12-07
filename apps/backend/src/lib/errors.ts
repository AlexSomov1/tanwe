import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";

/**
 * Every error response from this API has the shape:
 *   { "error": { "code": "PAIR_FULL", "message": "..." } }
 *
 * `code` is a stable, machine-readable string the frontend can switch on;
 * `message` is human-readable Russian text safe to show directly in the UI.
 * Throw an ApiError from any route/service — the handler registered in
 * index.ts (registerErrorHandler) turns it into that shape automatically.
 */
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Shorthand constructors for the errors used across more than one route.
export const Errors = {
  noPair: () => new ApiError(409, "NO_PAIR", "Сначала нужно создать или присоединиться к паре"),
  notFound: (what: string) => new ApiError(404, "NOT_FOUND", `${what} не найден(о)`),
  forbidden: (message = "Недостаточно прав") => new ApiError(403, "FORBIDDEN", message),
};

export function registerErrorHandler(fastify: FastifyInstance) {
  fastify.setErrorHandler((err: FastifyError | ApiError | ZodError, request: FastifyRequest, reply: FastifyReply) => {
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message } });
    }

    if (err instanceof ZodError) {
      const message = err.issues
        .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
        .join("; ");
      return reply
        .code(400)
        .send({ error: { code: "VALIDATION_ERROR", message } });
    }

    // Fastify's own validation (route schemas) and 404s for unknown routes.
    if (err.statusCode && err.statusCode < 500) {
      return reply
        .code(err.statusCode)
        .send({ error: { code: "BAD_REQUEST", message: err.message } });
    }

    request.log.error(err);
    return reply
      .code(500)
      .send({ error: { code: "INTERNAL_ERROR", message: "Что-то пошло не так, попробуйте ещё раз" } });
  });
}
