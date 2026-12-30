const mongoose = require("mongoose");
const Feedback = require("../models/Feedback");
const FeedbackInvitation = require("../models/FeedbackInvitation");
const AuditLog = require("../models/AuditLog");
const {
  buildFeedbackUrl,
  feedbackExpiryDate,
  getAppointmentReference,
  hashFeedbackToken,
  makeFeedbackToken,
} = require("./feedbackWorkflow");

function createStatusError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function issueFeedbackInvitation(appointment, adminId) {
  if (appointment?.status !== "Completed") {
    throw createStatusError("Feedback links are available only for completed appointments.", 409);
  }
  if (!adminId || !mongoose.isValidObjectId(adminId)) {
    throw createStatusError("An authorized staff account is required to issue this link.", 403);
  }

  const token = makeFeedbackToken();
  const tokenHash = hashFeedbackToken(token);
  const feedbackUrl = buildFeedbackUrl(token);
  const now = new Date();
  const expiresAt = feedbackExpiryDate(now.getTime());
  const session = await mongoose.startSession();
  let action;
  try {
    await session.withTransaction(async () => {
      const existingFeedback = await Feedback.exists({
        appointmentId: appointment._id,
      }).session(session);
      if (existingFeedback) {
        throw createStatusError("Feedback has already been submitted for this appointment.", 409);
      }

      const invitation = await FeedbackInvitation.findOne({
        appointmentId: appointment._id,
      }).session(session);
      action = invitation ? "feedback.link_reissued" : "feedback.link_issued";
      let previousValues = null;
      if (invitation) {
        if (invitation.usedAt) {
          throw createStatusError("Feedback has already been submitted for this appointment.", 409);
        }
        previousValues = {
          issuedAt: invitation.issuedAt,
          expiresAt: invitation.expiresAt,
          replacementCount: invitation.replacementCount,
        };
        invitation.tokenHash = tokenHash;
        invitation.issuedAt = now;
        invitation.expiresAt = expiresAt;
        invitation.replacementCount += 1;
        await invitation.save({ session });
      } else {
        await FeedbackInvitation.create([{
          appointmentId: appointment._id,
          appointmentReferenceId: getAppointmentReference(appointment),
          patientId: appointment.patientId || null,
          tokenHash,
          issuedAt: now,
          expiresAt,
          usedAt: null,
          replacementCount: 0,
        }], { session });
      }

      await AuditLog.create([{
        actorId: adminId,
        action,
        entityType: "appointment",
        entityId: String(appointment._id),
        previousValues,
        updatedValues: {
          appointmentReferenceId: getAppointmentReference(appointment),
          expiresAt,
        },
      }], { session });
    });
  } finally {
    await session.endSession();
  }

  return {
    feedbackUrl,
    expiresAt,
    action,
  };
}

module.exports = { issueFeedbackInvitation };
