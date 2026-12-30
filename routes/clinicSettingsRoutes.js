const express = require("express");
const requireAdmin = require("../middleware/authMiddleware");
const { getPublicSettings, getSettings, updateSettings } = require("../controllers/clinicSettingsController");

const router = express.Router();

router.get("/public", getPublicSettings);
router.get("/", requireAdmin, getSettings);
router.patch("/", requireAdmin, updateSettings);

module.exports = router;
