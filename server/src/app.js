import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import { getClientOrigins } from "./cors.js";
import Check from "./models/Check.js";
import Incident from "./models/Incident.js";
import Service from "./models/Service.js";
import { validateTargetUrl } from "./monitoring/safeUrl.js";
import analyticsRouter from "./routes/analytics.js";
import incidentsRouter from "./routes/incidents.js";
import servicesRouter from "./routes/services.js";
import statusRouter from "./routes/status.js";

export function createApp(io) {
  const app = express();
  app.set("io", io);
  app.use(cors({ origin: getClientOrigins() }));
  app.use(express.json({ limit: "32kb" }));

  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));

  app.get("/api/health/details", async (_request, response) => {
    const dbReady = mongoose.connection.readyState === 1;
    let counts = { services: 0, checks: 0, openIncidents: 0 };
    if (dbReady) {
      const [services, checks, openIncidents] = await Promise.all([
        Service.countDocuments(),
        Check.estimatedDocumentCount(),
        Incident.countDocuments({ status: "open" })
      ]);
      counts = { services, checks, openIncidents };
    }
    response.json({
      status: dbReady ? "ok" : "degraded",
      database: dbReady ? "connected" : "disconnected",
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      retentionDays: 90,
      pollCycleSeconds: 15,
      maxTimeoutMs: 5000,
      counts
    });
  });

  app.post("/api/validate-url", async (request, response) => {
    const rawUrl = request.body?.url;
    if (typeof rawUrl !== "string" || !rawUrl.trim() || rawUrl.length > 2048) {
      return response.status(400).json({ valid: false, error: "Enter a valid URL (up to 2048 characters)." });
    }
    try {
      const { url, addresses } = await validateTargetUrl(rawUrl.trim());
      return response.json({
        valid: true,
        normalizedUrl: url.toString(),
        protocol: url.protocol.replace(":", "").toUpperCase(),
        addressCount: addresses.length
      });
    } catch (error) {
      return response.status(400).json({ valid: false, error: error.message });
    }
  });

  app.use("/api/services", servicesRouter);
  app.use("/api/incidents", incidentsRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/status", statusRouter);

  app.use((request, response) => response.status(404).json({ error: `Route not found: ${request.method} ${request.path}` }));
  app.use((error, _request, response, _next) => {
    console.error("Request failed:", error);
    const statusCode = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
    response.status(statusCode).json({
      error: statusCode === 500 ? "An unexpected server error occurred." : error.message
    });
  });

  return app;
}
