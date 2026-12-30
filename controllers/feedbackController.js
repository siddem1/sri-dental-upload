const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Feedback = require("../models/Feedback");
const FeedbackInvitation = require("../models/FeedbackInvitation");
const Patient = require("../models/Patient");
const { isValidDateKey } = require("../services/dateTime");
const {
  hashFeedbackToken,
  validateFeedbackSubmission,
} = require("../services/feedbackWorkflow");
const { issueFeedbackInvitation } = require("../services/feedbackInvitations");

const PAGE_LIMIT_DEFAULT = 20;
const PAGE_LIMIT_MAX = 100;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function sendError(res, error, fallback = "Unable to process feedback request.") {
  const status = error.statusCode ||
    (["ValidationError", "CastError"].includes(error.name) ? 400 : 500);
  if (status >= 500) console.error("Feedback request failed:", error.name);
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
  return Number.isInteger(limit) && limit > 0
    ? Math.min(limit, PAGE_LIMIT_MAX)
    : PAGE_LIMIT_DEFAULT;
}

function escapedRegex(value) {
  return new RegExp(String(value).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

function customerTokenError(res, status, message) {
  return res.status(status).json({ success: false, state: "unavailable", message });
}

async function findCustomerInvitation(token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  return FeedbackInvitation.findOne({ tokenHash: hashFeedbackToken(token) });
}

exports.getCustomerFeedback = async (req, res) => {
  try {
    const invitation = await findCustomerInvitation(req.params.token);
    if (!invitation) {
      return customerTokenError(res, 404, "This feedback link is invalid.");
    }

    const feedback = await Feedback.exists({ appointmentId: invitation.appointmentId });
    if (feedback || invitation.usedAt) {
      return res.json({ success: true, state: "submitted" });
    }
    if (invitation.expiresAt <= new Date()) {
      return customerTokenError(res, 410, "This feedback link has expired.");
    }
    const appointment = await Appointment.findById(invitation.appointmentId)
      .select("_id status");
    if (!appointment || appointment.status !== "Completed") {
      return customerTokenError(res, 404, "This feedback link is unavailable.");
    }
    return res.json({ success: true, state: "ready" });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve this feedback form.");
  }
};

exports.submitCustomerFeedback = async (req, res) => {
  try {
    const token = req.params.token;
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) {
      return customerTokenError(res, 404, "This feedback link is invalid.");
    }
    const validation = validateFeedbackSubmission(req.body);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }
    const tokenHash = hashFeedbackToken(token);
    const now = new Date();
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const invitation = await FeedbackInvitation.findOne({ tokenHash }).session(session);
        if (!invitation) {
          throw Object.assign(new Error("This feedback link is invalid."), { statusCode: 404 });
        }
        if (invitation.usedAt ||
            await Feedback.exists({ appointmentId: invitation.appointmentId }).session(session)) {
          throw Object.assign(new Error("Feedback has already been submitted."), { statusCode: 409 });
        }
        if (invitation.expiresAt <= now) {
          throw Object.assign(new Error("This feedback link has expired."), { statusCode: 410 });
        }

        const appointment = await Appointment.findById(invitation.appointmentId)
          .select("_id referenceId patientId status")
          .session(session);
        if (!appointment || appointment.status !== "Completed") {
          throw Object.assign(new Error("Feedback is available only for completed appointments."), { statusCode: 410 });
        }
        const claimed = await FeedbackInvitation.findOneAndUpdate(
          {
            _id: invitation._id,
            tokenHash,
            usedAt: null,
            expiresAt: { $gt: now },
          },
          { $set: { usedAt: now } },
          { returnDocument: "after", session }
        );
        if (!claimed) {
          throw Object.assign(new Error("Feedback has already been submitted."), { statusCode: 409 });
        }
        await Feedback.create([{
          appointmentId: appointment._id,
          appointmentReferenceId: invitation.appointmentReferenceId ||
            appointment.referenceId || `LEGACY-${String(appointment._id)}`,
          patientId: appointment.patientId || invitation.patientId || null,
          rating: validation.value.rating,
          comments: validation.value.comments,
          submittedAt: now,
        }], { session });
      });
    } finally {
      await session.endSession();
    }
    return res.status(201).json({
      success: true,
      state: "submitted",
      message: "Thank you for sharing your feedback.",
    });
  } catch (error) {
    if (error.code === 11000) {
      return customerTokenError(res, 409, "Feedback has already been submitted.");
    }
    if (error.statusCode) {
      return customerTokenError(res, error.statusCode, error.message);
    }
    return sendError(res, error, "Unable to submit feedback.");
  }
};

exports.issueAppointmentFeedbackLink = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.appointmentId)) {
      return res.status(400).json({ success: false, message: "Invalid appointment ID." });
    }
    const appointment = await Appointment.findById(req.params.appointmentId)
      .select("_id referenceId patientId status");
    if (!appointment) {
      return res.status(404).json({ success: false, message: "Appointment not found." });
    }
    const invitation = await issueFeedbackInvitation(appointment, req.admin?._id);
    return res.json({
      success: true,
      feedbackUrl: invitation.feedbackUrl,
      expiresAt: invitation.expiresAt,
      message: invitation.action === "feedback.link_reissued"
        ? "A replacement feedback link was issued; the previous link is no longer valid."
        : "Feedback link issued.",
    });
  } catch (error) {
    return sendError(res, error, "Unable to issue a feedback link.");
  }
};

