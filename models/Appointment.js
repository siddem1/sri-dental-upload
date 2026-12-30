const mongoose = require("mongoose");

const appointmentStatuses = [
  "Pending Admin Review",
  "Awaiting Customer Confirmation",
  "Confirmed",
  "Reschedule Requested",
  "Checked In",
  "Completed",
  "Cancelled",
  "No-show",
];

const statusHistorySchema = new mongoose.Schema(
  {
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    changedAt: { type: Date, default: Date.now },
    actorType: { type: String, enum: ["admin", "customer", "system"], required: true },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    notes: { type: String, maxlength: 500, default: "" },
  },
  { _id: false }
);

const proposalSchema = new mongoose.Schema(
  {
    proposalId: { type: String, required: true },
    date: { type: String, required: true },
    time: { type: String, required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    durationMinutes: { type: Number, min: 5, max: 480, default: null },
    dentistId: { type: mongoose.Schema.Types.ObjectId, ref: "Dentist", required: true },
    resourceId: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    tokenHash: { type: String, required: true, select: false },
    responseStatus: {
      type: String,
      enum: ["offered", "accepted", "declined", "expired"],
      default: "offered",
    },
    respondedAt: { type: Date, default: null },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    referenceId: { type: String, unique: true, sparse: true, index: true },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      default: null,
      index: true,
    },
    patientName: {
      type: String,
      required: [true, "Patient name is required"],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    phone: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
      validate: {
        validator: (value) => /^\+[1-9]\d{7,14}$/.test(value) || /^[6-9]\d{9}$/.test(value),
        message: "Enter a valid phone number including country code",
      },
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email"],
    },
    treatment: {
      type: String,
      required: true,
      enum: [
        "General Checkup",
        "General Dentistry",
        "Teeth Cleaning",
        "Cosmetic Dentistry",
        "Root Canal Treatment",
        "Dental Implants",
        "Orthodontics",
        "Braces",
        "Teeth Whitening",
        "Tooth Extraction",
        "Other",
      ],
    },
    requestedDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    requestedTime: { type: String, trim: true, maxlength: 40 },
    requestedStartAt: { type: Date, default: null },
    appointmentDate: { type: String, required: true },
    appointmentTime: { type: String, required: true },
    confirmedDate: { type: String, default: null },
    confirmedTime: { type: String, default: null },
    confirmedStartAt: { type: Date, default: null },
    confirmedEndAt: { type: Date, default: null },
    durationMinutes: { type: Number, min: 5, max: 480, default: null },
    dentistId: { type: mongoose.Schema.Types.ObjectId, ref: "Dentist", default: null },
    resourceId: { type: String, default: null },
    message: { type: String, trim: true, maxlength: 500, default: "" },
    privacyConsentAt: { type: Date, default: null },
    whatsappConsent: { type: Boolean, default: false },
    whatsappConsentAt: { type: Date, default: null },
    privacyNoticeVersion: { type: String, maxlength: 40, default: null },
    status: {
      type: String,
      enum: [...appointmentStatuses, "Pending"],
      default: "Pending Admin Review",
    },
    statusHistory: { type: [statusHistorySchema], default: [] },
    proposals: { type: [proposalSchema], default: [] },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    completedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    noShowAt: { type: Date, default: null },
    noShowBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_document, returned) {
        returned.proposals?.forEach((proposal) => delete proposal.tokenHash);
        return returned;
      },
    },
  }
);

appointmentSchema.index({ status: 1, createdAt: -1 });
appointmentSchema.index({ confirmedStartAt: 1, confirmedEndAt: 1 });
appointmentSchema.index({ dentistId: 1, confirmedStartAt: 1 });
appointmentSchema.index({ "proposals.dentistId": 1, "proposals.startAt": 1 });

module.exports = mongoose.models.Appointment || mongoose.model("Appointment", appointmentSchema);
module.exports.appointmentStatuses = appointmentStatuses;
