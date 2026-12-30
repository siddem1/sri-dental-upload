const express = require("express");
const requireAdmin = require("../middleware/authMiddleware");
const {
  listPatients,
  getPatient,
  updatePatient,
  listDuplicateReviews,
  resolveDuplicateReview,
} = require("../controllers/patientController");

const router = express.Router();

router.use(requireAdmin);
router.get("/", listPatients);
router.get("/duplicate-reviews", listDuplicateReviews);
router.post("/:id/duplicate-review", resolveDuplicateReview);
router.get("/:id", getPatient);
router.patch("/:id", updatePatient);

module.exports = router;
