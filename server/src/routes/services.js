import { Router } from "express";
import mongoose from "mongoose";
import Check from "../models/Check.js";
import Incident from "../models/Incident.js";
import Service from "../models/Service.js";
import { runAndRecordCheck } from "../monitoring/recordCheck.js";
import { validateTargetUrl } from "../monitoring/safeUrl.js";
import { summarizeChecks, summarizeChecksDetailed } from "../monitoring/statistics.js";

const router = Router();
const RANGE_MS = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000
};

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function csvCell(value) {
  const str = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function normalizeTags(rawTags) {
  if (rawTags === undefined) return undefined;
  if (!Array.isArray(rawTags)) return null;
  const cleaned = [];
  for (const tag of rawTags) {
    if (typeof tag !== "string") continue;
    const normalized = tag.trim().toLowerCase().replace(/[^a-z0-9-_ ]/g, "").replace(/\s+/g, "-").slice(0, 24);
    if (normalized && !cleaned.includes(normalized)) cleaned.push(normalized);
    if (cleaned.length >= 5) break;
  }
  return cleaned;
}

function validateServiceFields(body, { isCreate = false } = {}) {
  const errors = [];
  const data = {};

  if (isCreate && body.authorized !== true) {
    return { error: "Confirm that you own or are authorized to monitor this endpoint." };
  }

  if (isCreate || body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 60) {
      errors.push("Name must be between 2 and 60 characters.");
    } else {
      data.name = body.name.trim();
    }
  }

  if (isCreate || body.url !== undefined) {
    if (typeof body.url !== "string" || body.url.length > 2048) {
      errors.push("Enter a valid endpoint URL (up to 2048 characters).");
    } else {
      data.url = body.url.trim();
    }
  }

  if (isCreate || body.intervalMinutes !== undefined) {
    if (!Number.isInteger(body.intervalMinutes) || body.intervalMinutes < 1 || body.intervalMinutes > 1440) {
      errors.push("Check interval must be between 1 and 1440 minutes.");
    } else {
      data.intervalMinutes = body.intervalMinutes;
    }
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string" || body.description.length > 200) {
      errors.push("Description must be 200 characters or fewer.");
    } else {
      data.description = body.description.trim();
    }
  }

  if (body.group !== undefined) {
    if (typeof body.group !== "string" || body.group.trim().length === 0 || body.group.trim().length > 40) {
      errors.push("Group must be between 1 and 40 characters.");
    } else {
      data.group = body.group.trim();
    }
  }

  if (body.tags !== undefined) {
    const tags = normalizeTags(body.tags);
    if (tags === null) errors.push("Tags must be an array of strings.");
    else data.tags = tags;
  }

  if (body.method !== undefined) {
    if (!["GET", "HEAD"].includes(body.method)) {
      errors.push("HTTP method must be GET or HEAD.");
    } else {
      data.method = body.method;
    }
  }

  if (body.expectedStatus !== undefined) {
    if (body.expectedStatus === null || body.expectedStatus === "") {
      data.expectedStatus = null;
    } else if (!Number.isInteger(body.expectedStatus) || body.expectedStatus < 100 || body.expectedStatus > 599) {
      errors.push("Expected status code must be between 100 and 599.");
    } else {
      data.expectedStatus = body.expectedStatus;
    }
  }

  if (body.latencyThresholdMs !== undefined) {
    if (!Number.isInteger(body.latencyThresholdMs) || body.latencyThresholdMs < 100 || body.latencyThresholdMs > 5000) {
      errors.push("Latency threshold must be between 100 and 5000 ms.");
    } else {
      data.latencyThresholdMs = body.latencyThresholdMs;
    }
  }

  if (body.timeoutMs !== undefined) {
    if (!Number.isInteger(body.timeoutMs) || body.timeoutMs < 1000 || body.timeoutMs > 5000) {
      errors.push("Timeout must be between 1000 and 5000 ms.");
    } else {
      data.timeoutMs = body.timeoutMs;
    }
  }

  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") errors.push("Active must be a boolean.");
    else data.active = body.active;
  }

  if (body.starred !== undefined) {
    if (typeof body.starred !== "boolean") errors.push("Starred must be a boolean.");
    else data.starred = body.starred;
  }

  if (errors.length) return { error: errors[0] };
  return { data };
}

