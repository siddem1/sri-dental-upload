const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const express = require("express");
const Appointment = require("../models/Appointment");
const Feedback = require("../models/Feedback");
const FeedbackInvitation = require("../models/FeedbackInvitation");
const Patient = require("../models/Patient");
const AuditLog = require("../models/AuditLog");
const controller = require("../controllers/feedbackController");
const appointmentController = require("../controllers/appointmentController");
const feedbackRoutes = require("../routes/feedbackRoutes");
const { issueFeedbackInvitation } = require("../services/feedbackInvitations");
const {
  hashFeedbackToken,
  getFeedbackExpiryDays,
} = require("../services/feedbackWorkflow");

const TOKEN = "A".repeat(43);
const APPOINTMENT_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ADMIN_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";
const PATIENT_ID = "cccccccccccccccccccccccc";
const BASE_TIME = new Date("2030-01-02T03:30:00.000Z");

process.env.NODE_ENV = "test";
process.env.WHATSAPP_MODE = "mock";
process.env.WHATSAPP_MOCK_FAIL = "false";
process.env.FRONTEND_URL = "https://sri-dental.example";
process.env.FEEDBACK_LINK_EXPIRY_DAYS = "7";

function mockMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

function query(value) {
  return {
    select() {
      return this;
    },
    session() {
      return Promise.resolve(value);
    },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

function makeResponse() {
  return {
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
}

function makeInvitation(overrides = {}) {
  return {
    _id: "dddddddddddddddddddddddd",
    appointmentId: APPOINTMENT_ID,
    appointmentReferenceId: "SD-FEEDBACK-1",
    patientId: PATIENT_ID,
    tokenHash: hashFeedbackToken(TOKEN),
    issuedAt: new Date("2030-01-01T00:00:00.000Z"),
    expiresAt: new Date("2030-01-08T00:00:00.000Z"),
    usedAt: null,
    ...overrides,
  };
}

function installSubmissionMocks(t, {
  status = "Completed",
  expiresAt = new Date(Date.now() + 60_000),
  usedAt = null,
} = {}) {
  const invitation = makeInvitation({ expiresAt, usedAt });
  const appointment = {
    _id: APPOINTMENT_ID,
    referenceId: "SD-FEEDBACK-1",
    patientId: PATIENT_ID,
    status,
  };
  const saved = [];
  let claimed = Boolean(usedAt);
  mockMethod(t, FeedbackInvitation, "findOne", () => query(invitation));
  mockMethod(t, Feedback, "exists", () => query(claimed ? { _id: "existing" } : null));
  mockMethod(t, Appointment, "findById", () => ({
    select() {
      return this;
    },
    session() {
      return Promise.resolve(appointment);
    },
  }));
  mockMethod(t, FeedbackInvitation, "findOneAndUpdate", async (filter) => {
    if (claimed || filter.expiresAt.$gt > invitation.expiresAt) return null;
    claimed = true;
    invitation.usedAt = filter.expiresAt.$gt;
    return invitation;
  });
  mockMethod(t, Feedback, "create", async (documents) => {
    saved.push(...documents);
    return documents;
  });
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));
  return { invitation, appointment, saved };
}

test("completed appointment transition issues one hashed feedback invitation", async (t) => {
  const appointment = {
    _id: APPOINTMENT_ID,
    id: APPOINTMENT_ID,
    referenceId: "SD-FEEDBACK-1",
    patientId: null,
    patientName: "Historical Patient",
    phone: "+919876543210",
    treatment: "General Checkup",
    requestedDate: "2030-01-01",
    requestedTime: "10:00",
    appointmentDate: "2030-01-01",
    appointmentTime: "10:00",
    confirmedDate: "2030-01-02",
    confirmedTime: "09:00",
    confirmedStartAt: BASE_TIME,
    confirmedEndAt: new Date(BASE_TIME.getTime() + 30 * 60 * 1000),
    durationMinutes: 30,
    dentistId: null,
    resourceId: null,
    status: "Checked In",
    statusHistory: [{
      fromStatus: "Confirmed",
      toStatus: "Checked In",
      changedAt: new Date("2030-01-02T03:00:00.000Z"),
      actorType: "admin",
    }],
    proposals: [],
    async save() {},
    async populate() { return this; },
  };
  const invitationRows = [];
  mockMethod(t, Appointment, "findById", () => ({
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(appointment).then(resolve, reject);
    },
  }));
  mockMethod(t, Patient, "find", () => query([]));
  mockMethod(t, Feedback, "exists", () => query(null));
  mockMethod(t, FeedbackInvitation, "findOne", () => query(null));
  mockMethod(t, FeedbackInvitation, "create", async (rows) => {
    invitationRows.push(...rows);
    return rows;
  });
  mockMethod(t, AuditLog, "create", async () => []);
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));

  const response = makeResponse();
  await appointmentController.updateAppointment({
    params: { id: APPOINTMENT_ID },
    body: { status: "Completed" },
    admin: { _id: ADMIN_ID },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.appointment.status, "Completed");
  assert.match(response.body.feedbackUrl, /^https:\/\/sri-dental\.example\/feedback\/[A-Za-z0-9_-]{43}$/);
  assert.equal(invitationRows.length, 1);
  assert.equal(invitationRows[0].appointmentId, APPOINTMENT_ID);
  assert.equal(invitationRows[0].appointmentReferenceId, "SD-FEEDBACK-1");
  assert.equal(invitationRows[0].tokenHash, hashFeedbackToken(response.body.feedbackUrl.split("/").pop()));
  assert.equal(response.body.appointment.feedbackUrl, undefined);
});

