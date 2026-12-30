export function schedulingOptionLabel(appointment) {
  const identity = [appointment.patientName, appointment.phone]
    .filter(Boolean)
    .join(" · ");
  return `${appointment.referenceId} — ${identity} (${appointment.status})`;
}

export function calendarEventTitle(appointment) {
  return `${appointment.patientName} · ${appointment.treatment}`;
}