router.get("/", async (request, response) => {
  const filter = {};
  if (typeof request.query.group === "string" && request.query.group.trim() && request.query.group !== "all") {
    filter.group = request.query.group.trim();
  }
  if (typeof request.query.status === "string" && ["up", "degraded", "down", "unknown"].includes(request.query.status)) {
    filter.lastStatus = request.query.status;
  }

  const services = await Service.find(filter).sort({ starred: -1, createdAt: -1 }).lean();
  const serviceIds = services.map((service) => service._id);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [summaries, recentGroups, openIncidents] = await Promise.all([
    serviceIds.length
      ? Check.aggregate([
          { $match: { service: { $in: serviceIds }, checkedAt: { $gte: since } } },
          { $sort: { checkedAt: -1 } },
          { $group: { _id: "$service", checks: { $push: { status: "$status", latencyMs: "$latencyMs" } } } }
        ])
      : [],
    serviceIds.length
      ? Check.aggregate([
          { $match: { service: { $in: serviceIds } } },
          { $sort: { checkedAt: -1 } },
          {
            $group: {
              _id: "$service",
              checks: {
                $push: {
                  _id: "$_id",
                  status: "$status",
                  statusCode: "$statusCode",
                  latencyMs: "$latencyMs",
                  error: "$error",
                  source: "$source",
                  checkedAt: "$checkedAt"
                }
              }
            }
          },
          { $project: { checks: { $slice: ["$checks", 30] } } }
        ])
      : [],
    serviceIds.length
      ? Incident.find({ service: { $in: serviceIds }, status: "open" }).sort({ startedAt: -1 }).lean()
      : []
  ]);

  const summaryByService = new Map(summaries.map(({ _id, checks }) => [String(_id), summarizeChecksDetailed(checks)]));
  const recentByService = new Map(recentGroups.map(({ _id, checks }) => [String(_id), checks]));
  const incidentByService = new Map();
  for (const incident of openIncidents) {
    const key = String(incident.service);
    if (!incidentByService.has(key)) incidentByService.set(key, incident);
  }

  response.json(services.map((service) => {
    const id = String(service._id);
    return {
      ...service,
      group: service.group || "General",
      tags: Array.isArray(service.tags) ? service.tags : [],
      method: service.method || "GET",
      latencyThresholdMs: service.latencyThresholdMs || 1500,
      timeoutMs: service.timeoutMs || 5000,
      stats: summaryByService.get(id) ?? summarizeChecksDetailed([]),
      recentChecks: recentByService.get(id) ?? [],
      openIncident: incidentByService.get(id) ?? null
    };
  }));
});

router.post("/", async (request, response) => {
  const { data, error } = validateServiceFields(request.body ?? {}, { isCreate: true });
  if (error) return response.status(400).json({ error });

  let normalizedUrl;
  try {
    const validated = await validateTargetUrl(data.url);
    normalizedUrl = validated.url.toString();
  } catch (validationError) {
    return response.status(400).json({ error: validationError.message });
  }

  const service = await Service.create({
    ...data,
    url: normalizedUrl,
    nextCheckAt: new Date()
  });

  const payload = {
    ...service.toObject(),
    stats: summarizeChecksDetailed([]),
    recentChecks: [],
    openIncident: null
  };
  request.app.get("io")?.emit("service:created", payload);
  response.status(201).json(payload);
});

router.post("/bulk", async (request, response) => {
  const { action, ids } = request.body ?? {};
  if (!["pause", "resume", "delete", "check"].includes(action)) {
    return response.status(400).json({ error: "Action must be pause, resume, delete, or check." });
  }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50 || ids.some((id) => !isValidId(id))) {
    return response.status(400).json({ error: "Provide between 1 and 50 valid service IDs." });
  }

  const io = request.app.get("io");
  if (action === "pause" || action === "resume") {
    const active = action === "resume";
    const result = await Service.updateMany({ _id: { $in: ids } }, { active });
    io?.emit("services:updated");
    return response.json({ action, updated: result.modifiedCount });
  }

  if (action === "delete") {
    const result = await Service.deleteMany({ _id: { $in: ids } });
    await Promise.all([
      Check.deleteMany({ service: { $in: ids } }),
      Incident.deleteMany({ service: { $in: ids } })
    ]);
    io?.emit("services:updated");
    return response.json({ action, deleted: result.deletedCount });
  }

  // Bounded manual batch check (max 5 concurrent, honors 30s cooldown)
  const services = await Service.find({ _id: { $in: ids.slice(0, 10) } });
  const now = Date.now();
  const eligible = services.filter((service) => !service.lastCheckedAt || now - service.lastCheckedAt.getTime() >= 30_000);
  const skipped = services.length - eligible.length;

  await Promise.all(
    eligible.slice(0, 5).map((service) =>
      runAndRecordCheck(service, io, { source: "manual" }).catch(() => null)
    )
  );
  return response.json({ action, checked: Math.min(eligible.length, 5), skipped: skipped + Math.max(0, eligible.length - 5) });
});

