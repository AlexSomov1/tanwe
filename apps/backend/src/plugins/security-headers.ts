import type { FastifyInstance } from "fastify";

// The production HTML is served by Fastify. Vite's development server needs
// its own headers if it is exposed independently through a public tunnel.
function contentSecurityPolicy(apiOrigin?: string): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self' https://telegram.org",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    // Pair and gift photos may still be external HTTPS links. Uploaded photos
    // are fetched as authenticated blobs; the mascot is bundled locally.
    "img-src 'self' data: blob: https:",
    `connect-src 'self'${apiOrigin ? ` ${new URL(apiOrigin).origin}` : ""}`,
  ].join("; ");
}

export function registerSecurityHeaders(fastify: FastifyInstance, apiOrigin?: string): void {
  fastify.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");

    const path = request.url.split("?", 1)[0];
    if (path === "/api" || path.startsWith("/api/")) {
      // Private JSON responses should not remain in browser or proxy caches.
      // The photo route sets a deliberate private cache policy of its own.
      if (!reply.hasHeader("Cache-Control")) reply.header("Cache-Control", "no-store");
    }

    const contentType = String(reply.getHeader("Content-Type") ?? "");
    if (contentType.startsWith("text/html")) {
      reply.header("Content-Security-Policy", contentSecurityPolicy(apiOrigin));
    }
    return payload;
  });
}