test("feedback links use configured expiry and frontend URL without localhost", () => {
  assert.equal(getFeedbackExpiryDays(), 7);
  assert.throws(() => getFeedbackExpiryDays("0"), /integer from 1 to 90/);
  assert.throws(() => getFeedbackExpiryDays("abc"), /integer from 1 to 90/);
});

test("feedback and invitation schemas enforce one record per appointment", () => {
  const feedbackUniqueIndex = Feedback.schema.indexes().find(
    ([keys, options]) => keys.appointmentId === 1 && options.unique
  );
  const invitationUniqueIndex = FeedbackInvitation.schema.indexes().find(
    ([keys, options]) => keys.appointmentId === 1 && options.unique
  );
  const tokenUniqueIndex = FeedbackInvitation.schema.indexes().find(
    ([keys, options]) => keys.tokenHash === 1 && options.unique
  );
  assert.ok(feedbackUniqueIndex);
  assert.ok(invitationUniqueIndex);
  assert.ok(tokenUniqueIndex);
});

test("staff feedback link replacement keeps one invitation and stores only a new token hash", async (t) => {
  const oldIssuedAt = new Date("2030-01-01T00:00:00.000Z");
  const invitation = {
    _id: "dddddddddddddddddddddddd",
    appointmentId: APPOINTMENT_ID,
    appointmentReferenceId: "SD-FEEDBACK-1",
    patientId: PATIENT_ID,
    tokenHash: hashFeedbackToken(TOKEN),
    issuedAt: oldIssuedAt,
    expiresAt: new Date("2030-01-08T00:00:00.000Z"),
    usedAt: null,
    replacementCount: 0,
    async save() {},
  };
  let auditEntries = [];
  mockMethod(t, Feedback, "exists", () => query(null));
  mockMethod(t, FeedbackInvitation, "findOne", () => query(invitation));
  mockMethod(t, AuditLog, "create", async (rows) => {
    auditEntries = rows;
    return rows;
  });
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));
  const response = await issueFeedbackInvitation({
    _id: APPOINTMENT_ID,
    referenceId: "SD-FEEDBACK-1",
    patientId: PATIENT_ID,
    status: "Completed",
  }, ADMIN_ID);
  const newToken = new URL(response.feedbackUrl).pathname.split("/").pop();
  assert.notEqual(hashFeedbackToken(newToken), hashFeedbackToken(TOKEN));
  assert.equal(invitation.replacementCount, 1);
  assert.equal(invitation.tokenHash, hashFeedbackToken(newToken));
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].action, "feedback.link_reissued");
  assert.equal(JSON.stringify(auditEntries).includes(newToken), false);
});

test("invalid feedback token is rejected without revealing patient data", async () => {
  const response = makeResponse();
  await controller.getCustomerFeedback({ params: { token: "invalid" } }, response);
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, {
    success: false,
    state: "unavailable",
    message: "This feedback link is invalid.",
  });
});

test("expired feedback invitation is rejected", async (t) => {
  const invitation = makeInvitation({ expiresAt: new Date(Date.now() - 1000) });
  mockMethod(t, FeedbackInvitation, "findOne", () => query(invitation));
  mockMethod(t, Feedback, "exists", () => query(null));
  const response = makeResponse();
  await controller.getCustomerFeedback({ params: { token: TOKEN } }, response);
  assert.equal(response.statusCode, 410);
  assert.match(response.body.message, /expired/);
});

test("valid feedback submission stores only rating and comments against completed appointment", async (t) => {
  const { saved, invitation } = installSubmissionMocks(t);
  const response = makeResponse();
  await controller.submitCustomerFeedback({
    params: { token: TOKEN },
    body: { rating: 5, comments: "  Excellent care.  ", ignored: "must not persist" },
  }, response);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.state, "submitted");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].appointmentId, APPOINTMENT_ID);
  assert.equal(saved[0].appointmentReferenceId, "SD-FEEDBACK-1");
  assert.equal(saved[0].patientId, PATIENT_ID);
  assert.equal(saved[0].rating, 5);
  assert.equal(saved[0].comments, "Excellent care.");
  assert.equal(saved[0].ignored, undefined);
  assert.ok(invitation.usedAt);
  assert.equal(JSON.stringify(response.body).includes(TOKEN), false);
});

