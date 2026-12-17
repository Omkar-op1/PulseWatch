import mongoose from "mongoose";

const incidentSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true, index: true },
    serviceName: { type: String, required: true, trim: true, maxlength: 60 },
    serviceUrl: { type: String, default: "", maxlength: 2048 },
    type: { type: String, enum: ["down", "degraded"], required: true },
    status: { type: String, enum: ["open", "resolved"], default: "open", index: true },
    startedAt: { type: Date, required: true, default: Date.now },
    resolvedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: null, min: 0 },
    reason: { type: String, default: null, maxlength: 240 },
    statusCode: { type: Number, default: null },
    acknowledged: { type: Boolean, default: false },
    note: { type: String, trim: true, maxlength: 500, default: "" }
  },
  { timestamps: true }
);

incidentSchema.index({ status: 1, startedAt: -1 });
incidentSchema.index({ service: 1, status: 1 });
incidentSchema.index({ startedAt: -1 });

export default mongoose.model("Incident", incidentSchema);

