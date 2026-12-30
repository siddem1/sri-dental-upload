const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const ClinicSettings = require("../models/ClinicSettings");
const AuditLog = require("../models/AuditLog");
const appointmentController = require("../controllers/appointmentController");
const patientController = require("../controllers/patientController");
const {
  populateAppointmentContacts,
  projectAppointmentContact,
  resetConsentAfterMobileChange,
} = require("../services/appointmentContact");

const PATIENT_ONE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const PATIENT_TWO = "bbbbbbbbbbbbbbbbbbbbbbbb";
const ADMIN_ID = "cccccccccccccccccccccccc";

function mockMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

function bookingSnapshot(patientId, patientName, phone) {
  const patientKey = patientId || "000000000000000000000000";
  return {
    _id: `${patientKey.slice(0, 20)}0001`,
    patientId,
    patientName,
    phone,
    email: `${patientName.toLowerCase().replaceAll(" ", ".")}@example.com`,
    whatsappConsent: true,
    requestedDate: "2026-12-28",
    requestedTime: "10:00",
    status: "Confirmed",
  };
}

test("linked appointment contacts use current Patient data and retain booking snapshots", async (t) => {
  const currentPatients = [
    {
      _id: PATIENT_ONE,
      fullName: "Latest Patient One",
      phone: "+919876543210",
      email: "one@example.com",
      whatsappConsent: false,
      whatsappConsentAt: null,
    },
    {
      _id: PATIENT_TWO,
      fullName: "Unrelated Patient Two",
      phone: "+918765432109",
      email: "two@example.com",
      whatsappConsent: true,
      whatsappConsentAt: new Date("2026-12-24T05:00:00.000Z"),
    },
  ];
  let patientQueries = 0;
  mockMethod(t, Patient, "find", (filter) => {
    patientQueries += 1;
    assert.deepEqual(new Set(filter._id.$in), new Set([PATIENT_ONE, PATIENT_TWO]));
    assert.equal(filter.mergedInto, null);
    return {
      select(selection) {
        assert.match(selection, /fullName phone email whatsappConsent/);
        return this;
      },
      lean: async () => currentPatients,
    };
  });

  const firstAppointment = bookingSnapshot(PATIENT_ONE, "Original Patient One", "+919111111111");
  const secondAppointment = bookingSnapshot(PATIENT_ONE, "Original Patient One", "+919111111111");
  const unrelatedAppointment = bookingSnapshot(PATIENT_TWO, "Booked Patient Two", "+919222222222");
  const originalSnapshots = [
    firstAppointment.patientName,
    firstAppointment.phone,
    secondAppointment.patientName,
    secondAppointment.phone,
  ];

  const appointments = await populateAppointmentContacts([
    firstAppointment,
    secondAppointment,
    unrelatedAppointment,
  ]);

  assert.equal(patientQueries, 1);
  assert.equal(appointments[0].patientName, "Latest Patient One");
  assert.equal(appointments[0].phone, "+919876543210");
  assert.equal(appointments[1].patientName, "Latest Patient One");
  assert.equal(appointments[1].phone, "+919876543210");
  assert.equal(appointments[0].whatsappConsent, false);
  assert.equal(appointments[2].patientName, "Unrelated Patient Two");
  assert.equal(appointments[2].phone, "+918765432109");
  assert.deepEqual(appointments[0].bookingContact, {
    patientName: "Original Patient One",
    phone: "+919111111111",
    email: "original.patient.one@example.com",
  });
  assert.deepEqual([
    firstAppointment.patientName,
    firstAppointment.phone,
    secondAppointment.patientName,
    secondAppointment.phone,
  ], originalSnapshots);
});

test("unlinked and unresolved patient references safely retain only historical contact data", async (t) => {
  mockMethod(t, Patient, "find", () => ({
    select() {
      return this;
    },
    lean: async () => [],
  }));
  const unlinked = bookingSnapshot(undefined, "Legacy Patient", "+919111111111");
  delete unlinked.patientId;
  const dangling = bookingSnapshot(PATIENT_ONE, "Unresolved Patient", "+919222222222");

  const [legacyResult, danglingResult] = await populateAppointmentContacts([unlinked, dangling]);
  assert.equal(legacyResult.patientName, "Legacy Patient");
  assert.equal(legacyResult.phone, "+919111111111");
  assert.equal(legacyResult.whatsappConsent, true);
  assert.equal(danglingResult.patientName, "Unresolved Patient");
  assert.equal(danglingResult.phone, "+919222222222");
  assert.equal(danglingResult.whatsappConsent, false);
});

test("contact projection can use an already-loaded patient without a query", () => {
  const appointment = bookingSnapshot(PATIENT_ONE, "Original Name", "+919111111111");
  const result = projectAppointmentContact(appointment, {
    _id: PATIENT_ONE,
    fullName: "Updated Name",
    phone: "+919876543210",
    email: "updated@example.com",
    whatsappConsent: false,
  });
  assert.equal(result.patientName, "Updated Name");
  assert.equal(result.phone, "+919876543210");
  assert.equal(result.whatsappConsent, false);
  assert.equal(result.bookingContact.patientName, "Original Name");
  assert.equal(result.bookingContact.phone, "+919111111111");
});

