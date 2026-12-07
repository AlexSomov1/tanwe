import type { FastifyPluginAsync } from "fastify";
import { requirePairId } from "../lib/pair-access.js";
import { getPairGrowth } from "../services/growth-stats.js";

const growthRoutes: FastifyPluginAsync = async fastify => {
  fastify.get("/api/growth", { preHandler: fastify.authenticate }, async request => {
    const pairId = requirePairId(request.currentUser!);
    return getPairGrowth(pairId);
  });
};

export default growthRoutes;
