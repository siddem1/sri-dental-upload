const STATUS_TRANSITIONS = {
  "Pending Admin Review": ["Cancelled"],
  "Awaiting Customer Confirmation": ["Cancelled", "Reschedule Requested"],
  Confirmed: ["Checked In", "Cancelled", "No-show", "Reschedule Requested"],
  "Checked In": ["Completed"],
  "Reschedule Requested": ["Cancelled"],
};

function assertStatusTransition(currentStatus, nextStatus, confirmedStartAt, now = new Date()) {
  if (!STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
    const error = new Error(`Cannot change appointment from ${currentStatus} to ${nextStatus}.`);
    error.statusCode = 409;
    throw error;
  }
  if (
    nextStatus === "No-show" &&
    (!confirmedStartAt || new Date(confirmedStartAt) > now)
  ) {
    const error = new Error("No-show can only be recorded after the confirmed appointment time.");
    error.statusCode = 409;
    throw error;
  }
}

function assertProposalCanBeAccepted(status, responseStatus, expiresAt, now = new Date()) {
  if (status !== "Awaiting Customer Confirmation") {
    const error = new Error("This appointment is no longer waiting for a customer response.");
    error.statusCode = 409;
    throw error;
  }
  if (responseStatus !== "offered") {
    const error = new Error("This slot proposal has already been answered.");
    error.statusCode = 409;
    throw error;
  }
  if (new Date(expiresAt) <= now) {
    const error = new Error("This proposed slot has expired.");
    error.statusCode = 410;
    throw error;
  }
}

module.exports = { STATUS_TRANSITIONS, assertStatusTransition, assertProposalCanBeAccepted };
