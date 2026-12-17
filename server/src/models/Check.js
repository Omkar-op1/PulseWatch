import mongoose from "mongoose";

const checkSchema = new mongoose.Schema({
  service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true, index: true },
  status: { type: String, enum: ["up", "degraded", "down"], required: true },
  statusCode: { type: Number, default: null },
  latencyMs: { type: Number, required: true, min: 0 },
  error: { type: String, default: null, maxlength: 240 },
  source: { type: String, enum: ["scheduled", "manual"], default: "scheduled" },
  tlsDaysRemaining: { type: Number, default: null },
  checkedAt: { type: Date, default: Date.now }
});

checkSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });
checkSchema.index({ service: 1, checkedAt: -1 });

export default mongoose.model("Check", checkSchema);
