const Patient = require("../models/Patient");

const PATIENT_CONTACT_FIELDS =
  "fullName phone email whatsappConsent whatsappConsentAt";

function toPlainAppointment(appointment) {
  return typeof appointment?.toJSON === "function"
    ? appointment.toJSON()
    : { ...appointment };
}

function idString(value) {
  if (!value) return "";
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
}

function projectAppointmentContact(appointment, patient) {
  const plain = toPlainAppointment(appointment);
  if (!patient || !patient.fullName || !patient.phone) return plain;

  const contact = typeof patient.toObject === "function"
    ? patient.toObject()
    : patient;
  const bookingContact = plain.bookingContact || {
    patientName: plain.patientName,
    phone: plain.phone,
    email: plain.email || "",
  };

  return {
    ...plain,
    patientId: contact._id || plain.patientId,
    bookingContact,
    patientName: contact.fullName,
    phone: contact.phone,
    email: contact.email || "",
    whatsappConsent: contact.whatsappConsent === true,
    whatsappConsentAt: contact.whatsappConsentAt || null,
  };
}

async function populateAppointmentContacts(appointments) {
  const rows = Array.isArray(appointments) ? appointments : [appointments];
  const ids = [...new Set(rows
    .map((appointment) => idString(appointment?.patientId))
    .filter(Boolean))];
  const patients = ids.length
    ? await Patient.find({
      _id: { $in: ids },
      mergedInto: null,
    })
      .select(PATIENT_CONTACT_FIELDS)
      .lean()
    : [];
  const patientsById = new Map(
    patients.map((patient) => [String(patient._id), patient])
  );

  return rows.map((appointment) => {
    const patientId = idString(appointment?.patientId);
    if (!patientId) return toPlainAppointment(appointment);
    const patient = patientsById.get(patientId);
    if (patient) return projectAppointmentContact(appointment, patient);

    const plain = toPlainAppointment(appointment);
    return {
      ...plain,
      whatsappConsent: false,
      whatsappConsentAt: null,
    };
  });
}

function resetConsentAfterMobileChange(updates, patient) {
  const phoneChanged =
    Object.prototype.hasOwnProperty.call(updates, "phone") &&
    updates.phone !== patient.phone;
  if (!phoneChanged) return false;
  updates.whatsappConsent = false;
  updates.whatsappConsentAt = null;
  return true;
}

module.exports = {
  populateAppointmentContacts,
  projectAppointmentContact,
  resetConsentAfterMobileChange,
};
