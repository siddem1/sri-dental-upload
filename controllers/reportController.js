
const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const Feedback = require("../models/Feedback");
const WhatsAppLog = require("../models/WhatsAppLog");

function getDateFilter(query) {
  const filter = {};

  if (query.from) {
    if (
      typeof query.from !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(query.from)
    ) {
      throw Object.assign(new Error("Invalid start date."), {
        statusCode: 400,
      });
    }

    const from = new Date(`${query.from}T00:00:00.000Z`);

    if (Number.isNaN(from.getTime()) ||
        from.toISOString().slice(0, 10) !== query.from) {
      throw Object.assign(new Error("Invalid start date."), {
        statusCode: 400,
      });
    }

    filter.$gte = from;
  }

  if (query.to) {
    if (
      typeof query.to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(query.to)
    ) {
      throw Object.assign(new Error("Invalid end date."), {
        statusCode: 400,
      });
    }

    const to = new Date(`${query.to}T00:00:00.000Z`);

    if (Number.isNaN(to.getTime()) ||
        to.toISOString().slice(0, 10) !== query.to) {
      throw Object.assign(new Error("Invalid end date."), {
        statusCode: 400,
      });
    }

    to.setUTCDate(to.getUTCDate() + 1);
    filter.$lt = to;
  }

  if (filter.$gte && filter.$lt && filter.$gte >= filter.$lt) {
    throw Object.assign(
      new Error("End date must be on or after start date."),
      { statusCode: 400 }
    );
  }

  return Object.keys(filter).length ? filter : null;
}

function sendError(res, error) {
  const status = error.statusCode || 500;

  if (status >= 500) {
    console.error("Reports request failed:", error);
  }

  return res.status(status).json({
    success: false,
    message: status >= 500
      ? "Unable to retrieve reports."
      : error.message,
  });
}

exports.getReportsOverview = async (req, res) => {
  try {
    const dateFilter = getDateFilter(req.query);

    const appointmentFilter = dateFilter
      ? { createdAt: dateFilter }
      : {};

    const activePatientFilter = { mergedInto: null };
    const periodPatientFilter = {
      ...activePatientFilter,
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const feedbackFilter = dateFilter
      ? { submittedAt: dateFilter }
      : {};

    const whatsappFilter = dateFilter
      ? { createdAt: dateFilter }
      : {};

    const [
      appointmentStats,
      patientStats,
      feedbackStats,
      whatsappStats,
    ] = await Promise.all([
      Appointment.aggregate([
        { $match: appointmentFilter },
        {
          $facet: {
            statuses: [
              { $group: { _id: "$status", count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
            treatments: [
              {
                $group: {
                  _id: { $ifNull: ["$treatment", "Unspecified"] },
                  count: { $sum: 1 },
                },
              },
              { $sort: { count: -1, _id: 1 } },
              { $limit: 10 },
            ],
            monthly: [
              {
                $group: {
                  _id: {
                    $dateToString: {
                      format: "%Y-%m",
                      date: "$createdAt",
                      timezone: "UTC",
                    },
                  },
                  count: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),

      Patient.aggregate([
        {
          $facet: {
            allTime: [
              { $match: activePatientFilter },
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  whatsappConsent: {
                    $sum: { $cond: ["$whatsappConsent", 1, 0] },
                  },
                  pendingIdentityReviews: {
                    $sum: {
                      $cond: [
                        { $eq: ["$identityReviewStatus", "pending"] },
                        1,
                        0,
                      ],
                    },
                  },
                },
              },
            ],
            period: [
              { $match: periodPatientFilter },
              {
                $group: {
                  _id: null,
                  newPatients: { $sum: 1 },
                  whatsappConsent: {
                    $sum: { $cond: ["$whatsappConsent", 1, 0] },
                  },
                },
              },
            ],
            monthly: [
              { $match: periodPatientFilter },
              {
                $group: {
                  _id: {
                    $dateToString: {
                      format: "%Y-%m",
                      date: "$createdAt",
                      timezone: "UTC",
                    },
                  },
                  count: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),

      Feedback.aggregate([
        { $match: feedbackFilter },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  averageRating: { $avg: "$rating" },
                  fiveStarCount: {
                    $sum: {
                      $cond: [{ $eq: ["$rating", 5] }, 1, 0],
                    },
                  },
                },
              },
            ],
            ratings: [
              { $group: { _id: "$rating", count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),

      WhatsAppLog.aggregate([
        { $match: whatsappFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            retries: { $sum: "$retryCount" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const appointments = appointmentStats[0] || {
      statuses: [],
      treatments: [],
      monthly: [],
    };
    const patients = patientStats[0] || { allTime: [], period: [], monthly: [] };
    const feedbackReport = feedbackStats[0] || {
      summary: [],
      ratings: [],
    };

    const statusCounts = {};
    for (const item of appointments.statuses) {
      statusCounts[item._id] = item.count;
    }

    const ratingDistribution = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    for (const item of feedbackReport.ratings) {
      ratingDistribution[item._id] = item.count;
    }

    const whatsappCounts = {
      SIMULATED: 0,
      MOCK_FAILED: 0,
      LOG_ERROR: 0,
      RETRYING: 0,
      totalRetries: 0,
    };

    for (const item of whatsappStats) {
      whatsappCounts[item._id] = item.count;
      whatsappCounts.totalRetries += item.retries || 0;
    }

    const feedback = feedbackReport.summary[0] || {
      total: 0,
      averageRating: 0,
      fiveStarCount: 0,
    };
    const allTimePatients = patients.allTime[0] || {
      total: 0,
      whatsappConsent: 0,
      pendingIdentityReviews: 0,
    };
    const periodPatients = patients.period[0] || {
      newPatients: 0,
      whatsappConsent: 0,
    };

    return res.json({
      success: true,
      filters: {
        from: req.query.from || null,
        to: req.query.to || null,
        mode: dateFilter ? "range" : "all-time",
      },
      reports: {
        appointments: {
          total: appointments.monthly.reduce(
            (total, item) => total + item.count,
            0
          ),
          statusCounts,
          monthly: appointments.monthly.map((item) => ({
            month: item._id,
            count: item.count,
          })),
          treatments: appointments.treatments.map((item) => ({
            treatment: item._id,
            count: item.count,
          })),
        },
        patients: {
          totalActive: allTimePatients.total,
          newPatients: periodPatients.newPatients,
          whatsappConsent: allTimePatients.whatsappConsent,
          periodWhatsappConsent: periodPatients.whatsappConsent,
          pendingIdentityReviews: allTimePatients.pendingIdentityReviews,
          monthly: patients.monthly.map((item) => ({
            month: item._id,
            count: item.count,
          })),
        },
        feedback: {
          total: feedback.total,
          averageRating: Number(
            (feedback.averageRating || 0).toFixed(2)
          ),
          fiveStarCount: feedback.fiveStarCount,
          fiveStarPercentage: feedback.total
            ? Number(((feedback.fiveStarCount / feedback.total) * 100).toFixed(1))
            : 0,
          ratingDistribution,
        },
        whatsapp: {
          ...whatsappCounts,
        },
      },
    });
  } catch (error) {
    return sendError(res, error);
  }
};
