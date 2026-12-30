const ClinicSettings = require("../models/ClinicSettings");
const AuditLog = require("../models/AuditLog");
const { getClinicSettings } = require("../services/appointmentWorkflow");
const { isValidDateKey } = require("../services/dateTime");

const editableFields = [
  "timezone",
  "workingHours",
  "holidays",
  "resources",
  "defaultAppointmentDurationMinutes",
  "serviceDurations",
  "proposalHoldMinutes",
];

function settingsForPublic(settings) {
  return {
    timezone: settings.timezone,
    workingHours: settings.workingHours,
    holidays: settings.holidays,
    defaultAppointmentDurationMinutes: settings.defaultAppointmentDurationMinutes,
    serviceDurations: settings.serviceDurations,
  };
}

exports.getPublicSettings = async (req, res) => {
  try {
    const settings = await getClinicSettings();
    return res.json({ success: true, settings: settingsForPublic(settings) });
  } catch (error) {
    console.error("Public clinic settings retrieval failed:", error.name);
    return res.status(500).json({ success: false, message: "Unable to retrieve clinic hours." });
  }
};

exports.getSettings = async (req, res) => {
  try {
    const settings = await getClinicSettings();
    return res.json({ success: true, settings });
  } catch (error) {
    console.error("Clinic settings retrieval failed:", error.name);
    return res.status(500).json({ success: false, message: "Unable to retrieve clinic settings." });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Clinic settings must be an object." });
    }
    const updates = Object.fromEntries(
      Object.entries(req.body).filter(([key]) => editableFields.includes(key))
    );
    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: "No configurable settings were supplied." });
    }
    if (updates.timezone) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: updates.timezone });
      } catch {
        return res.status(400).json({ success: false, message: "Enter a valid IANA timezone." });
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, "resources")) {
      if (!Array.isArray(updates.resources)) {
        return res.status(400).json({ success: false, message: "Resources must be a list." });
      }
      if (updates.resources.some((resource) => !resource || typeof resource !== "object")) {
        return res.status(400).json({ success: false, message: "Each resource must be an object." });
      }
      const ids = updates.resources.map((resource) => resource.resourceId);
      if (ids.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(ids.map((id) => id.trim())).size !== ids.length) {
        return res.status(400).json({ success: false, message: "Each room/resource needs a unique identifier." });
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, "workingHours")) {
      if (!Array.isArray(updates.workingHours)) {
        return res.status(400).json({ success: false, message: "Working hours must be a list." });
      }
      if (updates.workingHours.some((day) => !day || typeof day !== "object")) {
        return res.status(400).json({ success: false, message: "Each working-hours entry must be an object." });
      }
      const days = updates.workingHours.map((day) => day.dayOfWeek);
      if (new Set(days).size !== days.length) {
        return res.status(400).json({ success: false, message: "Each weekday can only be configured once." });
      }
      for (const day of updates.workingHours) {
        if (day.isOpen && day.startTime >= day.endTime) {
          return res.status(400).json({ success: false, message: "Each open day must end after it starts." });
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, "serviceDurations")) {
      if (!Array.isArray(updates.serviceDurations)) {
        return res.status(400).json({ success: false, message: "Service durations must be a list." });
      }
      if (updates.serviceDurations.some((item) => !item || typeof item !== "object")) {
        return res.status(400).json({ success: false, message: "Each service duration must be an object." });
      }
      const services = updates.serviceDurations.map((item) => item.service);
      if (services.some((service) => typeof service !== "string" || !service.trim()) ||
        new Set(services.map((service) => service.trim())).size !== services.length) {
        return res.status(400).json({ success: false, message: "Service duration entries must have unique service names." });
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, "holidays") &&
      (!Array.isArray(updates.holidays) || updates.holidays.some((date) => !isValidDateKey(date)))) {
      return res.status(400).json({ success: false, message: "Clinic holidays must be valid calendar dates." });
    }
    const current = await getClinicSettings();
    const previousValues = Object.fromEntries(
      Object.keys(updates).map((key) => [key, current[key]])
    );
    const settings = await ClinicSettings.findByIdAndUpdate(
      "clinic",
      { $set: { ...updates, updatedBy: req.admin._id } },
      { returnDocument: "after", runValidators: true }
    );
    await AuditLog.create({
      actorId: req.admin._id,
      action: "clinic_settings.updated",
      entityType: "clinic_settings",
      entityId: "clinic",
      previousValues,
      updatedValues: updates,
    });
    return res.json({ success: true, settings, message: "Clinic settings updated." });
  } catch (error) {
    const status = error.name === "ValidationError" ? 400 : 500;
    if (status === 500) console.error("Clinic settings update failed:", error.name);
    return res.status(status).json({
      success: false,
      message: status === 400 ? error.message : "Unable to update clinic settings.",
    });
  }
};
