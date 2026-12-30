const mongoose = require("mongoose");

const patientSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    normalizedName: {
      type: String,
      required: true,
      select: false,
    },
    phone: {
      type: String,
      required: true,
      match: /^\+[1-9]\d{7,14}$/,
    },
    normalizedPhone: {
      type: String,
      required: true,
      select: false,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
      match: [/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address"],
    },
    normalizedEmail: {
      type: String,
      default: "",
      select: false,
    },
    privacyConsentAt: { type: Date, default: null },
    whatsappConsent: { type: Boolean, default: false },
    whatsappConsentAt: { type: Date, default: null },
    identityReviewStatus: {
      type: String,
      enum: ["clear", "pending", "resolved_distinct", "merged"],
      default: "clear",
    },
    possibleDuplicatePatientIds: [
      { type: mongoose.Schema.Types.ObjectId, ref: "Patient" },
    ],
    mergedInto: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      default: null,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

patientSchema.index({ normalizedPhone: 1, normalizedName: 1 });
patientSchema.index({ normalizedEmail: 1 });
patientSchema.index({ identityReviewStatus: 1, createdAt: -1 });
patientSchema.index({ mergedInto: 1 });

module.exports = mongoose.models.Patient || mongoose.model("Patient", patientSchema);
