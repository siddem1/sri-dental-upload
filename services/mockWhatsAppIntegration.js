const mockWhatsApp = require("../mockWhatsApp");
const Patient = require("../models/Patient");

function validEventId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function referenceId(appointment) {
  return typeof appointment?.referenceId === "string" ? appointment.referenceId : "";
}

function maskedMobile(appointment) {
  const patientPhone = typeof appointment?.patientId === "object"
    ? appointment.patientId?.phone
    : null;
  const phone = patientPhone || appointment?.phone;
  if (typeof phone !== "string") return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

function appointmentId(appointment) {
  return String(appointment?._id || appointment?.id || "");
}

function stableEventId(prefix, appointment) {
  const id = `${prefix}-${appointmentId(appointment)}`;
  return validEventId(id) ? id : "invalid";
}

function mockModeEnabled() {
  return process.env.WHATSAPP_MODE === "mock";
}

async function notify(type, appointment, eventId, expiresMs) {
  try {
    const start = appointment?.confirmedStartAt
      ? new Date(appointment.confirmedStartAt).getTime()
      : NaN;
    let consent = appointment?.whatsappConsent === true;
    if (mockModeEnabled() && appointment?.patientId) {
      if (typeof appointment.patientId === "object" &&
          typeof appointment.patientId.whatsappConsent === "boolean") {
        consent = appointment.patientId.whatsappConsent;
      } else {
        const patient = await Patient.findOne({
          _id: appointment.patientId,
          mergedInto: null,
        }).select("whatsappConsent").lean();
        consent = patient?.whatsappConsent === true;
      }
    }
    let eventExpiresMs = expiresMs;
    if (!Number.isFinite(eventExpiresMs) &&
        ["reminder24", "reminder2"].includes(type) &&
        Number.isFinite(start)) {
      eventExpiresMs = start;
    }
    return await mockWhatsApp.afterCommit(type, () => ({
      appointmentId: appointmentId(appointment),
      eventId: validEventId(eventId) ? eventId : "invalid",
      consent,
      status: appointment?.status,
      startMs: start,
      confirmedMs: Number.isFinite(start) ? start : NaN,
      referenceId: referenceId(appointment),
      maskedMobile: maskedMobile(appointment),
      expiresMs: eventExpiresMs,
    }));
  } catch {
    return "NOTIFY_ERROR";
  }
}

async function notifyRequested(appointment) {
  return notify("requested", appointment, "once");
}

async function notifyProposed(appointment, proposal) {
  const matchedProposal = appointment?.proposals?.find((item) =>
    item.proposalId === proposal?.proposalId
  );
  const expiresMs = matchedProposal?.expiresAt
    ? new Date(matchedProposal.expiresAt).getTime()
    : NaN;
  return notify("proposed", appointment, proposal?.proposalId, expiresMs);
}

async function notifyConfirmed(appointment) {
  return notify("confirmed", appointment, stableEventId("confirmed", appointment));
}

async function notifyRevised(appointment, proposal) {
  const matchedProposal = appointment?.proposals?.find((item) =>
    item.proposalId === proposal?.proposalId
  );
  const expiresMs = matchedProposal?.expiresAt
    ? new Date(matchedProposal.expiresAt).getTime()
    : NaN;
  return notify("revised", appointment, proposal?.proposalId ||
    stableEventId("revised", appointment), expiresMs);
}

async function notifyRescheduleRequested(appointment) {
  return notify("reschedule", appointment, stableEventId("reschedule", appointment));
}

async function notifyCancelled(appointment) {
  const timestamp = appointment?.cancelledAt
    ? new Date(appointment.cancelledAt).getTime()
    : Date.now();
  return notify("cancelled", appointment,
    validEventId(`cancelled-${timestamp}`) ? `cancelled-${timestamp}` : stableEventId("cancelled", appointment));
}

async function notifyCompleted(appointment) {
  return notify("completed", appointment, "once");
}

function buildReminderRow(appointment) {
  const consent = appointment?.patientId
    ? typeof appointment.patientId === "object" &&
      appointment.patientId.whatsappConsent === true
    : appointment?.whatsappConsent === true;
  if (!appointment ||
      appointment.status !== "Confirmed" ||
      !consent ||
      !appointment.confirmedStartAt) {
    return null;
  }

  const startMs = new Date(appointment.confirmedStartAt).getTime();
  if (!Number.isFinite(startMs)) return null;

  const history = Array.isArray(appointment.statusHistory) ? appointment.statusHistory : [];
  const confirmedHistory = [...history].reverse().find((item) => item.toStatus === "Confirmed");
  const confirmedMs = confirmedHistory?.changedAt
    ? new Date(confirmedHistory.changedAt).getTime()
    : new Date(appointment.updatedAt || startMs).getTime();

  if (!Number.isFinite(confirmedMs)) return null;
  const id = String(appointment._id);
  const eventId = `reminder-${id}-${confirmedMs}`;
  if (!validEventId(eventId)) return null;

  return {
    appointmentId: id,
    eventId,
    status: appointment.status,
    consent,
    startMs,
    confirmedMs,
    expiresMs: startMs,
    referenceId: referenceId(appointment),
    maskedMobile: maskedMobile(appointment),
  };
}

module.exports = {
  notifyRequested,
  notifyProposed,
  notifyConfirmed,
  notifyRevised,
  notifyRescheduleRequested,
  notifyCancelled,
  notifyCompleted,
  buildReminderRow,
};
