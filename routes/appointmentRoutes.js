// ==========================================
// 1. IMPORT REQUIRED PACKAGES
// ==========================================

const express = require("express");

const { rateLimit } = require("express-rate-limit");


// ==========================================
// 2. IMPORT APPOINTMENT CONTROLLERS
// ==========================================

const {
  createAppointment,
  getAppointments,
  getAppointment,
  checkAvailability,
  updateAppointment,
  confirmAppointment,
  proposeSlots,
  getCustomerProposal,
  respondToProposal,
  recordStaffAcceptance,
  issueProposalResponseLink,
  staffRequestReschedule,
} = require("../controllers/appointmentController");


// ==========================================
// 3. IMPORT AUTHENTICATION MIDDLEWARE
// ==========================================

const requireAdmin = require("../middleware/authMiddleware");


// ==========================================
// 4. CREATE EXPRESS ROUTER
// ==========================================

const router = express.Router();


// ==========================================
// 5. PUBLIC APPOINTMENT RATE LIMITER
// ==========================================

const publicRequestLimit = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 15,

  standardHeaders: true,

  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});


// ==========================================
// 6. CUSTOMER RESPONSE RATE LIMITER
// ==========================================

const publicResponseLimit = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 20,

  standardHeaders: true,

  legacyHeaders: false,

  message: {
    success: false,
    message:
      "Too many response attempts. Please try again later.",
  },
});


// ==========================================
// 7. CUSTOMER RESPONSE DEBUGGING
// ==========================================

const logCustomerResponse = (req, res, next) => {
  if (process.env.NODE_ENV === "development") {
    console.log("[Customer Response] Route reached");

    console.log("Request method:", req.method);

    console.log(
      "Response token received:",
      Boolean(req.params.token)
    );

    res.on("finish", () => {
      console.log(
        "[Customer Response] HTTP status:",
        res.statusCode
      );
    });
  }

  next();
};


// ==========================================
// 8. PUBLIC CUSTOMER RESPONSE ROUTES
// ==========================================

// Retrieve proposed appointment details

router.get(
  "/customer-response/:token",
  logCustomerResponse,
  publicResponseLimit,
  getCustomerProposal
);


// Accept or decline an alternative appointment

router.post(
  "/customer-response/:token",
  logCustomerResponse,
  publicResponseLimit,
  respondToProposal
);


// ==========================================
// 9. PUBLIC APPOINTMENT BOOKING
// ==========================================

// Customer submits a new appointment request

router.post(
  "/",
  publicRequestLimit,
  createAppointment
);


// ==========================================
// 10. PROTECTED ADMIN ROUTES
// ==========================================

// Retrieve all appointments

router.get(
  "/",
  requireAdmin,
  getAppointments
);


// Check dentist and resource availability

router.get(
  "/availability",
  requireAdmin,
  checkAvailability
);


// Retrieve an individual appointment

router.get(
  "/:id",
  requireAdmin,
  getAppointment
);


// Confirm an appointment

router.post(
  "/:id/confirm",
  requireAdmin,
  confirmAppointment
);


// Propose alternative appointment slots

router.post(
  "/:id/proposals",
  requireAdmin,
  proposeSlots
);


// Record staff-assisted customer acceptance

router.post(
  "/:id/accept-proposal",
  requireAdmin,
  recordStaffAcceptance
);


// Generate a customer response link

router.post(
  "/:id/proposals/:proposalId/link",
  requireAdmin,
  issueProposalResponseLink
);


// Record a rescheduling request

router.post(
  "/:id/request-reschedule",
  requireAdmin,
  staffRequestReschedule
);


// Update appointment details

router.patch(
  "/:id",
  requireAdmin,
  updateAppointment
);


// ==========================================
// 11. EXPORT ROUTER
// ==========================================

module.exports = router;