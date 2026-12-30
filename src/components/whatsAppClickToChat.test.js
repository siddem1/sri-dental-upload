import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  getWhatsAppNotificationType,
  maskIndianMobile,
  normalizeIndianMobile,
  openWhatsAppChat,
} from "./whatsAppClickToChat.js";

test("normalizes valid Indian mobile formats and rejects invalid numbers", () => {
  for (const phone of [
    "9876543210",
    "+91 98765 43210",
    "91-98765-43210",
    "09876543210",
    "+91 (987) 654-3210",
  ]) {
    assert.equal(normalizeIndianMobile(phone), "919876543210");
  }
  for (const phone of ["", "1234567890", "987654321", "+1 9876543210", "91987654321000"]) {
    assert.equal(normalizeIndianMobile(phone), "");
  }
});

test("requires explicit consent before creating a WhatsApp URL", () => {
  for (const consent of [false, undefined, null, "true", 1]) {
    assert.equal(buildWhatsAppUrl("9876543210", "Hello", consent), "");
  }
  assert.equal(buildWhatsAppUrl("9876543210", "Hello", true), "https://wa.me/919876543210?text=Hello");
});

test("confirmed and revised messages use the confirmed instant in India time", () => {
  const appointment = {
    status: "Confirmed",
    requestedDate: "2029-12-30",
    requestedTime: "10:00",
    confirmedDate: "2030-01-02",
    confirmedTime: "09:00",
    confirmedStartAt: "2030-01-02T03:30:00.000Z",
  };
  assert.equal(getWhatsAppNotificationType(appointment), "Appointment confirmed");
  const confirmation = buildWhatsAppMessage(appointment);
  assert.match(confirmation, /2 January 2030 at 9:00 am IST/);
  assert.doesNotMatch(confirmation, /2029/);

  appointment.statusHistory = [{
    fromStatus: "Confirmed",
    toStatus: "Reschedule Requested",
  }, {
    fromStatus: "Reschedule Requested",
    toStatus: "Awaiting Customer Confirmation",
  }, {
    fromStatus: "Awaiting Customer Confirmation",
    toStatus: "Confirmed",
  }];
  assert.equal(getWhatsAppNotificationType(appointment), "Revised appointment confirmation");
  assert.match(buildWhatsAppMessage(appointment), /Your revised appointment is confirmed/);

  appointment.statusHistory = [{
    fromStatus: "Reschedule Requested",
    toStatus: "Confirmed",
  }];
  assert.equal(getWhatsAppNotificationType(appointment), "Revised appointment confirmation");
  assert.match(buildWhatsAppMessage(appointment), /Your revised appointment is confirmed/);
});

test("generates templates for all supported appointment statuses", () => {
  const statuses = [
    "Pending Admin Review",
    "Confirmed",
    "Reschedule Requested",
    "Awaiting Customer Confirmation",
    "Cancelled",
    "Completed",
    "No-show",
  ];
  for (const status of statuses) {
    const appointment = {
      status,
      confirmedStartAt: "2030-01-02T03:30:00.000Z",
      confirmedDate: "2030-01-02",
      confirmedTime: "09:00",
    };
    const message = buildWhatsAppMessage(
      appointment,
      status === "Completed" ? "https://sri-dental.example/feedback/token" : ""
    );
    assert.ok(message, `expected template for ${status}`);
  }
  assert.equal(getWhatsAppNotificationType({ status: "Checked In" }), "");
});

test("completed manual WhatsApp draft requires and includes a valid feedback link", () => {
  const appointment = { status: "Completed" };
  assert.equal(buildWhatsAppMessage(appointment), "");
  const url = "https://sri-dental.example/feedback/secure-token";
  assert.match(buildWhatsAppMessage(appointment, url), new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("encodes the message and opens only through the mocked explicit action", () => {
  const message = "Hello,\n\nYour appointment is confirmed. & thank you!";
  const url = buildWhatsAppUrl("+91 98765 43210", message, true);
  assert.equal(url, `https://wa.me/919876543210?text=${encodeURIComponent(message)}`);
  assert.equal(decodeURIComponent(url.split("?text=")[1]), message);
  assert.equal(maskIndianMobile("+91 98765 43210"), "+91 ••••••3210");

  const opened = [];
  const originalWindow = globalThis.window;
  globalThis.window = { open: (...args) => opened.push(args) };
  try {
    assert.equal(openWhatsAppChat("9876543210", message, true), true);
    assert.deepEqual(opened, [[url, "_blank", "noopener,noreferrer"]]);
    assert.equal(openWhatsAppChat("9876543210", message, false), false);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test("messages do not include private appointment data or links", () => {
  const message = buildWhatsAppMessage({
    status: "Cancelled",
    requestedDate: "2030-01-02",
    requestedTime: "09:00",
    treatment: "Private treatment",
    message: "private patient note",
    phone: "9876543210",
    responseUrl: "http://localhost:5173/private",
  });
  assert.doesNotMatch(message, /Private treatment|private patient note|9876543210|localhost|responseUrl/);
});
