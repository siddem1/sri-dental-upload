const { createHash, randomBytes, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const Dentist = require("../models/Dentist");
const AuditLog = require("../models/AuditLog");
const {
  getClinicSettings,
  getDuration,
  assertSlotAvailable,
  reservationLockKeys,
} = require("../services/appointmentWorkflow");
const { parseDateTime, dateKeyInTimeZone, isValidDateKey } = require("../services/dateTime");
const { withSchedulingLocks } = require("../services/schedulingLocks");
const {
  normalizePhone,
  normalizeEmail,
  normalizeName,
  identityLockKey,
  findOrCreatePatient,
} = require("../services/patientService");
const { STATUS_TRANSITIONS, assertStatusTransition, assertProposalCanBeAccepted } = require("../services/statusTransitions");
const mockWhatsApp = require("../services/mockWhatsAppIntegration");
const { populateAppointmentContacts } = require("../services/appointmentContact");
const { issueFeedbackInvitation } = require("../services/feedbackInvitations");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeDiagnosticMessage(message) {
  return String(message || "")
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, "[REDACTED_MONGODB_URI]")
    .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[REDACTED_PHONE]")
    .replace(
      /\b(patientName|phone|email|password|secret|tokenHash?)\b\s*[:=]\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^,}\s]+)/gi,
      "$1=[REDACTED]"
    )
    .slice(0, 1000);
}

function projectStack(error) {
  return String(error.stack || "")
    .split("\n")
    .filter((line) => /[\\/](controllers|services|models|routes)[\\/]/.test(line) && !/[\\/]node_modules[\\/]/.test(line))
    .slice(0, 8);
}