function feedbackFilter(query) {
  const filter = {};
  if (query.rating !== undefined && query.rating !== "") {
    const rating = Number(query.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      const error = new Error("Rating filter must be from 1 to 5.");
      error.statusCode = 400;
      throw error;
    }
    filter.rating = rating;
  }
  const dateFilter = {};
  if (query.from) {
    if (!isValidDateKey(query.from)) {
      const error = new Error("Enter a valid start date.");
      error.statusCode = 400;
      throw error;
    }
    const from = new Date(`${query.from}T00:00:00.000Z`);
    if (Number.isNaN(from.getTime())) {
      const error = new Error("Enter a valid start date.");
      error.statusCode = 400;
      throw error;
    }
    dateFilter.$gte = from;
  }
  if (query.to) {
    if (!isValidDateKey(query.to)) {
      const error = new Error("Enter a valid end date.");
      error.statusCode = 400;
      throw error;
    }
    const to = new Date(`${query.to}T00:00:00.000Z`);
    if (Number.isNaN(to.getTime())) {
      const error = new Error("Enter a valid end date.");
      error.statusCode = 400;
      throw error;
    }
    to.setUTCDate(to.getUTCDate() + 1);
    dateFilter.$lt = to;
  }
  if (dateFilter.$gte && dateFilter.$lt && dateFilter.$gte >= dateFilter.$lt) {
    const error = new Error("The end date must be on or after the start date.");
    error.statusCode = 400;
    throw error;
  }
  if (Object.keys(dateFilter).length) filter.submittedAt = dateFilter;
  return filter;
}

exports.listFeedback = async (req, res) => {
  try {
    const filter = feedbackFilter(req.query);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      const expression = escapedRegex(search);
      const patients = await Patient.find({
        mergedInto: null,
        fullName: expression,
      }).select("_id").lean();
      const appointmentsForPatients = patients.length
        ? await Appointment.find({
          patientId: { $in: patients.map((patient) => patient._id) },
        }).select("_id").lean()
        : [];
      const or = [
        { appointmentReferenceId: expression },
        { appointmentId: { $in: appointmentsForPatients.map((appointment) => appointment._id) } },
      ];
      if (mongoose.isValidObjectId(search)) {
        or.push({ appointmentId: search });
      }
      filter.$or = or;
    }
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);
    const [feedbackRows, total] = await Promise.all([
      Feedback.find(filter)
        .select("appointmentId appointmentReferenceId patientId rating comments submittedAt")
        .sort({ submittedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Feedback.countDocuments(filter),
    ]);
    const appointments = feedbackRows.length
      ? await Appointment.find({
        _id: { $in: feedbackRows.map((item) => item.appointmentId) },
      })
        .select("patientId")
        .populate({
          path: "patientId",
          select: "fullName",
          match: { mergedInto: null },
        })
        .lean()
      : [];
    const patientByAppointmentId = new Map(
      appointments.map((appointment) => [
        String(appointment._id),
        appointment.patientId || null,
      ])
    );
    const feedback = feedbackRows.map((item) => ({
      ...item,
      patientId: patientByAppointmentId.get(String(item.appointmentId)) || null,
    }));
    return res.json({
      success: true,
      feedback,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve feedback.");
  }
};

exports.getFeedbackStats = async (_req, res) => {
  try {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [overall, monthly, ratings] = await Promise.all([
      Feedback.aggregate([{
        $group: {
          _id: null,
          total: { $sum: 1 },
          averageRating: { $avg: "$rating" },
          fiveStarCount: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
        },
      }]),
      Feedback.countDocuments({ submittedAt: { $gte: monthStart, $lte: now } }),
      Feedback.aggregate([
        { $group: { _id: "$rating", count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]),
    ]);
    const ratingDistribution = Object.fromEntries(
      [1, 2, 3, 4, 5].map((rating) => [rating, 0])
    );
    for (const row of ratings) ratingDistribution[row._id] = row.count;
    return res.json({
      success: true,
      stats: {
        total: overall[0]?.total || 0,
        averageRating: overall[0]?.averageRating || 0,
        fiveStarCount: overall[0]?.fiveStarCount || 0,
        thisMonth: monthly,
        ratingDistribution,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve feedback statistics.");
  }
};

exports.getFeedback = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid feedback ID." });
    }
    const feedback = await Feedback.findById(req.params.id)
      .select("appointmentId appointmentReferenceId patientId rating comments submittedAt createdAt")
      .lean();
    if (!feedback) {
      return res.status(404).json({ success: false, message: "Feedback not found." });
    }
    const appointment = await Appointment.findById(feedback.appointmentId)
      .select("patientId")
      .populate({
        path: "patientId",
        select: "fullName",
        match: { mergedInto: null },
      })
      .lean();
    return res.json({
      success: true,
      feedback: {
        ...feedback,
        patientId: appointment?.patientId || null,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to retrieve feedback details.");
  }
};

module.exports.feedbackFilter = feedbackFilter;
