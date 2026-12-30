const mongoose = require("mongoose");
const Dentist = require("../models/Dentist");
const Appointment = require("../models/Appointment");
const AuditLog = require("../models/AuditLog");
const { isValidDateKey } = require("../services/dateTime");

const editableFields = [
  "name",
  "specialization",
  "phone",
  "email",
  "workingDays",
  "availableDates",
  "unavailableDates",
  "holidays",
  "blockedSlots",
  "appointmentDurationMinutes",
  "isActive",
];

function validateDentistSchedule(values) {
  if (values.workingDays !== undefined) {
    if (!Array.isArray(values.workingDays)) return "Working days must be a list.";
    const days = values.workingDays.map((item) => item?.dayOfWeek);
    if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(days).size !== days.length) {
      return "Each working weekday must be configured once.";
    }
    if (values.workingDays.some((item) => item?.isWorking &&
      (!item.startTime || !item.endTime || item.startTime >= item.endTime))) {
      return "Each working day must end after it starts.";
    }
  }
  if (values.blockedSlots !== undefined) {
    if (!Array.isArray(values.blockedSlots)) return "Blocked time slots must be a list.";
    if (values.blockedSlots.some((slot) => !slot || !isValidDateKey(slot.date) ||
      !slot.startTime || !slot.endTime || slot.startTime >= slot.endTime)) {
      return "Each blocked slot needs a valid date and end time after its start.";
    }
  }
  for (const key of ["availableDates", "unavailableDates", "holidays"]) {
    if (values[key] !== undefined &&
      (!Array.isArray(values[key]) || values[key].some((date) => !isValidDateKey(date)))) {
      return "Available dates, unavailable dates and holidays must be valid calendar dates.";
    }
  }
  return "";
}

function publicError(res, error) {
  const status = error.statusCode ||
    (["ValidationError", "CastError"].includes(error.name) ? 400 : 500);
  if (status >= 500) console.error("Dentist management failed:", error.name);
  return res.status(status).json({
    success: false,
    message: status >= 500 ? "Unable to update dentist information." : error.message,
  });
}

exports.listDentists = async (req, res) => {
  try {
    const filter = {};
    if (req.query.active !== "all") filter.isActive = req.query.active !== "false";
    const dentists = await Dentist.find(filter).sort({ name: 1 }).lean();
    const dentistIds = dentists.map((dentist) => dentist._id);
    const counts = await Appointment.aggregate([
      { $match: { dentistId: { $in: dentistIds }, status: { $in: ["Confirmed", "Checked In"] } } },
      { $group: { _id: "$dentistId", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((item) => [String(item._id), item.count]));
    return res.json({
      success: true,
      dentists: dentists.map((dentist) => ({
        ...dentist,
        assignedAppointments: countMap.get(String(dentist._id)) || 0,
      })),
    });
  } catch (error) {
    return publicError(res, error);
  }
};

exports.createDentist = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Dentist details must be an object." });
    }
    const scheduleError = validateDentistSchedule(req.body);
    if (scheduleError) return res.status(400).json({ success: false, message: scheduleError });
    const dentist = await Dentist.create(req.body);
    await AuditLog.create({
      actorId: req.admin._id,
      action: "dentist.created",
      entityType: "dentist",
      entityId: String(dentist._id),
      updatedValues: { name: dentist.name, specialization: dentist.specialization },
    });
    return res.status(201).json({ success: true, dentist });
  } catch (error) {
    return publicError(res, error);
  }
};

exports.updateDentist = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Dentist updates must be an object." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid dentist ID." });
    }
    const updates = Object.fromEntries(
      Object.entries(req.body).filter(([key]) => editableFields.includes(key))
    );
    if (updates.isActive === false) {
      return res.status(400).json({
        success: false,
        message: "Use the deactivate action so assigned appointments can be checked.",
      });
    }
    const scheduleError = validateDentistSchedule(updates);
    if (scheduleError) return res.status(400).json({ success: false, message: scheduleError });
    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: "No editable dentist fields were supplied." });
    }
    const dentist = await Dentist.findById(req.params.id);
    if (!dentist) return res.status(404).json({ success: false, message: "Dentist not found." });
    const previousValues = Object.fromEntries(Object.keys(updates).map((key) => [key, dentist[key]]));
    Object.assign(dentist, updates);
    await dentist.save();
    await AuditLog.create({
      actorId: req.admin._id,
      action: "dentist.updated",
      entityType: "dentist",
      entityId: String(dentist._id),
      previousValues,
      updatedValues: updates,
    });
    return res.json({ success: true, dentist });
  } catch (error) {
    return publicError(res, error);
  }
};

exports.deactivateDentist = async (req, res) => {
  try {
    const dentist = await Dentist.findById(req.params.id);
    if (!dentist) return res.status(404).json({ success: false, message: "Dentist not found." });
    const activeAppointments = await Appointment.countDocuments({
      dentistId: dentist._id,
      status: { $in: ["Confirmed", "Checked In"] },
      confirmedEndAt: { $gt: new Date() },
    });
    if (activeAppointments) {
      return res.status(409).json({
        success: false,
        message: "Reassign upcoming appointments before deactivating this dentist.",
      });
    }
    const wasActive = dentist.isActive;
    dentist.isActive = false;
    await dentist.save();
    await AuditLog.create({
      actorId: req.admin._id,
      action: "dentist.deactivated",
      entityType: "dentist",
      entityId: String(dentist._id),
      previousValues: { isActive: wasActive },
      updatedValues: { isActive: false },
    });
    return res.json({ success: true, dentist });
  } catch (error) {
    return publicError(res, error);
  }
};

exports.getDentistAppointments = async (req, res) => {
  try {
    const dentist = await Dentist.findById(req.params.id).select("_id");
    if (!dentist) return res.status(404).json({ success: false, message: "Dentist not found." });
    const appointments = await Appointment.find({ dentistId: dentist._id })
      .select("-proposals.tokenHash")
      .sort({ confirmedStartAt: 1 })
      .limit(500)
      .lean();
    return res.json({ success: true, appointments });
  } catch (error) {
    return publicError(res, error);
  }
};