test("updating a patient's mobile invalidates consent without rewriting appointment records", async (t) => {
  const consentAt = new Date("2026-12-20T08:00:00.000Z");
  const patient = {
    _id: PATIENT_ONE,
    fullName: "Patient Before",
    normalizedName: "patient before",
    phone: "+919111111111",
    normalizedPhone: "+919111111111",
    email: "before@example.com",
    normalizedEmail: "before@example.com",
    whatsappConsent: true,
    whatsappConsentAt: consentAt,
    possibleDuplicatePatientIds: [],
    identityReviewStatus: "clear",
    save: async () => {},
  };
  const audits = [];
  mockMethod(t, Patient, "findOne", () => ({
    select() {
      return this;
    },
    session: async () => patient,
  }));
  mockMethod(t, Patient, "find", () => ({
    select() {
      return this;
    },
    session: async () => [],
  }));
  mockMethod(t, Appointment, "updateMany", () => {
    assert.fail("Patient contact changes must not rewrite historical appointments");
  });
  mockMethod(t, AuditLog, "create", async (entries) => {
    audits.push(...entries);
  });
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));

  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await patientController.updatePatient({
    params: { id: PATIENT_ONE },
    body: { fullName: "Patient After", phone: "9876543210" },
    admin: { _id: ADMIN_ID },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(patient.fullName, "Patient After");
  assert.equal(patient.phone, "+919876543210");
  assert.equal(patient.whatsappConsent, false);
  assert.equal(patient.whatsappConsentAt, null);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].previousValues.phone, "+919111111111");
  assert.equal(audits[0].previousValues.whatsappConsent, true);
  assert.equal(audits[0].updatedValues.whatsappConsent, false);
});

test("staff cannot directly grant WhatsApp consent on an updated mobile", async (t) => {
  const original = { phone: "+919111111111", whatsappConsent: true };
  const updates = { phone: "+919876543210" };
  assert.equal(resetConsentAfterMobileChange(updates, original), true);
  assert.equal(updates.whatsappConsent, false);
  assert.equal(updates.whatsappConsentAt, null);
  assert.equal(resetConsentAfterMobileChange({ phone: original.phone }, original), false);
});

test("admin contact endpoint rejects setting WhatsApp consent to true", async () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await patientController.updatePatient({
    params: { id: PATIENT_ONE },
    body: { whatsappConsent: true },
    admin: { _id: ADMIN_ID },
  }, response);
  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /recorded by the patient/);
});

test("reminders use populated current patient consent instead of the booking snapshot", () => {
  const { buildReminderRow } = require("../services/mockWhatsAppIntegration");
  const appointment = {
    _id: "dddddddddddddddddddddddd",
    status: "Confirmed",
    whatsappConsent: true,
    confirmedStartAt: new Date("2030-01-02T03:30:00.000Z"),
    updatedAt: new Date("2030-01-01T03:30:00.000Z"),
    patientId: { whatsappConsent: false },
  };
  assert.equal(buildReminderRow(appointment), null);
  assert.equal(
    buildReminderRow({ ...appointment, patientId: { whatsappConsent: true } }).consent,
    true
  );
});

test("authorized appointment list and details responses expose current linked contact fields", async (t) => {
  const appointment = bookingSnapshot(
    PATIENT_ONE,
    "Original Patient",
    "+919111111111"
  );
  const currentPatient = {
    _id: PATIENT_ONE,
    fullName: "Verified Current Name",
    phone: "+919876543210",
    email: "current@example.com",
    whatsappConsent: false,
    whatsappConsentAt: null,
  };
  mockMethod(t, Patient, "find", () => ({
    select() {
      return this;
    },
    lean: async () => [currentPatient],
  }));
  mockMethod(t, Appointment, "find", (filter) => {
    if (filter.status === "Awaiting Customer Confirmation") {
      return {
        select() {
          return this;
        },
        then(resolve, reject) {
          return Promise.resolve([]).then(resolve, reject);
        },
      };
    }
    return {
      select() {
        return this;
      },
      populate() {
        return this;
      },
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      lean: async () => [appointment],
    };
  });
  mockMethod(t, Appointment, "findById", () => ({
    select() {
      return this;
    },
    populate() {
      return this;
    },
    lean: async () => appointment,
  }));
  mockMethod(t, Appointment, "aggregate", async () => []);
  mockMethod(t, Appointment, "countDocuments", async () => 0);
  mockMethod(t, ClinicSettings, "findOneAndUpdate", () => ({
    lean: async () => ({ timezone: "Asia/Kolkata" }),
  }));

  const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  });

  const listResponse = makeResponse();
  await appointmentController.getAppointments({ query: {} }, listResponse);
  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.body.appointments[0].patientName, "Verified Current Name");
  assert.equal(listResponse.body.appointments[0].phone, "+919876543210");
  assert.equal(listResponse.body.appointments[0].whatsappConsent, false);

  const detailResponse = makeResponse();
  await appointmentController.getAppointment({
    params: { id: appointment._id },
  }, detailResponse);
  assert.equal(detailResponse.statusCode, 200);
  assert.equal(detailResponse.body.appointment.patientName, "Verified Current Name");
  assert.equal(detailResponse.body.appointment.phone, "+919876543210");
  assert.equal(detailResponse.body.appointment.bookingContact.patientName, "Original Patient");
  assert.equal(appointment.patientName, "Original Patient");
  assert.equal(appointment.phone, "+919111111111");
});
