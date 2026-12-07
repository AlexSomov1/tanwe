import type { FastifyPluginAsync } from "fastify";

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/api/health", async () => ({ status: "ok" }));
};

export default healthRoutes;