function sendError(
  res,
  error,
  fallback = "Unable to process appointment request.",
  operation = "appointment request"
) {
  const status = error.statusCode ||
    (["ValidationError", "CastError"].includes(error.name) ? 400 : 500);
  if (status >= 500) {
    if (process.env.NODE_ENV === "development") {
      console.error("[Appointment diagnostic]", {
        operation,
        name: error.name,
        code: error.code,
        codeName: error.codeName,
        message: sanitizeDiagnosticMessage(error.message),
        stack: projectStack(error),
      });
    } else {
      console.error("Appointment workflow failed:", error.name);
    }
  }
  return res.status(status).json({
    success: false,
    message: status >= 500 ? fallback : error.message,
  });
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getProposalDuration(proposal, appointment, settings, dentist) {
  const heldMinutes = proposal.startAt && proposal.endAt
    ? Math.round((new Date(proposal.endAt) - new Date(proposal.startAt)) / 60000)
    : 0;
  return proposal.durationMinutes || heldMinutes ||
    getDuration(settings, appointment.treatment, dentist);
}

function appendHistory(appointment, toStatus, actorType, adminId, notes = "") {
  appointment.statusHistory.push({
    fromStatus: appointment.status,
    toStatus,
    actorType,
    adminId: adminId || null,
    notes,
  });
  appointment.status = toStatus;
}

async function audit(session, adminId, action, appointment, previousValues, updatedValues) {
  await AuditLog.create(
    [{
      actorId: adminId,
      action,
      entityType: "appointment",
      entityId: String(appointment._id),
      previousValues,
      updatedValues,
    }],
    { session }
  );
}

function appointmentSnapshot(appointment) {
  return {
    status: appointment.status,
    confirmedDate: appointment.confirmedDate,
    confirmedTime: appointment.confirmedTime,
    dentistId: appointment.dentistId,
    resourceId: appointment.resourceId,
  };
}

function validateSlotInput(body) {
  body = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  if (!DATE_PATTERN.test(body.date || "") || !isValidDateKey(body.date)) {
    const error = new Error("Enter a valid appointment date.");
    error.statusCode = 400;
    throw error;
  }
  if (!TIME_PATTERN.test(body.time || "")) {
    const error = new Error("Enter an appointment time in 24-hour format.");
    error.statusCode = 400;
    throw error;
  }
  if (!mongoose.isValidObjectId(body.dentistId)) {
    const error = new Error("Select a valid dentist.");
    error.statusCode = 400;
    throw error;
  }
}

function getCustomerResponseUrl(req, token) {
  const base = (process.env.CUSTOMER_APP_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/appointment-response/${encodeURIComponent(token)}`;
}

async function findAppointment(id, session, includeTokens = false) {
  let query = Appointment.findById(id);
  if (includeTokens) query = query.select("+proposals.tokenHash");
  if (session) query = query.session(session);
  return query;
}

async function populateAppointmentDetails(appointment) {
  if (!appointment) return appointment;
  let populated = appointment;
  if (typeof appointment.populate === "function") {
    if (typeof appointment.$session === "function") appointment.$session(null);
    await appointment.populate("dentistId", "name specialization");
  } else {
    populated = await Appointment.populate(appointment, {
      path: "dentistId",
      select: "name specialization",
    });
  }
  const [withCurrentContact] = await populateAppointmentContacts([populated]);
  return withCurrentContact;
}

async function expireStaleProposals() {
  const now = new Date();
  const staleAppointments = await Appointment.find({
    status: "Awaiting Customer Confirmation",
    proposals: { $elemMatch: { responseStatus: "offered", expiresAt: { $lte: now } } },
  }).select("+proposals.tokenHash");

  for (const candidate of staleAppointments) {
    const expired = candidate.proposals.filter(
      (proposal) => proposal.responseStatus === "offered" && proposal.expiresAt <= now
    );
    const locks = expired.flatMap((proposal) =>
      reservationLockKeys(proposal.date, proposal.dentistId, proposal.resourceId)
    );
    await withSchedulingLocks(locks, async () => {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const appointment = await findAppointment(candidate._id, session, true);
          if (!appointment || appointment.status !== "Awaiting Customer Confirmation") return;
          let changed = false;
          for (const proposal of appointment.proposals) {
            if (proposal.responseStatus === "offered" && proposal.expiresAt <= now) {
              proposal.responseStatus = "expired";
              proposal.respondedAt = now;
              changed = true;
            }
          }
          if (!changed) return;
          const stillWaiting = appointment.proposals.some(
            (proposal) => proposal.responseStatus === "offered" && proposal.expiresAt > now
          );
          if (!stillWaiting) {
            const nextStatus = appointment.confirmedStartAt
              ? "Reschedule Requested"
              : "Pending Admin Review";
            appendHistory(appointment, nextStatus, "system", null, "All proposed slots expired");
          }
          await appointment.save({ session });
        });
      } finally {
        await session.endSession();
      }
    });
  }
}

exports.createAppointment = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Appointment details must be an object." });
    }
    const {
      patientName,
      phone,
      email,
      treatment,
      requestedDate,
      requestedTime,
      appointmentDate,
      appointmentTime,
      message,
      privacyConsent,
      whatsappConsent,
    } = req.body;

    const date = requestedDate || appointmentDate;
    const time = requestedTime || appointmentTime;
    if (
      typeof patientName !== "string" ||
      patientName.trim().length < 2 ||
      patientName.trim().length > 100 ||
      typeof phone !== "string" ||
      !/^\+[1-9]\d{7,14}$/.test(phone) ||
      !treatment ||
      !date ||
      !time ||
      privacyConsent !== true ||
      typeof whatsappConsent !== "boolean"
    ) {
      return res.status(400).json({
        success: false,
        message: "Check the required details, phone number and consent selections.",
      });
    }

    if (!isValidDateKey(date) || !TIME_PATTERN.test(time)) {
      return res.status(400).json({ success: false, message: "Invalid preferred date or time." });
    }
    if (email && !emailPattern.test(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    if (typeof message === "string" && message.length > 500) {
      return res.status(400).json({ success: false, message: "Notes must be 500 characters or fewer." });
    }

    const settings = await getClinicSettings();
    const requestedStartAt = parseDateTime(date, time, settings.timezone);
    if (requestedStartAt <= new Date()) {
      return res.status(400).json({ success: false, message: "Please select a future preferred time." });
    }

    const submittedAt = new Date();
    const patientInput = {
      fullName: patientName.trim().replace(/\s+/g, " "),
      phone: normalizePhone(phone),
      email: normalizeEmail(email),
      privacyConsentAt: submittedAt,
      whatsappConsent,
      whatsappConsentAt: whatsappConsent ? submittedAt : null,
    };
    const patientLock = identityLockKey({
      normalizedName: normalizeName(patientInput.fullName),
      normalizedPhone: patientInput.phone,
      normalizedEmail: patientInput.email,
    });

    let appointment;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const referenceId = `SD-${randomBytes(6).toString("hex").toUpperCase()}`;
      try {
        await withSchedulingLocks([patientLock], async () => {
          const session = await mongoose.startSession();
          try {
            await session.withTransaction(async () => {
              const { patient } = await findOrCreatePatient(patientInput, session);
              const [createdAppointment] = await Appointment.create([{
                referenceId,
                patientId: patient._id,
                patientName: patientInput.fullName,
                phone: patientInput.phone,
                email: patientInput.email || undefined,
                treatment,
                requestedDate: date,
                requestedTime: time,
                requestedStartAt,
                appointmentDate: date,
                appointmentTime: time,
                message: typeof message === "string" ? message.trim() : "",
                privacyConsentAt: submittedAt,
                whatsappConsent,
                whatsappConsentAt: whatsappConsent ? submittedAt : null,
                privacyNoticeVersion: "current",
                status: "Pending Admin Review",
                statusHistory: [{
                  fromStatus: null,
                  toStatus: "Pending Admin Review",
                  actorType: "customer",
                  notes: "Appointment request submitted",
                }],
              }], { session });
              appointment = createdAppointment;
            });
          } finally {
            await session.endSession();
          }
        });
        break;
      } catch (error) {
        if (error.code !== 11000 || attempt === 2) throw error;
      }
    }

    await mockWhatsApp.notifyRequested(appointment);
    return res.status(201).json({
      success: true,
      message: "Your appointment request is pending clinic review. It is not confirmed yet.",
      appointmentId: appointment._id,
      referenceId: appointment.referenceId,
      status: appointment.status,
    });
  } catch (error) {
    return sendError(res, error, "Unable to submit appointment request.");
  }
};

exports.getAppointments = async (req, res) => {
  try {
    await expireStaleProposals();
    const { status, search, from, to } = req.query;
    const filter = {};
    if (status && status !== "All") filter.status = status;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(`${from}T00:00:00.000Z`);
      if (to) filter.createdAt.$lt = new Date(`${to}T23:59:59.999Z`);
    }
    if (search) {
      const expression = new RegExp(String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const matchingPatients = await Patient.find({
        mergedInto: null,
        $or: [{ fullName: expression }, { phone: expression }],
      }).select("_id").lean();
      filter.$or = [
        { referenceId: expression },
        { patientName: expression },
        { phone: expression },
        { treatment: expression },
        { patientId: { $in: matchingPatients.map((patient) => patient._id) } },
      ];
    }

    const appointments = await Appointment.find(filter)
      .select("-proposals.tokenHash")
      .populate("dentistId", "name specialization")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    const appointmentsWithCurrentContacts = await populateAppointmentContacts(appointments);

    const settings = await getClinicSettings();
    const today = dateKeyInTimeZone(new Date(), settings.timezone);
    const grouped = await Appointment.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]);
    const stats = Object.fromEntries(grouped.map((item) => [item._id, item.count]));
    stats.total = await Appointment.countDocuments();
    stats.newRequests = await Appointment.countDocuments({
      status: "Pending Admin Review",
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    stats.today = await Appointment.countDocuments({
      $or: [{ confirmedDate: today }, { requestedDate: today, status: "Pending Admin Review" }],
      status: { $nin: ["Cancelled", "No-show"] },
    });

    return res.json({
      success: true,
      appointments: appointmentsWithCurrentContacts,
      stats,
      timezone: settings.timezone,
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve appointments.");
  }
};

exports.getAppointment = async (req, res) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .select("-proposals.tokenHash")
      .populate("dentistId", "name specialization")
      .lean();
    if (!appointment) {
      return res.status(404).json({ success: false, message: "Appointment not found." });
    }
    const [appointmentWithCurrentContact] = await populateAppointmentContacts([appointment]);
    return res.json({ success: true, appointment: appointmentWithCurrentContact });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve appointment.");
  }
};

exports.checkAvailability = async (req, res) => {
  try {
    validateSlotInput(req.query);
    const settings = await getClinicSettings();
    const dentist = await Dentist.findOne({ _id: req.query.dentistId, isActive: true });
    if (!dentist) {
      return res.status(400).json({ success: false, message: "Select an active dentist." });
    }
    const durationMinutes = getDuration(settings, req.query.treatment || "", dentist);
    try {
      const slot = await assertSlotAvailable({
        date: req.query.date,
        time: req.query.time,
        durationMinutes,
        dentist,
        resourceId: req.query.resourceId || null,
        settings,
      });
      return res.json({
        success: true,
        available: true,
        durationMinutes,
        startAt: slot.startAt,
        endAt: slot.endAt,
      });
    } catch (error) {
      if (error.statusCode === 409) {
        return res.json({ success: true, available: false, message: error.message });
      }
      throw error;
    }
  } catch (error) {
    return sendError(res, error, "Unable to check appointment availability.");
  }
};

exports.confirmAppointment = async (req, res) => {
  try {
    validateSlotInput(req.body);
    const { date, time, dentistId, resourceId = null } = req.body;
    const settings = await getClinicSettings();
    const dentist = await Dentist.findOne({ _id: dentistId, isActive: true });
    if (!dentist) {
      return res.status(400).json({ success: false, message: "Select an active dentist." });
    }

    const result = await withSchedulingLocks(
      reservationLockKeys(date, dentistId, resourceId),
      async () => {
        const session = await mongoose.startSession();
        let updated;
        try {
          await session.withTransaction(async () => {
            const appointment = await findAppointment(req.params.id, session);
            if (!appointment) {
              const error = new Error("Appointment not found.");
              error.statusCode = 404;
              throw error;
            }
            if (!["Pending Admin Review", "Reschedule Requested"].includes(appointment.status)) {
              const error = new Error("Only a pending or reschedule-requested appointment can be confirmed.");
              error.statusCode = 409;
              throw error;
            }
            if (appointment.status === "Pending Admin Review" &&
              (appointment.requestedDate !== date || appointment.requestedTime !== time)) {
              const error = new Error("A different time must be proposed to the customer, not confirmed directly.");
              error.statusCode = 409;
              throw error;
            }
            if (appointment.status === "Reschedule Requested" &&
              (appointment.confirmedDate !== date || appointment.confirmedTime !== time)) {
              const error = new Error("A changed appointment time must be proposed and accepted by the customer.");
              error.statusCode = 409;
              throw error;
            }

            const previous = appointmentSnapshot(appointment);
            const durationMinutes = getDuration(settings, appointment.treatment, dentist);
            const slot = await assertSlotAvailable({
              appointmentId: appointment.id,
              date,
              time,
              durationMinutes,
              dentist,
              resourceId,
              settings,
              session,
            });

            appointment.confirmedDate = date;
            appointment.confirmedTime = time;
            appointment.confirmedStartAt = slot.startAt;
            appointment.confirmedEndAt = slot.endAt;
            appointment.durationMinutes = durationMinutes;
            appointment.dentistId = dentist._id;
            appointment.resourceId = resourceId;
            appointment.proposals.forEach((proposal) => {
              if (proposal.responseStatus === "offered") {
                proposal.responseStatus = "expired";
                proposal.respondedAt = new Date();
              }
            });
            appendHistory(appointment, "Confirmed", "admin", req.admin._id, "Slot availability verified");
            await appointment.save({ session });
            await audit(session, req.admin._id, "appointment.confirmed", appointment, previous, appointmentSnapshot(appointment));
            updated = appointment;
          });
        } finally {
          await session.endSession();
        }
        return updated;
      }
    );

    const responseAppointment = await populateAppointmentDetails(result);
    const latestHistory = Array.isArray(result.statusHistory)
      ? result.statusHistory[result.statusHistory.length - 1]
      : null;
    if (latestHistory?.fromStatus === "Reschedule Requested") {
      await mockWhatsApp.notifyRevised(responseAppointment);
    } else {
      await mockWhatsApp.notifyConfirmed(responseAppointment);
    }
    return res.json({
      success: true,
      message: "Appointment confirmed.",
      appointment: responseAppointment,
    });
  } catch (error) {
    return sendError(res, error, "Unable to confirm appointment.");
  }
};

exports.proposeSlots = async (req, res) => {
  try {
    const { proposals } = req.body;
    if (!Array.isArray(proposals) || proposals.length < 1 || proposals.length > 5) {
      return res.status(400).json({ success: false, message: "Provide between one and five alternative slots." });
    }
    const settings = await getClinicSettings();
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) return res.status(404).json({ success: false, message: "Appointment not found." });
    if (!["Pending Admin Review", "Reschedule Requested", "Awaiting Customer Confirmation"].includes(appointment.status)) {
      return res.status(409).json({ success: false, message: "This appointment cannot receive alternative slots." });
    }

    const added = [];
    for (const candidate of proposals) {
      validateSlotInput(candidate);
      const dentist = await Dentist.findOne({ _id: candidate.dentistId, isActive: true });
      if (!dentist) {
        return res.status(400).json({ success: false, message: "Each proposed slot needs an active dentist." });
      }
      const resourceId = candidate.resourceId || null;
      const slot = await withSchedulingLocks(
        reservationLockKeys(candidate.date, candidate.dentistId, resourceId),
        async () => {
          const current = await Appointment.findById(req.params.id);
          if (!current) {
            const error = new Error("Appointment not found.");
            error.statusCode = 404;
            throw error;
          }
          const durationMinutes = getDuration(settings, current.treatment, dentist);
          const times = await assertSlotAvailable({
            appointmentId: current.id,
            date: candidate.date,
            time: candidate.time,
            durationMinutes,
            dentist,
            resourceId,
            settings,
          });
          const rawToken = randomBytes(32).toString("base64url");
          const proposal = {
            proposalId: randomUUID(),
            date: candidate.date,
            time: candidate.time,
            startAt: times.startAt,
            endAt: times.endAt,
            durationMinutes,
            dentistId: dentist._id,
            resourceId,
            expiresAt: new Date(Date.now() + settings.proposalHoldMinutes * 60000),
            tokenHash: hashToken(rawToken),
            responseStatus: "offered",
          };

          const session = await mongoose.startSession();
          let updated;
          try {
            await session.withTransaction(async () => {
              const target = await findAppointment(req.params.id, session, true);
              if (!target || !["Pending Admin Review", "Reschedule Requested", "Awaiting Customer Confirmation"].includes(target.status)) {
                const error = new Error("Appointment status changed; reload and try again.");
                error.statusCode = 409;
                throw error;
              }
              const previous = appointmentSnapshot(target);
              target.proposals.push(proposal);
              appendHistory(target, "Awaiting Customer Confirmation", "admin", req.admin._id, "Alternative time slot proposed");
              await target.save({ session });
              await audit(session, req.admin._id, "appointment.slot_proposed", target, previous, {
                status: target.status,
                proposal: { date: candidate.date, time: candidate.time, dentistId: dentist._id, resourceId },
              });
              updated = target;
            });
          } finally {
            await session.endSession();
          }
          return {
            proposalId: proposal.proposalId,
            date: proposal.date,
            time: proposal.time,
            expiresAt: proposal.expiresAt,
            responseUrl: getCustomerResponseUrl(req, rawToken),
            appointment: updated,
          };
        }
      );
      added.push(slot);
      await mockWhatsApp.notifyProposed(slot.appointment, {
        proposalId: slot.proposalId,
      });
    }

    let latest = await Appointment.findById(req.params.id).select("-proposals.tokenHash").lean();
    latest = await populateAppointmentDetails(latest);
    return res.status(201).json({
      success: true,
      message: "Alternative slots are held until their expiry and await customer confirmation.",
      proposals: added.map(({ appointment: _appointment, ...proposal }) => proposal),
      appointment: latest,
    });
  } catch (error) {
    return sendError(res, error, "Unable to propose alternative slots.");
  }
};

async function applyProposalDecision(appointment, proposal, decision, actorType, adminId, session) {
  const previous = appointmentSnapshot(appointment);
  try {
    assertProposalCanBeAccepted(appointment.status, proposal.responseStatus, proposal.expiresAt);
  } catch (error) {
    if (error.statusCode === 410) {
      proposal.responseStatus = "expired";
      proposal.respondedAt = new Date();
      await appointment.save({ session });
    }
    throw error;
  }

  proposal.responseStatus = decision === "accept" ? "accepted" : "declined";
  proposal.respondedAt = new Date();
  if (decision === "accept") {
    const settings = await getClinicSettings();
    const dentist = await Dentist.findOne({ _id: proposal.dentistId, isActive: true }).session(session);
    if (!dentist) {
      const error = new Error("The proposed dentist is no longer available.");
      error.statusCode = 409;
      throw error;
    }
    const durationMinutes = getProposalDuration(proposal, appointment, settings, dentist);
    const slot = await assertSlotAvailable({
      appointmentId: appointment.id,
      date: proposal.date,
      time: proposal.time,
      durationMinutes,
      dentist,
      resourceId: proposal.resourceId,
      settings,
      session,
    });
    appointment.confirmedDate = proposal.date;
    appointment.confirmedTime = proposal.time;
    appointment.confirmedStartAt = slot.startAt;
    appointment.confirmedEndAt = slot.endAt;
    appointment.dentistId = dentist._id;
    appointment.resourceId = proposal.resourceId;
    appointment.durationMinutes = durationMinutes;
    appointment.proposals.forEach((item) => {
      if (item.responseStatus === "offered") {
        item.responseStatus = "expired";
        item.respondedAt = new Date();
      }
    });
    appendHistory(appointment, "Confirmed", actorType, adminId, "Customer accepted proposed slot");
  } else {
    const respondedAt = new Date();
    appointment.proposals.forEach((item) => {
      if (item !== proposal && item.responseStatus === "offered") {
        item.responseStatus = "expired";
        item.respondedAt = respondedAt;
      }
    });
    const fallbackStatus = appointment.confirmedStartAt ? "Reschedule Requested" : "Pending Admin Review";
    appendHistory(appointment, fallbackStatus, actorType, adminId, "Customer declined and requested another time");
  }
  await appointment.save({ session });
  if (adminId) {
    await audit(
      session,
      adminId,
      decision === "accept" ? "appointment.proposal_accepted" : "appointment.proposal_declined",
      appointment,
      previous,
      appointmentSnapshot(appointment)
    );
  }
  return appointment;
}

exports.getCustomerProposal = async (req, res) => {
  let operation = "validate customer response token format";
  try {
    if (typeof req.params.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(req.params.token)) {
      return res.status(400).json({ success: false, message: "This response link is not valid." });
    }
    const tokenHash = hashToken(req.params.token);
    operation = "Appointment.findOne customer proposal token lookup";
    const appointment = await Appointment.findOne({ "proposals.tokenHash": tokenHash })
      .select(
        "referenceId treatment requestedDate requestedTime durationMinutes status " +
        "proposals.proposalId proposals.date proposals.time proposals.expiresAt " +
        "proposals.responseStatus proposals.dentistId proposals.resourceId " +
        "proposals.startAt proposals.endAt +proposals.tokenHash"
      )
      .lean();
    const proposal = appointment?.proposals.find((item) => item.tokenHash === tokenHash);
    if (!appointment || !proposal) {
      return res.status(404).json({ success: false, message: "This appointment response link is invalid." });
    }
    if (proposal.responseStatus !== "offered" || appointment.status !== "Awaiting Customer Confirmation") {
      return res.status(410).json({ success: false, message: "This appointment response link has already been used or is no longer available." });
    }
    if (proposal.expiresAt <= new Date()) {
      return res.status(410).json({ success: false, message: "This proposed appointment slot has expired." });
    }
    operation = "Dentist.findById customer proposal display details";
    const dentist = await Dentist.findById(proposal.dentistId)
      .select("name appointmentDurationMinutes")
      .lean();
    if (!dentist) {
      return res.status(409).json({ success: false, message: "The proposed dentist is no longer available." });
    }
    operation = "ClinicSettings.findOneAndUpdate customer proposal duration";
    const settings = await getClinicSettings();
    const durationMinutes = getProposalDuration(proposal, appointment, settings, dentist);
    return res.json({
      success: true,
      proposal: {
        referenceId: appointment.referenceId,
        requestedDate: appointment.requestedDate,
        requestedTime: appointment.requestedTime,
        date: proposal.date,
        time: proposal.time,
        dentistName: dentist.name,
        durationMinutes,
        expiresAt: proposal.expiresAt,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve this appointment proposal.", operation);
  }
};

exports.respondToProposal = async (req, res) => {
  let operation = "validate customer response decision";
  try {
    const decision = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body.decision
      : undefined;
    if (!["accept", "decline"].includes(decision)) {
      return res.status(400).json({ success: false, message: "Choose accept or decline." });
    }
    if (typeof req.params.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(req.params.token)) {
      return res.status(400).json({ success: false, message: "This response link is not valid." });
    }
    const tokenHash = hashToken(req.params.token);
    operation = "Appointment.findOne customer proposal token lookup";
    const lookup = await Appointment.findOne({ "proposals.tokenHash": tokenHash })
      .select(
        "_id status proposals.proposalId proposals.tokenHash proposals.date proposals.time " +
        "proposals.startAt proposals.endAt proposals.durationMinutes proposals.dentistId " +
        "proposals.resourceId proposals.expiresAt proposals.responseStatus"
      )
      .lean();
    const matchedProposal = lookup?.proposals.find((item) => item.tokenHash === tokenHash);
    if (!lookup || !matchedProposal) {
      return res.status(404).json({ success: false, message: "This appointment response link is invalid." });
    }
    if (matchedProposal.responseStatus !== "offered") {
      return res.status(410).json({ success: false, message: "This appointment response link has already been used." });
    }
    if (matchedProposal.expiresAt <= new Date()) {
      return res.status(410).json({ success: false, message: "This proposed appointment slot has expired." });
    }

    operation = "SchedulingLock and customer response transaction";
    const result = await withSchedulingLocks(
      reservationLockKeys(matchedProposal.date, matchedProposal.dentistId, matchedProposal.resourceId),
      async () => {
        const session = await mongoose.startSession();
        let updated;
        try {
          await session.withTransaction(async () => {
            const appointment = await findAppointment(lookup._id, session, true);
            const proposal = appointment.proposals.find((item) => item.tokenHash === tokenHash);
            updated = await applyProposalDecision(appointment, proposal, decision, "customer", null, session);
          });
        } finally {
          await session.endSession();
        }
        return updated;
      }
    );
    if (decision === "accept") {
      await mockWhatsApp.notifyRevised(result, matchedProposal);
    }
    return res.json({
      success: true,
      message: decision === "accept" ? "Your appointment time is confirmed." : "Your response has been recorded. The clinic will contact you.",
      status: result.status,
    });
  } catch (error) {
    return sendError(res, error, "Unable to record your response.", operation);
  }
};

exports.recordStaffAcceptance = async (req, res) => {
  try {
    const { proposalId } = req.body;
    const lookup = await Appointment.findById(req.params.id).select("+proposals.tokenHash").lean();
    const proposal = lookup?.proposals.find((item) => item.proposalId === proposalId);
    if (!proposal) return res.status(404).json({ success: false, message: "Proposal not found." });

    const updated = await withSchedulingLocks(
      reservationLockKeys(proposal.date, proposal.dentistId, proposal.resourceId),
      async () => {
        const session = await mongoose.startSession();
        let result;
        try {
          await session.withTransaction(async () => {
            const appointment = await findAppointment(req.params.id, session, true);
            const currentProposal = appointment.proposals.find((item) => item.proposalId === proposalId);
            result = await applyProposalDecision(appointment, currentProposal, "accept", "admin", req.admin._id, session);
          });
        } finally {
          await session.endSession();
        }
        return result;
      }
    );
    const responseAppointment = await populateAppointmentDetails(updated);
    await mockWhatsApp.notifyRevised(responseAppointment, proposal);
    return res.json({
      success: true,
      message: "Customer acceptance recorded and slot confirmed.",
      appointment: responseAppointment,
    });
  } catch (error) {
    return sendError(res, error, "Unable to record customer acceptance.");
  }
};

exports.issueProposalResponseLink = async (req, res) => {
  try {
    const session = await mongoose.startSession();
    let responseUrl;
    let expiresAt;
    try {
      await session.withTransaction(async () => {
        const appointment = await findAppointment(req.params.id, session, true);
        const proposal = appointment?.proposals.find(
          (item) => item.proposalId === req.params.proposalId
        );
        if (!appointment || !proposal) {
          const error = new Error("Proposal not found.");
          error.statusCode = 404;
          throw error;
        }
        if (appointment.status !== "Awaiting Customer Confirmation" ||
          proposal.responseStatus !== "offered" ||
          proposal.expiresAt <= new Date()) {
          const error = new Error("This proposal is no longer available for a customer response.");
          error.statusCode = 409;
          throw error;
        }

        const previousValues = { proposalId: proposal.proposalId, responseLink: "previous token invalidated" };
        const rawToken = randomBytes(32).toString("base64url");
        proposal.tokenHash = hashToken(rawToken);
        await appointment.save({ session });
        await audit(session, req.admin._id, "appointment.proposal_link_issued", appointment, previousValues, {
          proposalId: proposal.proposalId,
          expiresAt: proposal.expiresAt,
        });
        responseUrl = getCustomerResponseUrl(req, rawToken);
        expiresAt = proposal.expiresAt;
      });
    } finally {
      await session.endSession();
    }
    return res.json({
      success: true,
      responseUrl,
      expiresAt,
      message: "A new secure response link was issued; any previous link for this proposal is invalid.",
    });
  } catch (error) {
    return sendError(res, error, "Unable to issue a customer response link.");
  }
};

exports.updateAppointment = async (req, res) => {
  const { status, notes } = req.body && typeof req.body === "object" ? req.body : {};
  if (!Object.values(STATUS_TRANSITIONS).some((allowed) => allowed.includes(status))) {
    return res.status(400).json({ success: false, message: "Use the scheduling actions to confirm or propose an appointment." });
  }

  try {
    const session = await mongoose.startSession();
    let appointment;
    try {
      await session.withTransaction(async () => {
        appointment = await findAppointment(req.params.id, session);
        if (!appointment) {
          const error = new Error("Appointment not found.");
          error.statusCode = 404;
          throw error;
        }
        assertStatusTransition(appointment.status, status, appointment.confirmedStartAt);
        const previous = appointmentSnapshot(appointment);
        const now = new Date();
        if (status === "Checked In") {
          appointment.checkedInAt = now;
          appointment.checkedInBy = req.admin._id;
        } else if (status === "Completed") {
          appointment.completedAt = now;
          appointment.completedBy = req.admin._id;
        } else if (status === "No-show") {
          appointment.noShowAt = now;
          appointment.noShowBy = req.admin._id;
        } else if (status === "Cancelled") {
          appointment.cancelledAt = now;
          appointment.cancelledBy = req.admin._id;
          appointment.proposals.forEach((proposal) => {
            if (proposal.responseStatus === "offered") {
              proposal.responseStatus = "expired";
              proposal.respondedAt = now;
            }
          });
        }
        appendHistory(appointment, status, "admin", req.admin._id, typeof notes === "string" ? notes.slice(0, 500) : "");
        await appointment.save({ session });
        await audit(session, req.admin._id, `appointment.${status.toLowerCase().replaceAll(" ", "_")}`, appointment, previous, appointmentSnapshot(appointment));
      });
    } finally {
      await session.endSession();
    }
    const responseAppointment = await populateAppointmentDetails(appointment);
    if (status === "Cancelled") await mockWhatsApp.notifyCancelled(responseAppointment);
    let feedbackUrl;
    if (status === "Completed") {
      try {
        const invitation = await issueFeedbackInvitation(responseAppointment, req.admin._id);
        feedbackUrl = invitation.feedbackUrl;
      } catch (invitationError) {
        console.warn("Feedback invitation could not be issued:", invitationError.name);
      }
      await mockWhatsApp.notifyCompleted(responseAppointment);
    }
    return res.json({
      success: true,
      appointment: responseAppointment,
      ...(feedbackUrl ? { feedbackUrl } : {}),
    });
  } catch (error) {
    return sendError(res, error, "Unable to update appointment status.");
  }
};

exports.staffRequestReschedule = async (req, res) => {
  try {
    const session = await mongoose.startSession();
    let appointment;
    try {
      await session.withTransaction(async () => {
        appointment = await findAppointment(req.params.id, session);
        if (!appointment) {
          const error = new Error("Appointment not found.");
          error.statusCode = 404;
          throw error;
        }
        if (appointment.status !== "Confirmed") {
          const error = new Error("Only confirmed appointments can be rescheduled.");
          error.statusCode = 409;
          throw error;
        }
        const previous = appointmentSnapshot(appointment);
        appendHistory(appointment, "Reschedule Requested", "admin", req.admin._id, "Customer rescheduling request recorded by staff");
        await appointment.save({ session });
        await audit(session, req.admin._id, "appointment.reschedule_requested", appointment, previous, appointmentSnapshot(appointment));
      });
    } finally {
      await session.endSession();
    }
    const responseAppointment = await populateAppointmentDetails(appointment);
    await mockWhatsApp.notifyRescheduleRequested(responseAppointment);
    return res.json({ success: true, appointment: responseAppointment });
  } catch (error) {
    return sendError(res, error, "Unable to record rescheduling request.");
  }
};
