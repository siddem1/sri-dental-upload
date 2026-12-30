const express = require("express");
const { rateLimit } = require("express-rate-limit");
const requireAdmin = require("../middleware/authMiddleware");
const requireRole = requireAdmin.requireRole;
const feedbackController = require("../controllers/feedbackController");

const router = express.Router();

const customerFeedbackLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many feedback attempts. Please try again later.",
  },
});

router.get(
  "/customer/:token",
  customerFeedbackLimit,
  feedbackController.getCustomerFeedback
);
router.post(
  "/customer/:token",
  customerFeedbackLimit,
  feedbackController.submitCustomerFeedback
);

router.use(requireAdmin, requireRole("admin", "super_admin"));
router.post(
  "/appointments/:appointmentId/link",
  feedbackController.issueAppointmentFeedbackLink
);
router.get("/stats", feedbackController.getFeedbackStats);
router.get("/", feedbackController.listFeedback);
router.get("/:id", feedbackController.getFeedback);

module.exports = router;
