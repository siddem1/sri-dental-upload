
const express = require("express");
const requireAdmin = require("../middleware/authMiddleware");
const requireRole = requireAdmin.requireRole;
const reportController = require("../controllers/reportController");

const router = express.Router();

router.use(requireAdmin, requireRole("admin", "super_admin"));

router.get("/overview", reportController.getReportsOverview);

module.exports = router;
