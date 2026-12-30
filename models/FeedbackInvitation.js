const mongoose = require("mongoose");

const feedbackInvitationSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: true,
      unique: true,
    },
    appointmentReferenceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      default: null,
    },
    tokenHash: { type: String, required: true, unique: true, select: false },
    issuedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    replacementCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true }
);

feedbackInvitationSchema.index({ expiresAt: 1 });

module.exports = mongoose.models.FeedbackInvitation ||
  mongoose.model("FeedbackInvitation", feedbackInvitationSchema);
