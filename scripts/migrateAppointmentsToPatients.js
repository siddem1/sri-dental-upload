require("dotenv").config();

const mongoose = require("mongoose");
mongoose.set("autoIndex", false);

const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const {
  normalizeName,
  normalizePhone,
  normalizeEmail,
  identityLockKey,
  classifyPatientIdentity,
  findOrCreatePatient,
} = require("../services/patientService");
const { withSchedulingLocks } = require("../services/schedulingLocks");

function optionValue(name) {
  const argument = process.argv.find((value) => value.startsWith(`${name}=`));
  return argument ? argument.slice(name.length + 1) : null;
}

function normalizeAppointment(appointment) {
  const fullName = typeof appointment.patientName === "string"
    ? appointment.patientName.trim().replace(/\s+/g, " ")
    : "";
  const phone = normalizePhone(appointment.phone);
  const email = normalizeEmail(appointment.email);
  return {
    fullName,
    phone,
    email,
    normalizedName: normalizeName(fullName),
    normalizedPhone: phone,
    normalizedEmail: email,
    privacyConsentAt: appointment.privacyConsentAt || null,
    whatsappConsent: appointment.whatsappConsent === true,
    whatsappConsentAt: appointment.whatsappConsentAt || null,
  };
}

async function findCandidates(identity) {
  const conditions = [{ normalizedPhone: identity.normalizedPhone }];
  if (identity.normalizedEmail) conditions.push({ normalizedEmail: identity.normalizedEmail });
  return Patient.find({ mergedInto: null, $or: conditions })
    .select("+normalizedName +normalizedPhone +normalizedEmail")
    .lean();
}

async function previewMigration(appointments) {
  const plannedPatients = [];
  const result = { wouldLink: 0, wouldCreate: 0, wouldReview: 0, invalid: 0 };

  for (const appointment of appointments) {
    let identity;
    try {
      identity = normalizeAppointment(appointment);
    } catch {
      result.invalid += 1;
      continue;
    }

    const storedCandidates = await findCandidates(identity);
    const plannedCandidates = plannedPatients.filter((patient) =>
      patient.normalizedPhone === identity.normalizedPhone ||
      (identity.normalizedEmail && patient.normalizedEmail === identity.normalizedEmail)
    );
    const candidates = [...storedCandidates, ...plannedCandidates];
    const classification = classifyPatientIdentity(identity, candidates);
    if (classification.kind === "match") {
      result.wouldLink += 1;
    } else {
      result.wouldCreate += 1;
      if (classification.needsReview) result.wouldReview += 1;
      plannedPatients.push({
        _id: new mongoose.Types.ObjectId(),
        normalizedName: identity.normalizedName,
        normalizedPhone: identity.normalizedPhone,
        normalizedEmail: identity.normalizedEmail,
        identityReviewStatus: classification.needsReview ? "pending" : "clear",
      });
    }
  }
  return result;
}

async function applyMigration(appointments) {
  const result = { linked: 0, created: 0, flaggedForReview: 0, skipped: 0 };
  for (const item of appointments) {
    let input;
    try {
      input = normalizeAppointment(item);
    } catch {
      result.skipped += 1;
      continue;
    }

    const lockKey = identityLockKey(input);
    let migrationResult;
    await withSchedulingLocks([lockKey], async () => {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const appointment = await Appointment.findById(item._id).session(session);
          if (!appointment || appointment.patientId) {
            migrationResult = { skipped: true };
            return;
          }
          const match = await findOrCreatePatient(input, session);
          appointment.patientId = match.patient._id;
          await appointment.save({ session });
          migrationResult = {
            linked: !match.created,
            created: match.created,
            flaggedForReview: match.needsReview,
          };
        });
      } finally {
        await session.endSession();
      }
    });

    if (migrationResult?.skipped) result.skipped += 1;
    else {
      if (migrationResult?.linked) result.linked += 1;
      if (migrationResult?.created) result.created += 1;
      if (migrationResult?.flaggedForReview) result.flaggedForReview += 1;
    }
  }
  return result;
}

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required in the backend environment.");
  }
  const apply = process.argv.includes("--apply");
  const requestedLimit = Number.parseInt(optionValue("--limit"), 10);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 10000)
    : 0;

  await mongoose.connect(process.env.MONGO_URI, {
    dbName: "sri_dental",
    serverSelectionTimeoutMS: 15000,
  });

  const query = Appointment.find({
    $or: [{ patientId: null }, { patientId: { $exists: false } }],
  }).sort({ createdAt: 1 });
  if (limit) query.limit(limit);
  const appointments = await query.lean();

  console.log(`Mode: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(`Unlinked appointment records inspected: ${appointments.length}`);
  if (apply) {
    const result = await applyMigration(appointments);
    console.log(`Profiles created: ${result.created}`);
    console.log(`Appointments linked to existing profiles: ${result.linked}`);
    console.log(`Profiles flagged for duplicate review: ${result.flaggedForReview}`);
    console.log(`Skipped: ${result.skipped}`);
  } else {
    const result = await previewMigration(appointments);
    console.log(`Profiles that would be created: ${result.wouldCreate}`);
    console.log(`Appointments that would link to existing profiles: ${result.wouldLink}`);
    console.log(`New profiles that would need duplicate review: ${result.wouldReview}`);
    console.log(`Records with invalid identity data (left unchanged): ${result.invalid}`);
    console.log("No database records were changed. Add --apply to perform the migration.");
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Patient migration failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
