import { Router } from "express";
import Check from "../models/Check.js";
import Incident from "../models/Incident.js";
import Service from "../models/Service.js";
import { summarizeChecksDetailed } from "../monitoring/statistics.js";

const router = Router();

const RANGE_CONFIG = {
  "24h": { ms: 24 * 60 * 60 * 1000, bucketMs: 60 * 60 * 1000, buckets: 24 },
  "7d": { ms: 7 * 24 * 60 * 60 * 1000, bucketMs: 6 * 60 * 60 * 1000, buckets: 28 },
  "30d": { ms: 30 * 24 * 60 * 60 * 1000, bucketMs: 24 * 60 * 60 * 1000, buckets: 30 }
};

router.get("/", async (request, response) => {
  const rangeKey = typeof request.query.range === "string" && RANGE_CONFIG[request.query.range] ? request.query.range : "24h";
  const config = RANGE_CONFIG[rangeKey];
  const now = Date.now();
  const since = new Date(now - config.ms);

  const [services, checks, incidents, openIncidents] = await Promise.all([
    Service.find().lean(),
    Check.find({ checkedAt: { $gte: since } })
      .select("service status statusCode latencyMs checkedAt")
      .sort({ checkedAt: 1 })
      .lean(),
    Incident.find({ startedAt: { $gte: since } }).lean(),
    Incident.countDocuments({ status: "open" })
  ]);

  const globalStats = summarizeChecksDetailed(checks);

  // Build time series buckets
  const bucketMap = new Map();
  const startTime = Math.floor(since.getTime() / config.bucketMs) * config.bucketMs;
  for (let i = 0; i <= config.buckets; i += 1) {
    const ts = startTime + i * config.bucketMs;
    if (ts <= now + config.bucketMs / 2) {
      bucketMap.set(ts, { ts, latencies: [], up: 0, degraded: 0, down: 0 });
    }
  }

  const codeBuckets = { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, error: 0 };
  const checksByService = new Map();

  for (const check of checks) {
    const key = Math.floor(new Date(check.checkedAt).getTime() / config.bucketMs) * config.bucketMs;
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.latencies.push(check.latencyMs);
      if (check.status === "up") bucket.up += 1;
      else if (check.status === "degraded") bucket.degraded += 1;
      else bucket.down += 1;
    }

    if (check.statusCode == null) codeBuckets.error += 1;
    else if (check.statusCode >= 200 && check.statusCode < 300) codeBuckets["2xx"] += 1;
    else if (check.statusCode >= 300 && check.statusCode < 400) codeBuckets["3xx"] += 1;
    else if (check.statusCode >= 400 && check.statusCode < 500) codeBuckets["4xx"] += 1;
    else if (check.statusCode >= 500) codeBuckets["5xx"] += 1;
    else codeBuckets.error += 1;

    const sId = String(check.service);
    if (!checksByService.has(sId)) checksByService.set(sId, []);
    checksByService.get(sId).push(check);
  }

  const timeline = [...bucketMap.values()]
    .sort((a, b) => a.ts - b.ts)
    .map((bucket) => {
      const total = bucket.up + bucket.degraded + bucket.down;
      const avgLatency = bucket.latencies.length
        ? Math.round(bucket.latencies.reduce((sum, v) => sum + v, 0) / bucket.latencies.length)
        : null;
      const uptimePercent = total ? Math.round(((bucket.up + bucket.degraded) / total) * 1000) / 10 : null;
      return {
        timestamp: new Date(bucket.ts).toISOString(),
        avgLatency,
        uptimePercent,
        up: bucket.up,
        degraded: bucket.degraded,
        down: bucket.down,
        total
      };
    });

  const incidentCountByService = new Map();
  for (const incident of incidents) {
    const key = String(incident.service);
    incidentCountByService.set(key, (incidentCountByService.get(key) || 0) + 1);
  }

  const resolvedDurations = incidents
    .filter((incident) => incident.status === "resolved" && incident.durationSeconds != null)
    .map((incident) => incident.durationSeconds);
  const mttrSeconds = resolvedDurations.length
    ? Math.round(resolvedDurations.reduce((sum, value) => sum + value, 0) / resolvedDurations.length)
    : null;

  const serviceBreakdown = services.map((service) => {
    const id = String(service._id);
    const serviceChecks = checksByService.get(id) || [];
    const stats = summarizeChecksDetailed(serviceChecks);
    return {
      _id: id,
      name: service.name,
      url: service.url,
      group: service.group || "General",
      lastStatus: service.lastStatus,
      active: service.active,
      tlsDaysRemaining: service.tlsDaysRemaining,
      incidents: incidentCountByService.get(id) || 0,
      ...stats
    };
  });

  const sslExpiringSoon = services.filter((s) => s.tlsDaysRemaining != null && s.tlsDaysRemaining <= 30).length;

  response.json({
    range: rangeKey,
    global: {
      ...globalStats,
      serviceCount: services.length,
      activeServices: services.filter((s) => s.active).length,
      openIncidents,
      incidentsInRange: incidents.length,
      mttrSeconds,
      sslExpiringSoon
    },
    timeline,
    statusCodes: codeBuckets,
    services: serviceBreakdown
  });
});

export default router;

