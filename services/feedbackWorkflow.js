const { createHash, randomBytes } = require("node:crypto");

const DEFAULT_EXPIRY_DAYS = 7;
const MAX_EXPIRY_DAYS = 90;

function hashFeedbackToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getFeedbackExpiryDays(value = process.env.FEEDBACK_LINK_EXPIRY_DAYS) {
  if (value === undefined || value === "") return DEFAULT_EXPIRY_DAYS;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > MAX_EXPIRY_DAYS) {
    throw new Error("FEEDBACK_LINK_EXPIRY_DAYS must be an integer from 1 to 90.");
  }
  return days;
}

function buildFeedbackUrl(token, frontendUrl = process.env.FRONTEND_URL) {
  if (!frontendUrl) throw new Error("FRONTEND_URL is required to issue feedback links.");
  let base;
  try {
    base = new URL(frontendUrl);
  } catch {
    throw new Error("FRONTEND_URL must be an absolute URL.");
  }
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) {
    throw new Error("FRONTEND_URL must be an HTTP(S) URL without credentials.");
  }
  return new URL(`/feedback/${encodeURIComponent(token)}`, base.origin).toString();
}

function makeFeedbackToken() {
  return randomBytes(32).toString("base64url");
}

function getAppointmentReference(appointment) {
  return appointment.referenceId || `LEGACY-${String(appointment._id)}`;
}

function feedbackExpiryDate(now = Date.now(), days = getFeedbackExpiryDays()) {
  return new Date(now + days * 24 * 60 * 60 * 1000);
}

function validateFeedbackSubmission(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Feedback must be an object." };
  }
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
    return { error: "Choose a rating from 1 to 5." };
  }
  if (body.comments !== undefined && typeof body.comments !== "string") {
    return { error: "Comments must be text." };
  }
  const comments = (body.comments || "").trim();
  if (comments.length > 1000) {
    return { error: "Comments must be 1000 characters or fewer." };
  }
  return { value: { rating: body.rating, comments } };
}

module.exports = {
  DEFAULT_EXPIRY_DAYS,
  hashFeedbackToken,
  getFeedbackExpiryDays,
  buildFeedbackUrl,
  makeFeedbackToken,
  getAppointmentReference,
  feedbackExpiryDate,
  validateFeedbackSubmission,
};
