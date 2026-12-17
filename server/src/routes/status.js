import { Router } from "express";
import Check from "../models/Check.js";
import Incident from "../models/Incident.js";
import Service from "../models/Service.js";
import { summarizeChecksDetailed } from "../monitoring/statistics.js";

const router = Router();

router.get("/", async (_request, response) => {
  const services = await Service.find({ active: true }).sort({ group: 1, name: 1 }).lean();
  const serviceIds = services.map((s) => s._id);
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [recentGroups, recentIncidents] = await Promise.all([
    serviceIds.length
      ? Check.aggregate([
          { $match: { service: { $in: serviceIds }, checkedAt: { $gte: since30d } } },
          { $sort: { checkedAt: -1 } },
          {
            $group: {
              _id: "$service",
              checks: {
                $push: {
                  status: "$status",
                  latencyMs: "$latencyMs",
                  checkedAt: "$checkedAt"
                }
              }
            }
          },
          { $project: { checks: { $slice: ["$checks", 40] } } }
        ])
      : [],
    Incident.find().sort({ startedAt: -1 }).limit(12).lean()
  ]);

  const checksByService = new Map(recentGroups.map(({ _id, checks }) => [String(_id), checks]));

  const downCount = services.filter((s) => s.lastStatus === "down").length;
  const degradedCount = services.filter((s) => s.lastStatus === "degraded").length;
  let overallStatus = "operational";
  if (services.length === 0) overallStatus = "unknown";
  else if (downCount === services.length && services.length > 0) overallStatus = "major_outage";
  else if (downCount > 0) overallStatus = "partial_outage";
  else if (degradedCount > 0) overallStatus = "degraded";

  const groupsMap = new Map();
  for (const service of services) {
    const groupName = service.group || "General";
    const checks = checksByService.get(String(service._id)) || [];
    const stats = summarizeChecksDetailed(checks);
    const item = {
      _id: String(service._id),
      name: service.name,
      description: service.description || "",
      group: groupName,
      lastStatus: service.lastStatus,
      lastCheckedAt: service.lastCheckedAt,
      lastLatencyMs: service.lastLatencyMs,
      stats,
      bars: checks.slice(0, 30).reverse().map((c) => ({
        status: c.status,
        latencyMs: c.latencyMs,
        checkedAt: c.checkedAt
      }))
    };
    if (!groupsMap.has(groupName)) groupsMap.set(groupName, []);
    groupsMap.get(groupName).push(item);
  }

  response.json({
    overallStatus,
    generatedAt: new Date().toISOString(),
    totals: {
      monitored: services.length,
      operational: services.filter((s) => s.lastStatus === "up").length,
      degraded: degradedCount,
      down: downCount
    },
    groups: [...groupsMap.entries()].map(([name, items]) => ({ name, services: items })),
    incidents: recentIncidents.map((inc) => ({
      _id: String(inc._id),
      serviceName: inc.serviceName,
      type: inc.type,
      status: inc.status,
      startedAt: inc.startedAt,
      resolvedAt: inc.resolvedAt,
      durationSeconds: inc.durationSeconds,
      reason: inc.reason,
      note: inc.note
    }))
  });
});

export default router;

