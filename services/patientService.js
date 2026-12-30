const { createHash } = require("node:crypto");
const Patient = require("../models/Patient");

function normalizeName(value) {
  if (typeof value !== "string") {
    const error = new Error("Patient name is required.");
    error.statusCode = 400;
    throw error;
  }
  const normalized = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  if (normalized.length < 2 || normalized.length > 100) {
    const error = new Error("Patient name must be between 2 and 100 characters.");
    error.statusCode = 400;
    throw error;
  }
  return normalized;
}

function normalizePhone(value) {
  if (typeof value !== "string") {
    const error = new Error("Enter a valid phone number with country code.");
    error.statusCode = 400;
    throw error;
  }
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  if (/^[6-9]\d{9}$/.test(compact)) return `+91${compact}`;
  const error = new Error("Enter a valid phone number with country code.");
  error.statusCode = 400;
  throw error;
}

function normalizeEmail(value) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") {
    const error = new Error("Enter a valid email address.");
    error.statusCode = 400;
    throw error;
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const error = new Error("Enter a valid email address.");
    error.statusCode = 400;
    throw error;
  }
  return email;
}

function identityLockKey({ normalizedPhone }) {
  const identity = `phone:${normalizedPhone}`;
  return `patient-identity:${createHash("sha256").update(identity).digest("hex")}`;
}

function exactIdentityMatch(patient, identity) {
  return Boolean(
    identity.normalizedEmail &&
    patient.normalizedName === identity.normalizedName &&
    patient.normalizedPhone === identity.normalizedPhone &&
    patient.normalizedEmail === identity.normalizedEmail &&
    patient.identityReviewStatus !== "pending"
  );
}

function classifyPatientIdentity(identity, candidates) {
  const exactMatches = candidates.filter((candidate) => exactIdentityMatch(candidate, identity));
  if (candidates.length === 1 && exactMatches.length === 1) {
    return { kind: "match", patient: exactMatches[0], candidates };
  }
  return {
    kind: "create",
    candidates,
    needsReview: candidates.length > 0,
  };
}

async function findOrCreatePatient(input, session) {
  const identity = {
    fullName: input.fullName.trim().replace(/\s+/g, " "),
    normalizedName: normalizeName(input.fullName),
    phone: normalizePhone(input.phone),
    normalizedPhone: normalizePhone(input.phone),
    email: normalizeEmail(input.email),
  };
  identity.normalizedEmail = identity.email;

  const possibleMatchConditions = [{ normalizedPhone: identity.normalizedPhone }];
  if (identity.normalizedEmail) {
    possibleMatchConditions.push({ normalizedEmail: identity.normalizedEmail });
  }

  let candidatesQuery = Patient.find({
    mergedInto: null,
    $or: possibleMatchConditions,
  }).select("+normalizedName +normalizedPhone +normalizedEmail");
  if (session) candidatesQuery = candidatesQuery.session(session);
  const candidates = await candidatesQuery;
  const classification = classifyPatientIdentity(identity, candidates);

  if (classification.kind === "match") {
    const patient = classification.patient;
    patient.privacyConsentAt = input.privacyConsentAt || new Date();
    patient.whatsappConsent = input.whatsappConsent === true;
    patient.whatsappConsentAt = input.whatsappConsent === true
      ? input.whatsappConsentAt || new Date()
      : null;
    await patient.save({ session });
    return { patient, created: false, needsReview: false };
  }

  const patientValues = {
    fullName: identity.fullName,
    normalizedName: identity.normalizedName,
    phone: identity.phone,
    normalizedPhone: identity.normalizedPhone,
    email: identity.email,
    normalizedEmail: identity.normalizedEmail,
    privacyConsentAt: input.privacyConsentAt || new Date(),
    whatsappConsent: input.whatsappConsent === true,
    whatsappConsentAt: input.whatsappConsent === true
      ? input.whatsappConsentAt || new Date()
      : null,
    identityReviewStatus: classification.needsReview ? "pending" : "clear",
    possibleDuplicatePatientIds: candidates.map((candidate) => candidate._id),
  };

  const [patient] = await Patient.create([patientValues], { session });
  return {
    patient,
    created: true,
    needsReview: classification.needsReview,
  };
}

module.exports = {
  normalizeName,
  normalizePhone,
  normalizeEmail,
  identityLockKey,
  exactIdentityMatch,
  classifyPatientIdentity,
  findOrCreatePatient,
};
