const mongoose = require("mongoose");

const retryHistorySchema = new mongoose.Schema(
  {
    attemptedAt: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      enum: ["SIMULATED", "MOCK_FAILED", "LOG_ERROR"],
      required: true,
    },
  },
  { _id: false }
);

const whatsAppLogSchema = new mongoose.Schema(
  {
    eventKey: { type: String, required: true, unique: true, index: true },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: true,
      index: true,
    },
    referenceId: { type: String, trim: true, maxlength: 100, default: "" },
    maskedMobile: { type: String, trim: true, maxlength: 30, default: "" },
    notificationType: { type: String, required: true, index: true },
    messagePreview: { type: String, maxlength: 300, default: "" },
    status: {
      type: String,
      enum: ["SIMULATED", "MOCK_FAILED", "LOG_ERROR", "RETRYING"],
      default: "SIMULATED",
      index: true,
    },
    expiresAt: { type: Date, default: null, index: true },
    retryCount: { type: Number, min: 0, max: 3, default: 0 },
    retryHistory: { type: [retryHistorySchema], default: [] },
    lastAttemptAt: { type: Date, default: null },
  },
  { timestamps: true }
);

whatsAppLogSchema.index({ createdAt: -1 });
whatsAppLogSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.WhatsAppLog ||
  mongoose.model("WhatsAppLog", whatsAppLogSchema);
