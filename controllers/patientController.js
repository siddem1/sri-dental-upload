const mongoose = require("mongoose");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const AuditLog = require("../models/AuditLog");
const {
  normalizeName,
  normalizePhone,
  normalizeEmail,
} = require("../services/patientService");
const {
  projectAppointmentContact,
  resetConsentAfterMobileChange,
} = require("../services/appointmentContact");

const PAGE_LIMIT_DEFAULT = 20;
const PAGE_LIMIT_MAX = 100;

function sendError(res, error, fallback = "Unable to process patient request.") {
  const status = error.statusCode ||
    (["ValidationError", "CastError"].includes(error.name) ? 400 : 500);
  if (status >= 500) console.error("Patient management failed:", error.name);
  return res.status(status).json({
    success: false,
    message: status >= 500 ? fallback : error.message,
  });
}

function parsePage(value, fallback = 1) {
  const page = Number.parseInt(value, 10);
  return Number.isInteger(page) && page > 0 ? page : fallback;
}

function parseLimit(value) {
  const limit = Number.parseInt(value, 10);
  if (!Number.isInteger(limit) || limit < 1) return PAGE_LIMIT_DEFAULT;
  return Math.min(limit, PAGE_LIMIT_MAX);
}

function escapedRegex(value) {
  return new RegExp(String(value).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

exports.listPatients = async (req, res) => {
  try {
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);
    const filter = { mergedInto: null };
    const reviewStatus = req.query.reviewStatus;
    if (["clear", "pending", "resolved_distinct"].includes(reviewStatus)) {
      filter.identityReviewStatus = reviewStatus;
    }
    if (req.query.search) {
      const regex = escapedRegex(req.query.search);
      filter.$or = [
        { fullName: regex },
        { phone: regex },
        { email: regex },
      ];
    }

    const [patients, total, activeTotal, pendingReviews, newThisMonth, linkedAppointments] =
      await Promise.all([
        Patient.find(filter)
          .sort({ fullName: 1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Patient.countDocuments(filter),
        Patient.countDocuments({ mergedInto: null }),
        Patient.countDocuments({ mergedInto: null, identityReviewStatus: "pending" }),
        Patient.countDocuments({
          mergedInto: null,
          createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) },
        }),
        Appointment.countDocuments({ patientId: { $ne: null } }),
      ]);

    const ids = patients.map((patient) => patient._id);
    const counts = ids.length
      ? await Appointment.aggregate([
        { $match: { patientId: { $in: ids } } },
        { $group: { _id: "$patientId", count: { $sum: 1 } } },
      ])
      : [];
    const countByPatient = new Map(counts.map((item) => [String(item._id), item.count]));

    return res.json({
      success: true,
      patients: patients.map((patient) => ({
        ...patient,
        appointmentCount: countByPatient.get(String(patient._id)) || 0,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      stats: {
        totalPatients: activeTotal,
        newThisMonth,
        needsDuplicateReview: pendingReviews,
        linkedAppointments,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve patient records.");
  }
};

exports.getPatient = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid patient ID." });
    }
    const patient = await Patient.findOne({ _id: req.params.id, mergedInto: null }).lean();
    if (!patient) return res.status(404).json({ success: false, message: "Patient not found." });

    const historyPage = parsePage(req.query.historyPage);
    const historyLimit = parseLimit(req.query.historyLimit);
    const historyFilter = { patientId: patient._id };
    const [appointments, totalAppointments] = await Promise.all([
      Appointment.find(historyFilter)
        .select("-proposals.tokenHash")
        .sort({ createdAt: -1 })
        .skip((historyPage - 1) * historyLimit)
        .limit(historyLimit)
        .lean(),
      Appointment.countDocuments(historyFilter),
    ]);
    const appointmentsWithCurrentContact = appointments.map((appointment) =>
      projectAppointmentContact(appointment, patient)
    );

    return res.json({
      success: true,
      patient,
      appointments: appointmentsWithCurrentContact,
      appointmentPagination: {
        page: historyPage,
        limit: historyLimit,
        total: totalAppointments,
        totalPages: Math.ceil(totalAppointments / historyLimit),
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve patient details.");
  }
};

exports.updatePatient = async (req, res) => {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ success: false, message: "Contact details must be an object." });
  }
  const updates = {};
  try {
    if (Object.prototype.hasOwnProperty.call(req.body, "fullName")) {
      if (typeof req.body.fullName !== "string") {
        return res.status(400).json({ success: false, message: "Enter a valid patient name." });
      }
      updates.fullName = req.body.fullName.trim().replace(/\s+/g, " ");
      updates.normalizedName = normalizeName(req.body.fullName);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, "phone")) {
      updates.phone = normalizePhone(req.body.phone);
      updates.normalizedPhone = updates.phone;
    }
    if (Object.prototype.hasOwnProperty.call(req.body, "email")) {
      updates.email = normalizeEmail(req.body.email);
      updates.normalizedEmail = updates.email;
    }
    if (Object.prototype.hasOwnProperty.call(req.body, "whatsappConsent")) {
      if (typeof req.body.whatsappConsent !== "boolean") {
        return res.status(400).json({ success: false, message: "WhatsApp consent must be true or false." });
      }
      if (req.body.whatsappConsent) {
        return res.status(400).json({
          success: false,
          message: "WhatsApp consent must be recorded by the patient through appointment booking.",
        });
      }
      updates.whatsappConsent = req.body.whatsappConsent;
      updates.whatsappConsentAt = null;
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: "Provide at least one contact or consent field to update." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid patient ID." });
    }

    const session = await mongoose.startSession();
    let updatedPatient;
    try {
      await session.withTransaction(async () => {
        const patient = await Patient.findOne({
          _id: req.params.id,
          mergedInto: null,
        })
          .select("+normalizedName +normalizedPhone +normalizedEmail")
          .session(session);
        if (!patient) {
          const error = new Error("Patient not found.");
          error.statusCode = 404;
          throw error;
        }

        resetConsentAfterMobileChange(updates, patient);
        const previousValues = {};
        for (const key of Object.keys(updates)) previousValues[key] = patient[key];
        Object.assign(patient, updates);

        const identityChanged = ["fullName", "phone", "email"].some((key) =>
          Object.prototype.hasOwnProperty.call(updates, key)
        );
        if (identityChanged) {
          const possibleMatchConditions = [{ normalizedPhone: patient.normalizedPhone }];
          if (patient.normalizedEmail) {
            possibleMatchConditions.push({ normalizedEmail: patient.normalizedEmail });
          }
          const matches = await Patient.find({
            _id: { $ne: patient._id },
            mergedInto: null,
            $or: possibleMatchConditions,
          }).select("_id").session(session);
          patient.possibleDuplicatePatientIds = matches.map((match) => match._id);
          patient.identityReviewStatus = matches.length ? "pending" : "clear";
          patient.reviewedBy = null;
          patient.reviewedAt = null;
        }

        await patient.save({ session });
        await AuditLog.create([{
          actorId: req.admin._id,
          action: "patient.contact_updated",
          entityType: "patient",
          entityId: String(patient._id),
          previousValues,
          updatedValues: {
            ...updates,
            identityReviewStatus: patient.identityReviewStatus,
          },
        }], { session });
        updatedPatient = patient;
      });
    } finally {
      await session.endSession();
    }

    return res.json({
      success: true,
      message: updatedPatient.identityReviewStatus === "pending"
        ? "Contact details updated. Potential duplicates were added to the review queue."
        : "Patient contact details updated.",
      patient: updatedPatient,
    });
  } catch (error) {
    return sendError(res, error, "Unable to update patient contact details.");
  }
};

exports.listDuplicateReviews = async (_req, res) => {
  try {
    const patients = await Patient.find({
      mergedInto: null,
      identityReviewStatus: "pending",
    })
      .sort({ createdAt: 1 })
      .limit(200)
    .populate({
      path: "possibleDuplicatePatientIds",
      select: "fullName phone email identityReviewStatus",
      match: { mergedInto: null },
    })
      .lean();
    return res.json({ success: true, patients });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve duplicate review items.");
  }
};

exports.resolveDuplicateReview = async (req, res) => {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ success: false, message: "A duplicate review decision is required." });
  }
  const { decision, targetPatientId } = req.body;
  if (!["distinct", "link"].includes(decision)) {
    return res.status(400).json({ success: false, message: "Decision must be 'distinct' or 'link'." });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid patient ID." });
  }
  if (decision === "link" && !mongoose.isValidObjectId(targetPatientId)) {
    return res.status(400).json({ success: false, message: "Choose a valid existing patient profile." });
  }

  try {
    const session = await mongoose.startSession();
    let sourcePatient;
    try {
      await session.withTransaction(async () => {
        const source = await Patient.findOne({
          _id: req.params.id,
          mergedInto: null,
          identityReviewStatus: "pending",
        }).session(session);
        if (!source) {
          const error = new Error("This patient is not awaiting duplicate review.");
          error.statusCode = 404;
          throw error;
        }
        const previousValues = {
          identityReviewStatus: source.identityReviewStatus,
          possibleDuplicatePatientIds: source.possibleDuplicatePatientIds,
          mergedInto: source.mergedInto,
        };
        if (decision === "link") {
          if (String(source._id) === String(targetPatientId) ||
            !source.possibleDuplicatePatientIds.some((id) => String(id) === String(targetPatientId))) {
            const error = new Error("Select one of the proposed duplicate profiles.");
            error.statusCode = 400;
            throw error;
          }
          const target = await Patient.findOne({
            _id: targetPatientId,
            mergedInto: null,
          }).session(session);
          if (!target) {
            const error = new Error("The selected target patient profile is unavailable.");
            error.statusCode = 404;
            throw error;
          }
          await Appointment.updateMany(
            { patientId: source._id },
            { $set: { patientId: target._id } },
            { session }
          );
          source.mergedInto = target._id;
          source.identityReviewStatus = "merged";
          source.possibleDuplicatePatientIds = [];
        } else {
          source.identityReviewStatus = "resolved_distinct";
        }
        source.reviewedBy = req.admin._id;
        source.reviewedAt = new Date();
        await source.save({ session });
        await AuditLog.create([{
          actorId: req.admin._id,
          action: decision === "link" ? "patient.duplicate_linked" : "patient.duplicate_reviewed_distinct",
          entityType: "patient",
          entityId: String(source._id),
          previousValues,
          updatedValues: {
            identityReviewStatus: source.identityReviewStatus,
            mergedInto: source.mergedInto,
            targetPatientId: decision === "link" ? targetPatientId : null,
          },
        }], { session });
        sourcePatient = source;
      });
    } finally {
      await session.endSession();
    }

    return res.json({
      success: true,
      message: decision === "link"
        ? "Appointment history was linked to the selected patient. The original profile remains preserved."
        : "The profiles were confirmed as separate patients.",
      patient: sourcePatient,
    });
  } catch (error) {
    return sendError(res, error, "Unable to resolve duplicate review.");
  }
};
