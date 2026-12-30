const express = require("express");
const authenticateAdmin = require("../middleware/authMiddleware");
const requireRole = authenticateAdmin.requireRole;
const {
  listAdminAccounts,
  createAdminAccount,
  updateAdminAccount,
  updateAdminStatus,
  resetAdminPassword,
  deleteAdminAccount,
} = require("../controllers/adminController");

const router = express.Router();

router.use(authenticateAdmin);
router.get("/", listAdminAccounts);
router.post("/", createAdminAccount);
router.patch("/:id", requireRole("super_admin"), updateAdminAccount);
router.patch(
  "/:id/status",
  requireRole("super_admin"),
  updateAdminStatus
);
router.patch(
  "/:id/password",
  requireRole("super_admin"),
  resetAdminPassword
);
router.delete("/:id", requireRole("super_admin"), deleteAdminAccount);

module.exports = router;