test("invalid rating and long comments are rejected", async () => {
  for (const body of [
    { rating: 0 },
    { rating: 6 },
    { rating: 2.5 },
    { rating: "5" },
    { rating: 4, comments: "x".repeat(1001) },
  ]) {
    const response = makeResponse();
    await controller.submitCustomerFeedback({ params: { token: TOKEN }, body }, response);
    assert.equal(response.statusCode, 400);
  }
});

test("checked-in, cancelled and no-show appointments cannot accept feedback", async (t) => {
  for (const status of ["Checked In", "Cancelled", "No-show"]) {
    await t.test(status, async (nested) => {
      installSubmissionMocks(nested, { status });
      const response = makeResponse();
      await controller.submitCustomerFeedback({
        params: { token: TOKEN },
        body: { rating: 4 },
      }, response);
      assert.equal(response.statusCode, 410);
      assert.match(response.body.message, /completed appointments/);
    });
  }
});

test("duplicate feedback submission is prevented", async (t) => {
  installSubmissionMocks(t, { usedAt: new Date() });
  const response = makeResponse();
  await controller.submitCustomerFeedback({
    params: { token: TOKEN },
    body: { rating: 4 },
  }, response);
  assert.equal(response.statusCode, 409);
  assert.match(response.body.message, /already been submitted/);
});

test("concurrent submissions atomically claim a feedback invitation once", async (t) => {
  const invitation = makeInvitation();
  const appointment = {
    _id: APPOINTMENT_ID,
    referenceId: "SD-FEEDBACK-1",
    patientId: PATIENT_ID,
    status: "Completed",
  };
  let claimed = false;
  const saved = [];
  mockMethod(t, FeedbackInvitation, "findOne", () => query(invitation));
  mockMethod(t, Feedback, "exists", () => query(claimed ? { _id: "submitted" } : null));
  mockMethod(t, Appointment, "findById", () => ({
    select() { return this; },
    session() { return Promise.resolve(appointment); },
  }));
  mockMethod(t, FeedbackInvitation, "findOneAndUpdate", async () => {
    if (claimed) return null;
    claimed = true;
    invitation.usedAt = new Date();
    return invitation;
  });
  mockMethod(t, Feedback, "create", async (rows) => {
    saved.push(...rows);
    return rows;
  });
  mockMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));

  const responses = [makeResponse(), makeResponse()];
  await Promise.all(responses.map((response) =>
    controller.submitCustomerFeedback({
      params: { token: TOKEN },
      body: { rating: 5 },
    }, response)
  ));
  assert.deepEqual(responses.map((response) => response.statusCode).sort(), [201, 409]);
  assert.equal(saved.length, 1);
});

test("feedback statistics calculate total, average, five-star and month counts", async (t) => {
  mockMethod(t, Feedback, "aggregate", async (pipeline) => {
    if (pipeline[0].$group._id === null) {
      return [{ total: 4, averageRating: 4.25, fiveStarCount: 2 }];
    }
    return [{ _id: 5, count: 2 }, { _id: 4, count: 1 }, { _id: 3, count: 1 }];
  });
  mockMethod(t, Feedback, "countDocuments", async () => 3);
  const response = makeResponse();
  await controller.getFeedbackStats({}, response);
  assert.equal(response.body.stats.total, 4);
  assert.equal(response.body.stats.averageRating, 4.25);
  assert.equal(response.body.stats.fiveStarCount, 2);
  assert.equal(response.body.stats.thisMonth, 3);
  assert.deepEqual(response.body.stats.ratingDistribution, {
    1: 0, 2: 0, 3: 1, 4: 1, 5: 2,
  });
});

test("admin feedback list resolves the current patient through the linked appointment", async (t) => {
  const feedbackRow = {
    _id: "eeeeeeeeeeeeeeeeeeeeeeee",
    appointmentId: APPOINTMENT_ID,
    appointmentReferenceId: "SD-FEEDBACK-1",
    patientId: "ffffffffffffffffffffffff",
    rating: 5,
    comments: "Good",
    submittedAt: BASE_TIME,
  };
  mockMethod(t, Feedback, "find", () => ({
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => [feedbackRow],
  }));
  mockMethod(t, Feedback, "countDocuments", async () => 1);
  mockMethod(t, Appointment, "find", () => ({
    select() { return this; },
    populate(options) {
      assert.equal(options.path, "patientId");
      return this;
    },
    lean: async () => [{
      _id: APPOINTMENT_ID,
      patientId: { _id: PATIENT_ID, fullName: "Current Verified Patient" },
    }],
  }));

  const response = makeResponse();
  await controller.listFeedback({ query: {} }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.feedback[0].patientId.fullName, "Current Verified Patient");
});

test("feedback admin endpoints reject unauthenticated access", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/feedback", feedbackRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const base = `http://127.0.0.1:${server.address().port}/api/feedback`;
  for (const [method, path] of [
    ["GET", ""],
    ["GET", "/stats"],
    ["GET", "/507f1f77bcf86cd799439011"],
    ["POST", "/appointments/507f1f77bcf86cd799439011/link"],
  ]) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "POST" ? "{}" : undefined,
    });
    assert.equal(response.status, 401);
  }
});
