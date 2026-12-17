import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    group: { type: String, trim: true, maxlength: 40, default: "General" },
    tags: { type: [String], default: [] },
    method: { type: String, enum: ["GET", "HEAD"], default: "GET" },
    expectedStatus: { type: Number, min: 100, max: 599, default: null },
    latencyThresholdMs: { type: Number, min: 100, max: 5000, default: 1500 },
    timeoutMs: { type: Number, min: 1000, max: 5000, default: 5000 },
    intervalMinutes: { type: Number, required: true, min: 1, max: 1440 },
    active: { type: Boolean, default: true },
    starred: { type: Boolean, default: false },
    lastStatus: { type: String, enum: ["up", "degraded", "down", "unknown"], default: "unknown" },
    lastStatusCode: { type: Number, default: null },
    lastLatencyMs: { type: Number, default: null },
    lastError: { type: String, default: null, maxlength: 240 },
    consecutiveFailures: { type: Number, default: 0, min: 0 },
    tlsDaysRemaining: { type: Number, default: null },
    tlsIssuer: { type: String, default: null, maxlength: 120 },
    lastCheckedAt: { type: Date, default: null },
    nextCheckAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

serviceSchema.index({ active: 1, nextCheckAt: 1 });
serviceSchema.index({ group: 1 });

export default mongoose.model("Service", serviceSchema);
