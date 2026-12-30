const mongoose = require("mongoose");

const workingDaySchema = new mongoose.Schema(
  {
    dayOfWeek: { type: Number, min: 0, max: 6, required: true },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
    endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
    isWorking: { type: Boolean, default: true },
  },
  { _id: false }
);

const blockedSlotSchema = new mongoose.Schema(
  {
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
    endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
    reason: { type: String, trim: true, maxlength: 200, default: "" },
  },
  { _id: false }
);

const dentistSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    specialization: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, maxlength: 20, default: "" },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
      validate: {
        validator: (value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
        message: "Enter a valid email address",
      },
    },
    workingDays: { type: [workingDaySchema], default: [] },
    availableDates: { type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }], default: [] },
    unavailableDates: { type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }], default: [] },
    holidays: { type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }], default: [] },
    blockedSlots: { type: [blockedSlotSchema], default: [] },
    appointmentDurationMinutes: { type: Number, min: 5, max: 480, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

dentistSchema.index({ isActive: 1, name: 1 });

module.exports = mongoose.models.Dentist || mongoose.model("Dentist", dentistSchema);
