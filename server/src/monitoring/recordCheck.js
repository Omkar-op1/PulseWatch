import Check from "../models/Check.js";
import Incident from "../models/Incident.js";
import { checkEndpoint } from "./checkEndpoint.js";
import { summarizeChecksDetailed } from "./statistics.js";

export async function runAndRecordCheck(service, io, { source = "scheduled" } = {}) {
  let result;
  try {
    result = await checkEndpoint({
      url: service.url,
      method: service.method,
      expectedStatus: service.expectedStatus,
      latencyThresholdMs: service.latencyThresholdMs,
      timeoutMs: service.timeoutMs
    });
  } catch (error) {
    result = {
      status: "down",
      statusCode: null,
      latencyMs: 0,
      error: error.message.slice(0, 240),
      tlsDaysRemaining: null,
      tlsIssuer: null
    };
  }

  const checkedAt = new Date();
  const previousStatus = service.lastStatus;

  const checkDoc = await Check.create({
    service: service._id,
    status: result.status,
    statusCode: result.statusCode,
    latencyMs: result.latencyMs,
    error: result.error,
    source,
    tlsDaysRemaining: result.tlsDaysRemaining,
    checkedAt
  });

  service.lastStatus = result.status;
  service.lastStatusCode = result.statusCode;
  service.lastLatencyMs = result.latencyMs;
  service.lastError = result.error;
  service.consecutiveFailures = result.status === "down" ? (service.consecutiveFailures || 0) + 1 : 0;
  service.lastCheckedAt = checkedAt;
  service.nextCheckAt = new Date(checkedAt.getTime() + service.intervalMinutes * 60_000);

  if (service.url.startsWith("http://")) {
    service.tlsDaysRemaining = null;
    service.tlsIssuer = null;
  } else if (result.tlsDaysRemaining !== null) {
    service.tlsDaysRemaining = result.tlsDaysRemaining;
    service.tlsIssuer = result.tlsIssuer;
  }

  await service.save();

  // Manage real MongoDB incident lifecycle
  let activeIncident = await Incident.findOne({ service: service._id, status: "open" }).sort({ startedAt: -1 });
  let incidentEvent = null;

  if (result.status === "up") {
    if (activeIncident) {
      activeIncident.status = "resolved";
      activeIncident.resolvedAt = checkedAt;
      activeIncident.durationSeconds = Math.max(1, Math.round((checkedAt.getTime() - activeIncident.startedAt.getTime()) / 1000));
      await activeIncident.save();
      incidentEvent = { name: "incident:resolved", payload: activeIncident.toObject() };
      activeIncident = null;
    }
  } else if (!activeIncident) {
    activeIncident = await Incident.create({
      service: service._id,
      serviceName: service.name,
      serviceUrl: service.url,
      type: result.status,
      status: "open",
      startedAt: checkedAt,
      reason: result.error || (result.status === "down" ? "Endpoint unreachable" : "Latency threshold exceeded"),
      statusCode: result.statusCode
    });
    incidentEvent = { name: "incident:opened", payload: activeIncident.toObject() };
  } else {
    let changed = false;
    if (result.status === "down" && activeIncident.type === "degraded") {
      activeIncident.type = "down";
      changed = true;
    }
    if (result.error && result.error !== activeIncident.reason) {
      activeIncident.reason = result.error;
      changed = true;
    }
    if (result.statusCode !== activeIncident.statusCode) {
      activeIncident.statusCode = result.statusCode;
      changed = true;
    }
    if (changed) {
      await activeIncident.save();
      incidentEvent = { name: "incident:updated", payload: activeIncident.toObject() };
    }
  }

  const checksSince = new Date(checkedAt.getTime() - 24 * 60 * 60 * 1000);
  const recentChecks = await Check.find({ service: service._id, checkedAt: { $gte: checksSince } })
    .select("status latencyMs")
    .lean();
  const detailedStats = summarizeChecksDetailed(recentChecks);

  const checkPayload = {
    _id: String(checkDoc._id),
    serviceId: service.id,
    serviceName: service.name,
    status: result.status,
    statusCode: result.statusCode,
    latencyMs: result.latencyMs,
    error: result.error,
    source,
    tlsDaysRemaining: service.tlsDaysRemaining,
    tlsIssuer: service.tlsIssuer,
    consecutiveFailures: service.consecutiveFailures,
    stats: detailedStats,
    openIncident: activeIncident ? activeIncident.toObject() : null,
    checkedAt
  };

  io?.emit("check:completed", checkPayload);

  if (previousStatus !== "unknown" && previousStatus !== result.status) {
    io?.emit("service:status-changed", {
      serviceId: service.id,
      serviceName: service.name,
      previousStatus,
      status: result.status,
      statusCode: result.statusCode,
      error: result.error,
      checkedAt
    });
  }

  if (incidentEvent) {
    io?.emit(incidentEvent.name, incidentEvent.payload);
  }

  return checkPayload;
}

