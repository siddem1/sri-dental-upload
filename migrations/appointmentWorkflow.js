const { randomBytes } = require("node:crypto");
const Appointment = require("../models/Appointment");
const { parseDateTime, isValidDateKey } = require("../services/dateTime");
const { getClinicSettings } = require("../services/appointmentWorkflow");

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

async function removeLegacyPendingSlotIndex() {
  const indexes = await Appointment.collection.indexes().catch((error) => {
    if (error.codeName === "NamespaceNotFound") return [];
    throw error;
  });
  const legacyIndex = indexes.find(
    (index) =>
      index.unique &&
      index.key?.appointmentDate === 1 &&
      index.key?.appointmentTime === 1
  );
  if (legacyIndex) {
    await Appointment.collection.dropIndex(legacyIndex.name);
    console.log("Removed the legacy pending-preference uniqueness constraint.");
  }
}

async function migrateLegacyAppointments() {
  const settings = await getClinicSettings();
  const cursor = Appointment.collection.find({});
  let migrated = 0;

  for await (const document of cursor) {
    const changes = {};
    const date = document.requestedDate || document.appointmentDate;
    const time = document.requestedTime || document.appointmentTime;
    const status = !document.status || document.status === "Pending"
      ? "Pending Admin Review"
      : document.status;

    if (!document.referenceId) {
      changes.referenceId = `SD-${randomBytes(6).toString("hex").toUpperCase()}`;
    }
    if (!document.requestedDate && typeof date === "string" && datePattern.test(date)) {
      changes.requestedDate = date;
    }
    if (!document.requestedTime && typeof time === "string") {
      changes.requestedTime = time;
    }
    if (status !== document.status) changes.status = status;
    if (!document.statusHistory) {
      changes.statusHistory = [{
        fromStatus: null,
        toStatus: status || "Pending Admin Review",
        changedAt: document.createdAt || new Date(),
        actorType: "system",
        notes: "Legacy appointment status migration",
      }];
    }

    if (
      !document.confirmedStartAt &&
      ["Confirmed", "Checked In", "Completed", "No-show"].includes(status) &&
      isValidDateKey(date) &&
      timePattern.test(time || "")
    ) {
      const startAt = parseDateTime(date, time, settings.timezone);
      const durationMinutes = settings.defaultAppointmentDurationMinutes;
      changes.confirmedDate = document.confirmedDate || date;
      changes.confirmedTime = document.confirmedTime || time;
      changes.confirmedStartAt = startAt;
      changes.confirmedEndAt = new Date(startAt.getTime() + durationMinutes * 60000);
      changes.durationMinutes = durationMinutes;
    }

    if (Object.keys(changes).length) {
      await Appointment.collection.updateOne({ _id: document._id }, { $set: changes });
      migrated += 1;
    }
  }

  if (migrated) console.log(`Migrated ${migrated} existing appointment record(s) without deleting data.`);
}

async function migrateAppointmentWorkflow() {
  await removeLegacyPendingSlotIndex();
  await migrateLegacyAppointments();
  await Appointment.createIndexes();
}

module.exports = migrateAppointmentWorkflow;
