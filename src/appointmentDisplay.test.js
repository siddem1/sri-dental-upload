import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarEventTitle,
  schedulingOptionLabel,
} from "./appointmentDisplay.js";

test("scheduling dropdown and calendar use the latest appointment contact fields", () => {
  const appointment = {
    referenceId: "SD-123",
    patientName: "Updated Patient",
    phone: "+919876543210",
    status: "Pending Admin Review",
    treatment: "General Checkup",
  };
  assert.equal(
    schedulingOptionLabel(appointment),
    "SD-123 — Updated Patient · +919876543210 (Pending Admin Review)"
  );
  assert.equal(calendarEventTitle(appointment), "Updated Patient · General Checkup");
});
