const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeName,
  normalizePhone,
  identityLockKey,
  classifyPatientIdentity,
} = require("../services/patientService");

const identity = {
  normalizedName: "jane doe",
  normalizedPhone: "+919876543210",
  normalizedEmail: "jane@example.com",
};

test("patient identity normalization is consistent for names and Indian phone numbers", () => {
  assert.equal(normalizeName("  JANE   Doe "), "jane doe");
  assert.equal(normalizePhone("9876543210"), "+919876543210");
});

test("identity locks serialize concurrent submissions sharing a phone without merging them", () => {
  const first = identityLockKey({
    normalizedName: "jane doe",
    normalizedPhone: "+919876543210",
    normalizedEmail: "jane@example.com",
  });
  const familyMember = identityLockKey({
    normalizedName: "john doe",
    normalizedPhone: "+919876543210",
    normalizedEmail: "john@example.com",
  });
  assert.equal(first, familyMember);
});

test("a shared phone number does not automatically merge different family members", () => {
  const familyMember = {
    normalizedName: "john doe",
    normalizedPhone: identity.normalizedPhone,
    normalizedEmail: "",
    identityReviewStatus: "clear",
  };
  const result = classifyPatientIdentity(identity, [familyMember]);
  assert.equal(result.kind, "create");
  assert.equal(result.needsReview, true);
});

test("an exact unique name, phone and email match can reuse a reviewed patient", () => {
  const exactPatient = {
    normalizedName: identity.normalizedName,
    normalizedPhone: identity.normalizedPhone,
    normalizedEmail: identity.normalizedEmail,
    identityReviewStatus: "clear",
  };
  assert.equal(classifyPatientIdentity(identity, [exactPatient]).kind, "match");
});

test("ambiguous and pending identities are kept separate for staff review", () => {
  const exactPatient = {
    normalizedName: identity.normalizedName,
    normalizedPhone: identity.normalizedPhone,
    normalizedEmail: identity.normalizedEmail,
    identityReviewStatus: "clear",
  };
  const ambiguous = classifyPatientIdentity(identity, [exactPatient, exactPatient]);
  const pending = classifyPatientIdentity(identity, [{ ...exactPatient, identityReviewStatus: "pending" }]);
  assert.equal(ambiguous.kind, "create");
  assert.equal(ambiguous.needsReview, true);
  assert.equal(pending.kind, "create");
  assert.equal(pending.needsReview, true);
});
