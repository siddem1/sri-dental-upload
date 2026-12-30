const test = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.WHATSAPP_MODE = "mock";
process.env.WHATSAPP_MOCK_FAIL = "true";

const { manualRetryEligible } = require("../mockWhatsApp");
const WhatsAppLog = require("../models/WhatsAppLog");
const { createMock, memoryStore } = require("../mockWhatsApp/service");

test("manual retries are limited to failed events below three attempts", () => {
  assert.equal(manualRetryEligible({ status: "MOCK_FAILED", retryCount: 0 }), true);
  assert.equal(manualRetryEligible({ status: "MOCK_FAILED", retryCount: 2 }), true);
  assert.equal(manualRetryEligible({ status: "MOCK_FAILED", retryCount: 3 }), false);
  assert.equal(manualRetryEligible({ status: "SIMULATED", retryCount: 0 }), false);
  assert.equal(manualRetryEligible({ status: "RETRYING", retryCount: 1 }), false);
});

test("mock retry stays consent-gated and reports mock failures", () => {
  const mock = createMock({
    store: memoryStore(),
    enabled: true,
    fail: true,
  });
  assert.equal(mock.retry("confirmed", {
    appointmentId: "507f1f77bcf86cd799439012",
    consent: true,
  }), "MOCK_FAILED");
  assert.equal(mock.retry("confirmed", {
    appointmentId: "507f1f77bcf86cd799439012",
    consent: false,
  }), "SKIPPED");
});

test("WhatsApp log schema limits retries and stores only allowed statuses", () => {
  const log = new WhatsAppLog({
    eventKey: "507f1f77bcf86cd799439012:confirmed:once",
    appointmentId: "507f1f77bcf86cd799439012",
    referenceId: "SD-TEST",
    maskedMobile: "******3210",
    notificationType: "confirmed",
    messagePreview: "Your appointment is confirmed.",
    status: "MOCK_FAILED",
    retryCount: 1,
  });
  assert.equal(log.validateSync(), undefined);
  log.retryCount = 4;
  assert.equal(log.validateSync().errors["retryCount"].name, "ValidatorError");
});
