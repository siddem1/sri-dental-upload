const mongoose = require("mongoose");
const clinicServices = [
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
];

const clinicSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "clinic" },
    timezone: { type: String, default: "Asia/Kolkata" },
    workingHours: {
      type: [
        new mongoose.Schema(
          {
            dayOfWeek: { type: Number, min: 0, max: 6, required: true },
            isOpen: { type: Boolean, default: false },
            startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "09:00" },
            endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "18:00" },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    holidays: { type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }], default: [] },
    resources: {
      type: [
        new mongoose.Schema(
          {
            resourceId: { type: String, required: true, trim: true, maxlength: 80 },
            name: { type: String, required: true, trim: true, maxlength: 100 },
            isActive: { type: Boolean, default: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    defaultAppointmentDurationMinutes: { type: Number, min: 5, max: 480, default: 30 },
    serviceDurations: {
      type: [
        new mongoose.Schema(
          {
            service: { type: String, required: true, enum: clinicServices, trim: true, maxlength: 100 },
            durationMinutes: { type: Number, min: 5, max: 480, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    proposalHoldMinutes: { type: Number, min: 5, max: 10080, default: 120 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.ClinicSettings || mongoose.model("ClinicSettings", clinicSettingsSchema);
