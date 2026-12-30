const { test } = require("node:test");
const assert = require("node:assert/strict");
const Appointment = require("../models/Appointment");
const SchedulingLock = require("../models/SchedulingLock");
const {
  assertWithinClinicHours,
  assertSlotAvailable,
  isDentistAvailable,
} = require("../services/appointmentWorkflow");
const { withSchedulingLocks } = require("../services/schedulingLocks");
const {
  assertStatusTransition,
  assertProposalCanBeAccepted,
} = require("../services/statusTransitions");

function mockMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

function settings() {
  return {
    timezone: "UTC",
    holidays: [],
    workingHours: [
      { dayOfWeek: 1, isOpen: true, startTime: "09:00", endTime: "18:00" },
    ],
    resources: [],
    serviceDurations: [],
    defaultAppointmentDurationMinutes: 30,
  };
}

function dentist() {
  return {
    _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
    isActive: true,
    holidays: [],
    unavailableDates: [],
    availableDates: [],
    workingDays: [
      { dayOfWeek: 1, isWorking: true, startTime: "09:00", endTime: "18:00" },
    ],
    blockedSlots: [],
  };
}

test("clinic holidays, hours, dentist schedules and blocked slots make a slot unavailable", () => {
  const clinic = settings();
  assert.throws(
    () => assertWithinClinicHours(clinic, "2099-06-01", "08:30", 30),
    (error) => error.statusCode === 409
  );
  clinic.holidays.push("2099-06-01");
  assert.throws(
    () => assertWithinClinicHours(clinic, "2099-06-01", "10:00", 30),
    /closed/
  );
  assert.equal(isDentistAvailable(dentist(), "2099-06-01", "10:00", "10:30"), true);
  const blockedDentist = dentist();
  blockedDentist.blockedSlots.push({
    date: "2099-06-01",
    startTime: "10:15",
    endTime: "11:00",
  });
  assert.equal(isDentistAvailable(blockedDentist, "2099-06-01", "10:00", "10:30"), false);
});

test("a requested preference does not count as a reservation; only confirmed bookings and live holds conflict", async (t) => {
  let filterSeen;
  mockMethod(t, Appointment, "exists", async (filter) => {
    filterSeen = filter;
    return false;
  });
  await assertSlotAvailable({
    date: "2099-06-01",
    time: "10:00",
    durationMinutes: 30,
    dentist: dentist(),
    resourceId: null,
    settings: settings(),
  });
  const activeStatuses = filterSeen.$or[0].status.$in;
  assert.equal(activeStatuses.includes("Pending Admin Review"), false);
  assert.equal(activeStatuses.includes("Confirmed"), true);
  assert.equal(activeStatuses.includes("Cancelled"), false);
  assert.ok(filterSeen.$or.some((entry) => entry.proposals));
});

test("an overlapping confirmed booking prevents a real reservation", async (t) => {
  mockMethod(t, Appointment, "exists", async () => true);
  await assert.rejects(
    assertSlotAvailable({
      date: "2099-06-01",
      time: "10:00",
      durationMinutes: 30,
      dentist: dentist(),
      resourceId: null,
      settings: settings(),
    }),
    (error) => error.statusCode === 409
  );
});

test("the legacy unique preferred-slot index is absent from the new appointment schema", () => {
  const indexes = Appointment.schema.indexes();
  assert.equal(indexes.some(([keys, options]) =>
    keys.appointmentDate === 1 && keys.appointmentTime === 1 && options.unique
  ), false);
});

test("status transitions support acceptance, rescheduling, check-in, completion, cancellation and no-show rules", () => {
  assert.throws(() => assertStatusTransition("Pending Admin Review", "Confirmed"), (error) => error.statusCode === 409);
  assert.throws(() => assertStatusTransition("Confirmed", "Completed"), (error) => error.statusCode === 409);
  assert.doesNotThrow(() => assertStatusTransition("Confirmed", "Checked In"));
  assert.doesNotThrow(() => assertStatusTransition("Checked In", "Completed"));
  assert.doesNotThrow(() => assertStatusTransition("Confirmed", "Reschedule Requested"));
  assert.doesNotThrow(() => assertStatusTransition("Pending Admin Review", "Cancelled"));
  assert.throws(
    () => assertStatusTransition("Confirmed", "No-show", new Date("2026-06-01T10:00:00Z"), new Date("2026-06-01T09:00:00Z")),
    (error) => error.statusCode === 409
  );
  assert.doesNotThrow(
    () => assertStatusTransition("Confirmed", "No-show", new Date("2026-06-01T10:00:00Z"), new Date("2026-06-01T11:00:00Z"))
  );
  assert.doesNotThrow(() => assertProposalCanBeAccepted("Awaiting Customer Confirmation", "offered", new Date(Date.now() + 60000)));
  assert.throws(
    () => assertProposalCanBeAccepted("Cancelled", "offered", new Date(Date.now() + 60000)),
    (error) => error.statusCode === 409
  );
  assert.throws(
    () => assertProposalCanBeAccepted("Awaiting Customer Confirmation", "offered", new Date(Date.now() - 1)),
    (error) => error.statusCode === 410
  );
});

test("concurrent reservations for the same dentist and date are serialized", async (t) => {
  const locks = new Map();
  mockMethod(t, SchedulingLock, "findOneAndUpdate", async (filter, update) => {
    const current = locks.get(filter._id);
    if (!current || current.expiresAt <= filter.expiresAt.$lte) return null;
    return null;
  });
  mockMethod(t, SchedulingLock, "create", async (record) => {
    const current = locks.get(record._id);
    if (current && current.expiresAt > new Date()) {
      const error = new Error("duplicate lock");
      error.code = 11000;
      throw error;
    }
    locks.set(record._id, record);
    return record;
  });
  mockMethod(t, SchedulingLock, "deleteMany", async (filter) => {
    for (const key of filter._id.$in) {
      if (locks.get(key)?.owner === filter.owner) locks.delete(key);
    }
    return { deletedCount: 1 };
  });

  let inCriticalSection = 0;
  let maximumConcurrent = 0;
  const operation = () => withSchedulingLocks(["dentist:one:2026-06-01"], async () => {
    inCriticalSection += 1;
    maximumConcurrent = Math.max(maximumConcurrent, inCriticalSection);
    await new Promise((resolve) => setTimeout(resolve, 80));
    inCriticalSection -= 1;
  });

  await Promise.all([operation(), operation()]);
  assert.equal(maximumConcurrent, 1);
});
