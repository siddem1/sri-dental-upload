const Appointment = require("../models/Appointment");
const ClinicSettings = require("../models/ClinicSettings");
const { parseDateTime, dayOfWeek, isValidDateKey } = require("./dateTime");

const DEFAULT_HOURS = Array.from({ length: 7 }, (_, day) => ({
  dayOfWeek: day,
  isOpen: day >= 1 && day <= 6,
  startTime: "09:00",
  endTime: "18:00",
}));

async function getClinicSettings() {
  return ClinicSettings.findOneAndUpdate(
    { _id: "clinic" },
    {
      $setOnInsert: {
        timezone: "Asia/Kolkata",
        workingHours: DEFAULT_HOURS,
        defaultAppointmentDurationMinutes: 30,
        proposalHoldMinutes: 120,
        holidays: [],
        resources: [],
        serviceDurations: [],
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
}

function getDuration(settings, service, dentist) {
  if (dentist && dentist.appointmentDurationMinutes) {
    return dentist.appointmentDurationMinutes;
  }
  const serviceDuration = (settings.serviceDurations || []).find((item) => item.service === service);
  return serviceDuration?.durationMinutes || settings.defaultAppointmentDurationMinutes;
}

function getWorkingHours(settings, date) {
  const day = dayOfWeek(date);
  return (settings.workingHours || []).find((hours) => hours.dayOfWeek === day && hours.isOpen);
}

function isDentistAvailable(dentist, date, time, endTime) {
  if (!dentist || !dentist.isActive) return false;
  if ((dentist.holidays || []).includes(date) || (dentist.unavailableDates || []).includes(date)) return false;
  if (dentist.availableDates?.length && !dentist.availableDates.includes(date)) return false;

  const workingDays = dentist.workingDays || [];
  const workday = workingDays.find((item) => item.dayOfWeek === dayOfWeek(date));
  if (
    workingDays.length &&
    (!workday || !workday.isWorking || time < workday.startTime || endTime > workday.endTime)
  ) {
    return false;
  }

  return !(dentist.blockedSlots || []).some(
    (slot) => slot.date === date && slot.startTime < endTime && slot.endTime > time
  );
}

function assertWithinClinicHours(settings, date, time, durationMinutes) {
  if (!isValidDateKey(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    const error = new Error("Enter a valid appointment date and time.");
    error.statusCode = 400;
    throw error;
  }

  if ((settings.holidays || []).includes(date)) {
    const error = new Error("The clinic is closed on this date.");
    error.statusCode = 409;
    throw error;
  }

  const hours = getWorkingHours(settings, date);
  const startMinutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const endMinutes = startMinutes + durationMinutes;
  const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  if (!hours || time < hours.startTime || endMinutes > 24 * 60 || endTime > hours.endTime) {
    const error = new Error("The selected time is outside clinic working hours.");
    error.statusCode = 409;
    throw error;
  }

  return { endTime, startAt: parseDateTime(date, time, settings.timezone) };
}

async function assertSlotAvailable({
  appointmentId,
  date,
  time,
  durationMinutes,
  dentist,
  resourceId,
  settings,
  session,
}) {
  const { endTime, startAt } = assertWithinClinicHours(settings, date, time, durationMinutes);
  const endAt = new Date(startAt.getTime() + durationMinutes * 60000);
  if (startAt <= new Date()) {
    const error = new Error("Choose a future appointment time.");
    error.statusCode = 409;
    throw error;
  }

  if (!isDentistAvailable(dentist, date, time, endTime)) {
    const error = new Error("The selected dentist is unavailable for this date or time.");
    error.statusCode = 409;
    throw error;
  }

  const resources = settings.resources || [];
  const resource = resourceId
    ? resources.find((item) => item.resourceId === resourceId && item.isActive)
    : null;
  if (resourceId && !resource) {
    const error = new Error("The selected room or resource is unavailable.");
    error.statusCode = 409;
    throw error;
  }
  if (resources.some((item) => item.isActive) && !resourceId) {
    const error = new Error("Select an available clinic room or resource.");
    error.statusCode = 400;
    throw error;
  }

  const overlap = {
    $lt: endAt,
  };
  const filter = {
    _id: appointmentId ? { $ne: appointmentId } : { $exists: true },
    $or: [
      {
        status: { $in: ["Confirmed", "Checked In", "Completed", "No-show", "Awaiting Customer Confirmation", "Reschedule Requested"] },
        confirmedStartAt: { $lt: endAt },
        confirmedEndAt: { $gt: startAt },
        dentistId: dentist._id,
      },
      {
        proposals: {
          $elemMatch: {
            responseStatus: "offered",
            expiresAt: { $gt: new Date() },
            startAt: overlap,
            endAt: { $gt: startAt },
            dentistId: dentist._id,
          },
        },
      },
    ],
  };
  if (resourceId) {
    filter.$or = [
      ...filter.$or,
      {
        status: { $in: ["Confirmed", "Checked In", "Completed", "No-show", "Awaiting Customer Confirmation", "Reschedule Requested"] },
        confirmedStartAt: { $lt: endAt },
        confirmedEndAt: { $gt: startAt },
        resourceId,
      },
      {
        proposals: {
          $elemMatch: {
            responseStatus: "offered",
            expiresAt: { $gt: new Date() },
            startAt: overlap,
            endAt: { $gt: startAt },
            resourceId,
          },
        },
      },
    ];
  }

  let query = Appointment.exists(filter);
  if (session) query = query.session(session);
  if (await query) {
    const error = new Error("The selected dentist or room is already reserved for this time.");
    error.statusCode = 409;
    throw error;
  }

  return { startAt, endAt, endTime };
}

function reservationLockKeys(date, dentistId, resourceId) {
  const keys = [`schedule:dentist:${dentistId}:${date}`];
  if (resourceId) keys.push(`schedule:resource:${resourceId}:${date}`);
  return keys;
}

module.exports = {
  DEFAULT_HOURS,
  getClinicSettings,
  getDuration,
  getWorkingHours,
  isDentistAvailable,
  assertWithinClinicHours,
  assertSlotAvailable,
  reservationLockKeys,
};
