const INDIA_TIME_ZONE = "Asia/Kolkata";

export function normalizeIndianMobile(value) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const compact = String(value).trim().replace(/[\s()-]/g, "");
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(compact);
  return match ? `91${match[1]}` : "";
}

function confirmedAppointmentDate(appointment) {
  if (appointment?.confirmedStartAt) {
    const instant = new Date(appointment.confirmedStartAt);
    if (!Number.isNaN(instant.getTime())) return instant;
  }

  const date = appointment?.confirmedDate;
  const time = appointment?.confirmedTime;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || "")) {
    return null;
  }
  const instant = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function formatConfirmedAppointment(appointment) {
  const instant = confirmedAppointmentDate(appointment);
  if (!instant) return "";
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: INDIA_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: INDIA_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
  return `${date} at ${time} IST`;
}

function isRevisedConfirmation(appointment) {
  if (appointment?.status !== "Confirmed") return false;
  const history = Array.isArray(appointment.statusHistory)
    ? appointment.statusHistory
    : [];
  let latestConfirmationIndex = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].toStatus === "Confirmed") {
      latestConfirmationIndex = index;
      break;
    }
  }
  if (latestConfirmationIndex < 0) return false;
  const latestConfirmation = history[latestConfirmationIndex];
  if (latestConfirmation.fromStatus === "Reschedule Requested") return true;

  let previousConfirmationIndex = -1;
  for (let index = latestConfirmationIndex - 1; index >= 0; index -= 1) {
    if (history[index].toStatus === "Confirmed") {
      previousConfirmationIndex = index;
      break;
    }
  }
  return history
    .slice(previousConfirmationIndex + 1, latestConfirmationIndex)
    .some((entry) => entry.toStatus === "Reschedule Requested");
}

export function getWhatsAppNotificationType(appointment) {
  if (!appointment) return "";
  if (appointment.status === "Confirmed" && isRevisedConfirmation(appointment)) {
    return "Revised appointment confirmation";
  }
  const labels = {
    "Pending Admin Review": "Appointment request received",
    Confirmed: "Appointment confirmed",
    "Reschedule Requested": "Reschedule requested",
    "Awaiting Customer Confirmation": "Alternative slot proposed",
    Cancelled: "Appointment cancelled",
    Completed: "Appointment completed",
    "No-show": "Missed appointment",
  };
  return labels[appointment.status] || "";
}

export function buildWhatsAppMessage(appointment, feedbackUrl = "") {
  if (!appointment) return "";
  const greeting = "Hello,";
  const closing = "Thank you,\nSri Dental Clinic";
  const status = appointment.status;
  let body = "";

  if (status === "Pending Admin Review") {
    body = "We have received your appointment request. It is pending clinic review. We will contact you once a time is confirmed.";
  } else if (status === "Confirmed") {
    const appointmentTime = formatConfirmedAppointment(appointment);
    if (!appointmentTime) return "";
    body = `${isRevisedConfirmation(appointment) ? "Your revised appointment is confirmed." : "Your appointment is confirmed."}\n\nDate and time: ${appointmentTime}`;
  } else if (status === "Reschedule Requested") {
    body = "We have received your request to reschedule. Our clinic team will contact you about the next steps.";
  } else if (status === "Awaiting Customer Confirmation") {
    body = "An alternative appointment time has been proposed. Please contact our clinic to confirm your preference.";
  } else if (status === "Cancelled") {
    body = "Your appointment has been cancelled. Please contact our clinic if you need assistance.";
  } else if (status === "Completed") {
    if (!feedbackUrl) return "";
    body = `Thank you for visiting Sri Dental Clinic.\n\nWe would appreciate your feedback:\n${feedbackUrl}`;
  } else if (status === "No-show") {
    body = "We missed you at your scheduled appointment. Please contact our clinic if you would like to discuss next steps.";
  }

  return body ? `${greeting}\n\n${body}\n\n${closing}` : "";
}

export function maskIndianMobile(phone) {
  const normalized = normalizeIndianMobile(phone);
  return normalized ? `+91 ••••••${normalized.slice(-4)}` : "";
}

export function buildWhatsAppUrl(phone, message, consent) {
  if (consent !== true || typeof message !== "string" || !message.trim()) return "";
  const recipient = normalizeIndianMobile(phone);
  if (!recipient) return "";
  return `https://wa.me/${recipient}?text=${encodeURIComponent(message)}`;
}

export function openWhatsAppChat(
  phone,
  message,
  consent,
  openWindow = (url, target, features) => window.open(url, target, features)
) {
  const url = buildWhatsAppUrl(phone, message, consent);
  if (!url || typeof openWindow !== "function") return false;
  openWindow(url, "_blank", "noopener,noreferrer");
  return true;
}