router.post("/:id/check", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid service ID." });
  const service = await Service.findById(request.params.id);
  if (!service) return response.status(404).json({ error: "Service not found." });
  if (service.lastCheckedAt && Date.now() - service.lastCheckedAt.getTime() < 30_000) {
    const retryAfter = Math.ceil((30_000 - (Date.now() - service.lastCheckedAt.getTime())) / 1000);
    return response.status(429).json({
      error: `A check ran recently. Please wait ${retryAfter}s before checking again.`
    });
  }

  const checkPayload = await runAndRecordCheck(service, request.app.get("io"), { source: "manual" });
  response.json(checkPayload);
});

router.get("/:id/history", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid service ID." });
  const service = await Service.findById(request.params.id).lean();
  if (!service) return response.status(404).json({ error: "Service not found." });

  const rangeKey = typeof request.query.range === "string" && RANGE_MS[request.query.range] ? request.query.range : "24h";
  const limitRaw = Number(request.query.limit);
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 300 ? limitRaw : 120;
  const queryFilter = { service: service._id };
  if (request.query.range && RANGE_MS[request.query.range]) {
    queryFilter.checkedAt = { $gte: new Date(Date.now() - RANGE_MS[rangeKey]) };
  }

  const [checks, incidents] = await Promise.all([
    Check.find(queryFilter).sort({ checkedAt: -1 }).limit(limit).lean(),
    Incident.find({ service: service._id }).sort({ startedAt: -1 }).limit(20).lean()
  ]);

  response.json({
    range: rangeKey,
    checks,
    stats: summarizeChecks(checks),
    detailedStats: summarizeChecksDetailed(checks),
    incidents
  });
});

router.get("/:id/export", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid service ID." });
  const service = await Service.findById(request.params.id).lean();
  if (!service) return response.status(404).json({ error: "Service not found." });

  const rangeKey = typeof request.query.range === "string" && RANGE_MS[request.query.range] ? request.query.range : "30d";
  const checks = await Check.find({
    service: service._id,
    checkedAt: { $gte: new Date(Date.now() - RANGE_MS[rangeKey]) }
  })
    .sort({ checkedAt: -1 })
    .limit(1000)
    .lean();

  const slug = service.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "service";
  if (request.query.format === "json") {
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename="pulsewatch-${slug}-${rangeKey}.json"`);
    return response.send(JSON.stringify({ service: { name: service.name, url: service.url, group: service.group }, range: rangeKey, checks }, null, 2));
  }

  const header = ["checkedAt", "status", "statusCode", "latencyMs", "source", "tlsDaysRemaining", "error"].join(",");
  const rows = checks.map((check) =>
    [
      csvCell(new Date(check.checkedAt).toISOString()),
      csvCell(check.status),
      csvCell(check.statusCode ?? ""),
      csvCell(check.latencyMs),
      csvCell(check.source || "scheduled"),
      csvCell(check.tlsDaysRemaining ?? ""),
      csvCell(check.error ?? "")
    ].join(",")
  );
  response.setHeader("content-type", "text/csv; charset=utf-8");
  response.setHeader("content-disposition", `attachment; filename="pulsewatch-${slug}-${rangeKey}.csv"`);
  response.send([header, ...rows].join("\n"));
});

router.patch("/:id", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid service ID." });
  const { data, error } = validateServiceFields(request.body ?? {}, { isCreate: false });
  if (error) return response.status(400).json({ error });
  if (Object.keys(data).length === 0) {
    return response.status(400).json({ error: "Provide at least one field to update." });
  }

  if (data.url !== undefined) {
    try {
      const validated = await validateTargetUrl(data.url);
      data.url = validated.url.toString();
    } catch (validationError) {
      return response.status(400).json({ error: validationError.message });
    }
  }

  const service = await Service.findByIdAndUpdate(request.params.id, data, {
    new: true,
    runValidators: true
  });
  if (!service) return response.status(404).json({ error: "Service not found." });

  if (data.name) {
    await Incident.updateMany({ service: service._id }, { serviceName: data.name });
  }

  request.app.get("io")?.emit("services:updated");
  response.json(service);
});

router.delete("/:id", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid service ID." });
  const service = await Service.findByIdAndDelete(request.params.id);
  if (!service) return response.status(404).json({ error: "Service not found." });
  await Promise.all([
    Check.deleteMany({ service: service._id }),
    Incident.deleteMany({ service: service._id })
  ]);
  request.app.get("io")?.emit("services:updated");
  response.status(204).end();
});

export default router;
