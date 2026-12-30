const test = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.WHATSAPP_MODE = "mock";
process.env.WHATSAPP_MOCK_FAIL = "false";

const integration = require("../services/mockWhatsAppIntegration");

const baseAppointment = {
  _id: "507f1f77bcf86cd799439011",
  status: "Confirmed",
  whatsappConsent: true,
  confirmedStartAt: new Date("2030-01-02T06:30:00.000Z"),
  updatedAt: new Date("2030-01-01T06:00:00.000Z"),
  statusHistory: [{
    toStatus: "Confirmed",
    changedAt: new Date("2030-01-01T06:00:00.000Z"),
  }],
};

test("appointment notification is consent-gated", async () => {
  assert.equal(
    await integration.notifyRequested({ ...baseAppointment, whatsappConsent: false }),
    "SKIPPED"
  );
});

test("stable event ids prevent duplicate appointment notifications", async () => {
  assert.equal(await integration.notifyConfirmed(baseAppointment), "SIMULATED");
  assert.equal(await integration.notifyConfirmed(baseAppointment), "DUPLICATE");
});

test("reminder rows use confirmed appointment timestamps and stable confirmation ids", () => {
  const row = integration.buildReminderRow(baseAppointment);
  assert.equal(row.status, "Confirmed");
  assert.equal(row.consent, true);
  assert.equal(row.startMs, baseAppointment.confirmedStartAt.getTime());
  assert.equal(row.confirmedMs, baseAppointment.statusHistory[0].changedAt.getTime());
  assert.match(row.eventId, /^[A-Za-z0-9_-]+$/);
});

test("reminder rows skip withdrawn and terminal appointments", () => {
  for (const appointment of [
    { ...baseAppointment, whatsappConsent: false },
    { ...baseAppointment, status: "Cancelled" },
    { ...baseAppointment, status: "Completed" },
    { ...baseAppointment, status: "No-show" },
    { ...baseAppointment, status: "Reschedule Requested" },
    { ...baseAppointment, status: "Pending Admin Review" },
  ]) {
    assert.equal(integration.buildReminderRow(appointment), null);
  }
});

