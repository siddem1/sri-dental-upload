const { createHash } = require("node:crypto");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const ClinicSettings = require("../models/ClinicSettings");
const Dentist = require("../models/Dentist");
const SchedulingLock = require("../models/SchedulingLock");
const appointmentRoutes = require("../routes/appointmentRoutes");

const TOKEN = "a".repeat(43);
const TOKEN_HASH = createHash("sha256").update(TOKEN).digest("hex");
const DENTIST_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const APPOINTMENT_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";

function mockMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

function clinicSettingsQuery() {
  const hours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    isOpen: true,
    startTime: "09:00",
    endTime: "18:00",
  }));
  return {
    timezone: "UTC",
    workingHours: hours,
    holidays: [],
    resources: [],
    serviceDurations: [],
    defaultAppointmentDurationMinutes: 30,
    proposalHoldMinutes: 120,
  };
}

function makeProposal(tokenHash = TOKEN_HASH, overrides = {}) {
  const startAt = new Date("2099-06-01T10:00:00.000Z");
  return {
    proposalId: "proposal-one",
    date: "2099-06-01",
    time: "10:00",
    startAt,
    endAt: new Date(startAt.getTime() + 30 * 60000),
    durationMinutes: 30,
    dentistId: DENTIST_ID,
    resourceId: null,
    expiresAt: new Date("2099-07-01T00:00:00.000Z"),
    tokenHash,
    responseStatus: "offered",
    respondedAt: null,
    ...overrides,
  };
}

function makeAppointment(proposals = [makeProposal()], overrides = {}) {
  return {
    _id: APPOINTMENT_ID,
    id: APPOINTMENT_ID,
    referenceId: "SD-TEST123456",
    treatment: "General Checkup",
    requestedDate: "2099-05-25",
    requestedTime: "09:30",
    appointmentDate: "2099-05-25",
    appointmentTime: "09:30",
    status: "Awaiting Customer Confirmation",
    statusHistory: [],
    proposals,
    confirmedDate: null,
    confirmedTime: null,
    confirmedStartAt: null,
    confirmedEndAt: null,
    durationMinutes: null,
    dentistId: null,
    resourceId: null,
    save: async () => {},
    ...overrides,
  };
}

function queryResult(value) {
  return {
    select() {
      return this;
    },
    session() {
      return this;
    },
    lean() {
      return Promise.resolve(value);
    },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

function installCommonMocks(t, appointment) {
  mockMethod(t, Appointment, "findOne", (filter) => {
    const result = appointment.proposals.some(
      (proposal) => proposal.tokenHash === filter["proposals.tokenHash"]
    )
      ? appointment
      : null;
    return queryResult(result);
  });
  mockMethod(t, Appointment, "findById", () => queryResult(appointment));
  mockMethod(t, Appointment, "exists", () => ({
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(null).then(resolve, reject);
    },
  }));
  mockMethod(t, Dentist, "findById", () => queryResult({
    _id: DENTIST_ID,
    name: "Dr Test",
    isActive: true,
    appointmentDurationMinutes: 30,
    workingDays: [],
    holidays: [],
    unavailableDates: [],
    availableDates: [],
    blockedSlots: [],
  }));
  mockMethod(t, Dentist, "findOne", () => queryResult({
    _id: DENTIST_ID,
    name: "Dr Test",
    isActive: true,
    appointmentDurationMinutes: 30,
    workingDays: [],
    holidays: [],
    unavailableDates: [],
    availableDates: [],
    blockedSlots: [],
  }));
  mockMethod(t, ClinicSettings, "findOneAndUpdate", () => ({
    lean: async () => clinicSettingsQuery(),
  }));
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));

  const locks = new Map();
  mockMethod(t, SchedulingLock, "findOneAndUpdate", async (filter, update) => {
    const lock = locks.get(filter._id);
    if (lock && lock.expiresAt > filter.expiresAt.$lte) return null;
    if (!lock) return null;
    const refreshed = {
      _id: filter._id,
      owner: update.$set.owner,
      expiresAt: update.$set.expiresAt,
    };
    locks.set(filter._id, refreshed);
    return refreshed;
  });
  mockMethod(t, SchedulingLock, "create", async (lock) => {
    const current = locks.get(lock._id);
    if (current && current.expiresAt > new Date()) {
      const error = new Error("duplicate lock");
      error.code = 11000;
      throw error;
    }
    locks.set(lock._id, lock);
    return lock;
  });
  mockMethod(t, SchedulingLock, "deleteMany", async (filter) => {
    for (const key of filter._id.$in) {
      if (locks.get(key)?.owner === filter.owner) locks.delete(key);
    }
    return { deletedCount: 1 };
  });
}

