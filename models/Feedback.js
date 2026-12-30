const mongoose = require("mongoose");

const feedbackSchema = new mongoose.Schema(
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
      unique: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      default: null,
    },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comments: { type: String, trim: true, maxlength: 1000, default: "" },
    submittedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

feedbackSchema.index({ submittedAt: -1 });
feedbackSchema.index({ rating: 1, submittedAt: -1 });

module.exports = mongoose.models.Feedback || mongoose.model("Feedback", feedbackSchema);
