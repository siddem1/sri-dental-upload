const express = require("express");
const { rateLimit } = require("express-rate-limit");
const {
  loginAdmin,
  getAdminProfile,
} = require("../controllers/authController");
const authenticateAdmin = require("../middleware/authMiddleware");

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many sign-in attempts. Please try again later.",
  },
});

router.post("/login", loginLimiter, loginAdmin);
router.get("/profile", authenticateAdmin, getAdminProfile);

module.exports = router;