async function startServer(t) {
  const app = express();
  app.use(express.json());
  app.use("/api/appointments", appointmentRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return `http://127.0.0.1:${server.address().port}/api/appointments`;
}

test("customer proposal projection selects dotted fields without a parent-path collision", () => {
  const query = Appointment.findOne({ "proposals.tokenHash": TOKEN_HASH })
    .select(
      "referenceId treatment requestedDate requestedTime durationMinutes status " +
      "proposals.proposalId proposals.date proposals.time proposals.expiresAt " +
      "proposals.responseStatus proposals.dentistId proposals.resourceId " +
      "proposals.startAt proposals.endAt +proposals.tokenHash"
    )
    .lean();
  query._applyPaths();
  const projection = query.projection();

  assert.equal(projection.proposals, undefined);
  assert.equal(projection["proposals.tokenHash"], 1);
  assert.equal(projection["proposals.date"], 1);
  assert.equal(projection.patientName, undefined);
  assert.equal(projection.phone, undefined);
  assert.equal(projection.email, undefined);
});

test("valid customer response link is public and can be refreshed without consuming it", async (t) => {
  const appointment = makeAppointment();
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);

  for (let refresh = 0; refresh < 2; refresh += 1) {
    const response = await fetch(`${baseUrl}/customer-response/${TOKEN}`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.proposal, {
      referenceId: "SD-TEST123456",
      requestedDate: "2099-05-25",
      requestedTime: "09:30",
      date: "2099-06-01",
      time: "10:00",
      dentistName: "Dr Test",
      durationMinutes: 30,
      expiresAt: "2099-07-01T00:00:00.000Z",
    });
  }
  assert.equal(appointment.proposals[0].responseStatus, "offered");
});

test("malformed, unknown, expired and consumed customer links receive the expected responses", async (t) => {
  let appointment = makeAppointment();
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);

  assert.equal((await fetch(`${baseUrl}/customer-response/short`)).status, 400);
  assert.equal((await fetch(`${baseUrl}/customer-response/${"b".repeat(43)}`)).status, 404);

  appointment.proposals[0].expiresAt = new Date("2000-01-01T00:00:00.000Z");
  assert.equal((await fetch(`${baseUrl}/customer-response/${TOKEN}`)).status, 410);

  appointment.proposals[0].responseStatus = "accepted";
  assert.equal((await fetch(`${baseUrl}/customer-response/${TOKEN}`)).status, 410);
});

test("unexpected MongoDB errors return a generic message and sanitized development diagnostics", async (t) => {
  const appointment = makeAppointment();
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);
  const originalEnvironment = process.env.NODE_ENV;
  const originalConsoleError = console.error;
  const logEntries = [];
  process.env.NODE_ENV = "development";
  console.error = (...args) => logEntries.push(args);
  t.after(() => {
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
    console.error = originalConsoleError;
  });
  mockMethod(t, Appointment, "findOne", () => {
    const error = new Error(
      `Path collision at proposals.tokenHash for ${TOKEN}; patientName: "Example Patient"; phone: "+919876543210"`
    );
    error.name = "MongoServerError";
    error.code = 31249;
    error.codeName = "PathCollision";
    throw error;
  });

  const response = await fetch(`${baseUrl}/customer-response/${TOKEN}`);
  const body = await response.json();
  const diagnostics = JSON.stringify(logEntries);

  assert.equal(response.status, 500);
  assert.equal(body.message, "Unable to retrieve this appointment proposal.");
  assert.match(diagnostics, /Appointment\.findOne customer proposal token lookup/);
  assert.match(diagnostics, /PathCollision/);
  assert.match(diagnostics, /REDACTED_TOKEN/);
  assert.doesNotMatch(diagnostics, new RegExp(TOKEN));
  assert.doesNotMatch(diagnostics, /Example Patient|919876543210/);
});

