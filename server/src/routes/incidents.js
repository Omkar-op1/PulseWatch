import { Router } from "express";
import mongoose from "mongoose";
import Incident from "../models/Incident.js";

const router = Router();

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

router.get("/", async (request, response) => {
  const filter = {};
  if (request.query.status === "open" || request.query.status === "resolved") {
    filter.status = request.query.status;
  }
  if (typeof request.query.serviceId === "string" && isValidId(request.query.serviceId)) {
    filter.service = request.query.serviceId;
  }

  const limitRaw = Number(request.query.limit);
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 200 ? limitRaw : 100;

  const [incidents, openCount, resolvedCount, resolvedDurations] = await Promise.all([
    Incident.find(filter).sort({ status: 1, startedAt: -1 }).limit(limit).lean(),
    Incident.countDocuments({ status: "open" }),
    Incident.countDocuments({ status: "resolved" }),
    Incident.find({ status: "resolved", durationSeconds: { $ne: null } })
      .sort({ resolvedAt: -1 })
      .limit(50)
      .select("durationSeconds")
      .lean()
  ]);

  const mttrSeconds = resolvedDurations.length
    ? Math.round(resolvedDurations.reduce((sum, item) => sum + item.durationSeconds, 0) / resolvedDurations.length)
    : null;

  response.json({
    incidents,
    summary: {
      open: openCount,
      resolved: resolvedCount,
      total: openCount + resolvedCount,
      mttrSeconds
    }
  });
});

router.patch("/:id", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid incident ID." });
  const update = {};
  if (request.body?.acknowledged !== undefined) {
    if (typeof request.body.acknowledged !== "boolean") {
      return response.status(400).json({ error: "acknowledged must be a boolean." });
    }
    update.acknowledged = request.body.acknowledged;
  }
  if (request.body?.note !== undefined) {
    if (typeof request.body.note !== "string" || request.body.note.length > 500) {
      return response.status(400).json({ error: "Note must be 500 characters or fewer." });
    }
    update.note = request.body.note.trim();
  }
  if (!Object.keys(update).length) {
    return response.status(400).json({ error: "Provide acknowledged or note to update." });
  }

  const incident = await Incident.findByIdAndUpdate(request.params.id, update, { new: true, runValidators: true }).lean();
  if (!incident) return response.status(404).json({ error: "Incident not found." });

  request.app.get("io")?.emit("incident:updated", incident);
  response.json(incident);
});

router.delete("/:id", async (request, response) => {
  if (!isValidId(request.params.id)) return response.status(400).json({ error: "Invalid incident ID." });
  const incident = await Incident.findById(request.params.id);
  if (!incident) return response.status(404).json({ error: "Incident not found." });
  if (incident.status === "open") {
    return response.status(409).json({ error: "Cannot delete an active incident while the service is still affected." });
  }
  await incident.deleteOne();
  request.app.get("io")?.emit("services:updated");
  response.status(204).end();
});

export default router;

