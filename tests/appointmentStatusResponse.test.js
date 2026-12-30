const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const AuditLog = require("../models/AuditLog");
const controller = require("../controllers/appointmentController");

const APPOINTMENT_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ADMIN_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";
const DENTIST_ID = "cccccccccccccccccccccccc";
const CREATED_AT = new Date("2026-01-10T09:00:00.000Z");
const CONFIRMED_START_AT = new Date("2026-06-01T10:00:00.000Z");

function mockMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

function makeAppointment(status, overrides = {}) {
  const appointment = {
    _id: APPOINTMENT_ID,
    id: APPOINTMENT_ID,
    referenceId: "SD-TEST-STATUS",
    patientName: "Regression Patient",
    treatment: "General Checkup",
    requestedDate: "2026-05-25",
    requestedTime: "09:30",
    appointmentDate: "2026-05-25",
    appointmentTime: "09:30",
    confirmedDate: "2026-06-01",
    confirmedTime: "10:00",
    confirmedStartAt: CONFIRMED_START_AT,
    confirmedEndAt: new Date("2026-06-01T10:45:00.000Z"),
    durationMinutes: 45,
    dentistId: DENTIST_ID,
    resourceId: "Room-4",
    status,
    statusHistory: [{
      fromStatus: "Pending Admin Review",
      toStatus: "Confirmed",
      changedAt: CREATED_AT,
      actorType: "admin",
      adminId: ADMIN_ID,
      notes: "Slot availability verified",
    }],
    proposals: [],
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    persisted: null,
    async save() {
      this.persisted = {
        status: this.status,
        requestedDate: this.requestedDate,
        requestedTime: this.requestedTime,
        confirmedDate: this.confirmedDate,
        confirmedTime: this.confirmedTime,
        confirmedStartAt: this.confirmedStartAt,
        confirmedEndAt: this.confirmedEndAt,
        durationMinutes: this.durationMinutes,
        dentistId: this.dentistId && typeof this.dentistId === "object"
          ? this.dentistId._id
          : this.dentistId,
        resourceId: this.resourceId,
        patientName: this.patientName,
        createdAt: this.createdAt,
      };
    },
    async populate(path, selection) {
      assert.equal(path, "dentistId");
      assert.equal(selection, "name specialization");
      if (this.dentistId) {
        this.dentistId = {
          _id: this.dentistId,
          name: "Test Dentist",
          specialization: "General Dentistry",
        };
      }
      return this;
    },
    ...overrides,
  };
  return appointment;
}

function installControllerMocks(t, appointment) {
  mockMethod(t, Appointment, "findById", () => ({
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(appointment).then(resolve, reject);
    },
  }));
  const audits = [];
  mockMethod(t, AuditLog, "create", async (entries) => {
    audits.push(...entries);
  });
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));
  return audits;
}

async function updateStatus(t, fromStatus, status, overrides = {}) {
  const appointment = makeAppointment(fromStatus, overrides);
  const audits = installControllerMocks(t, appointment);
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

  await controller.updateAppointment({
    params: { id: APPOINTMENT_ID },
    body: { status },
    admin: { _id: ADMIN_ID },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.appointment.status, status);
  assert.deepEqual(response.body.appointment.dentistId, {
    _id: DENTIST_ID,
    name: "Test Dentist",
    specialization: "General Dentistry",
  });
  assert.equal(response.body.appointment.resourceId, "Room-4");
  assert.equal(response.body.appointment.requestedDate, "2026-05-25");
  assert.equal(response.body.appointment.requestedTime, "09:30");
  assert.equal(response.body.appointment.confirmedDate, "2026-06-01");
  assert.equal(response.body.appointment.confirmedTime, "10:00");
  assert.equal(response.body.appointment.durationMinutes, 45);
  assert.equal(response.body.appointment.patientName, "Regression Patient");
  assert.equal(response.body.appointment.createdAt, CREATED_AT);
  assert.equal(response.body.appointment.statusHistory.length, 2);
  assert.equal(response.body.appointment.statusHistory[1].actorType, "admin");
  assert.equal(appointment.persisted.dentistId, DENTIST_ID);
  assert.equal(appointment.persisted.resourceId, "Room-4");
  assert.equal(
    appointment.persisted.confirmedStartAt.getTime(),
    appointment.confirmedStartAt.getTime()
  );
  assert.equal(audits.length, 1);
}

test("Confirmed to Checked In retains assignment and returns populated dentist", async (t) => {
  await updateStatus(t, "Confirmed", "Checked In");
});

test("Checked In to Completed retains assignment and returns populated dentist", async (t) => {
  await updateStatus(t, "Checked In", "Completed");
});

test("Confirmed to Cancelled retains historical assignment", async (t) => {
  await updateStatus(t, "Confirmed", "Cancelled");
});

test("Confirmed to No-show retains historical assignment", async (t) => {
  await updateStatus(t, "Confirmed", "No-show", {
    confirmedStartAt: new Date("2020-06-01T10:00:00.000Z"),
  });
});

test("an originally unassigned appointment remains unassigned after a status update", async (t) => {
  const appointment = makeAppointment("Confirmed", {
    dentistId: null,
    resourceId: null,
  });
  installControllerMocks(t, appointment);
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await controller.updateAppointment({
    params: { id: APPOINTMENT_ID },
    body: { status: "Checked In" },
    admin: { _id: ADMIN_ID },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.appointment.dentistId, null);
  assert.equal(response.body.appointment.resourceId, null);
});

test("GET appointment returns the same populated dentist shape after a status change", async (t) => {
  const appointment = makeAppointment("Checked In", {
    dentistId: {
      _id: DENTIST_ID,
      name: "Test Dentist",
      specialization: "General Dentistry",
    },
  });
  mockMethod(t, Appointment, "findById", () => ({
    select(selection) {
      assert.equal(selection, "-proposals.tokenHash");
      return this;
    },
    populate(path, selection) {
      assert.equal(path, "dentistId");
      assert.equal(selection, "name specialization");
      return this;
    },
    lean() {
      return Promise.resolve(appointment);
    },
  }));
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await controller.getAppointment({ params: { id: APPOINTMENT_ID } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.appointment.dentistId, {
    _id: DENTIST_ID,
    name: "Test Dentist",
    specialization: "General Dentistry",
  });
});