test("customer acceptance confirms the proposal and preserves original requested details", async (t) => {
  const appointment = makeAppointment([
    makeProposal(),
    makeProposal("c".repeat(64), { proposalId: "proposal-two", time: "11:00" }),
  ]);
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);

  const response = await fetch(`${baseUrl}/customer-response/${TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "accept" }),
  });

  assert.equal(response.status, 200);
  assert.equal(appointment.status, "Confirmed");
  assert.equal(appointment.confirmedDate, "2099-06-01");
  assert.equal(appointment.confirmedTime, "10:00");
  assert.equal(appointment.requestedDate, "2099-05-25");
  assert.equal(appointment.requestedTime, "09:30");
  assert.equal(appointment.proposals[0].responseStatus, "accepted");
  assert.equal(appointment.proposals[1].responseStatus, "expired");
  assert.equal(appointment.statusHistory.at(-1).actorType, "customer");
});

test("customer acceptance rejects a slot that became unavailable", async (t) => {
  const appointment = makeAppointment();
  installCommonMocks(t, appointment);
  mockMethod(t, Appointment, "exists", () => ({
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve({ _id: "conflicting-appointment" }).then(resolve, reject);
    },
  }));
  const baseUrl = await startServer(t);

  const response = await fetch(`${baseUrl}/customer-response/${TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "accept" }),
  });

  assert.equal(response.status, 409);
  assert.equal(appointment.status, "Awaiting Customer Confirmation");
  assert.equal(appointment.confirmedDate, null);
});

test("customer decline releases other proposal holds and preserves a confirmed reservation", async (t) => {
  const confirmedStartAt = new Date("2099-05-25T09:30:00.000Z");
  const confirmedEndAt = new Date("2099-05-25T10:00:00.000Z");
  const appointment = makeAppointment([
    makeProposal(),
    makeProposal("c".repeat(64), { proposalId: "proposal-two", time: "11:00" }),
  ], {
    confirmedDate: "2099-05-25",
    confirmedTime: "09:30",
    confirmedStartAt,
    confirmedEndAt,
    durationMinutes: 30,
  });
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);

  const response = await fetch(`${baseUrl}/customer-response/${TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "decline" }),
  });

  assert.equal(response.status, 200);
  assert.equal(appointment.status, "Reschedule Requested");
  assert.equal(appointment.confirmedDate, "2099-05-25");
  assert.equal(appointment.confirmedTime, "09:30");
  assert.equal(appointment.proposals[0].responseStatus, "declined");
  assert.equal(appointment.proposals[1].responseStatus, "expired");
  assert.equal(appointment.statusHistory.at(-1).actorType, "customer");
});

test("concurrent acceptance requests can only confirm a proposal once", async (t) => {
  const appointment = makeAppointment();
  installCommonMocks(t, appointment);
  const baseUrl = await startServer(t);

  async function accept() {
    return fetch(`${baseUrl}/customer-response/${TOKEN}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "accept" }),
    });
  }

  const responses = await Promise.all([accept(), accept()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 410]);
  assert.equal(appointment.status, "Confirmed");
  assert.equal(appointment.proposals[0].responseStatus, "accepted");
});

test("administrative appointment endpoints remain protected", async (t) => {
  const baseUrl = await startServer(t);
  const response = await fetch(`${baseUrl}/${APPOINTMENT_ID}`);
  assert.equal(response.status, 401);
});
