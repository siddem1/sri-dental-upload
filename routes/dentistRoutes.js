const express = require("express");
const requireAdmin = require("../middleware/authMiddleware");
const {
  listDentists,
  createDentist,
  updateDentist,
  deactivateDentist,
  getDentistAppointments,
} = require("../controllers/dentistController");

const router = express.Router();

router.use(requireAdmin);
router.get("/", listDentists);
router.post("/", createDentist);
router.get("/:id/appointments", getDentistAppointments);
router.patch("/:id", updateDentist);
router.delete("/:id", deactivateDentist);

module.exports = router;
