const test = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.WHATSAPP_MODE = "mock";
process.env.WHATSAPP_MOCK_FAIL = "true";

const integration = require("../services/mockWhatsAppIntegration");

test("failed mock simulations are contained and reported", async () => {
  const result = await integration.notifyConfirmed({
    _id: "507f1f77bcf86cd799439012",
    status: "Confirmed",
    whatsappConsent: true,
    confirmedStartAt: new Date("2030-01-02T06:30:00.000Z"),
  });
  assert.equal(result, "MOCK_FAILED");
});
