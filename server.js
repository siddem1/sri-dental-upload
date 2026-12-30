const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");

require("dotenv").config();

const mockWhatsApp = require("./mockWhatsApp");
const Appointment = require("./models/Appointment");
const { buildReminderRow } = require("./services/mockWhatsAppIntegration");
const AdminMutationLock = require("./models/AdminMutationLock");
const Patient = require("./models/Patient");
const Feedback = require("./models/Feedback");
const FeedbackInvitation = require("./models/FeedbackInvitation");
const WhatsAppLog = require("./models/WhatsAppLog");
const appointmentRoutes = require("./routes/appointmentRoutes");
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const dentistRoutes = require("./routes/dentistRoutes");
const clinicSettingsRoutes = require("./routes/clinicSettingsRoutes");
const patientRoutes = require("./routes/patientRoutes");
const feedbackRoutes = require("./routes/feedbackRoutes");
const reportRoutes = require("./routes/reportRoutes");
const migrateAppointmentWorkflow = require("./migrations/appointmentWorkflow");
const requireAdmin = require("./middleware/authMiddleware");
const requireRole = requireAdmin.requireRole;

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(helmet());

app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://localhost:5174",
      process.env.FRONTEND_URL,
      process.env.ADMIN_URL,
    ].filter(Boolean),
  })
);

app.use(express.json({ limit: "100kb" }));

// Home Route
app.get("/", (req, res) => {
  res.json({
    message: "Sri Dental Backend is running",
  });
});

// Health API
app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;

  res.status(connected ? 200 : 503).json({
    status: connected ? "success" : "error",
    project: "Sri Dental Clinic",
    database: connected ? "Connected" : "Disconnected",
    databaseName: mongoose.connection.name,
  });
});

// Appointment API
app.use("/api/appointments", appointmentRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admins", adminRoutes);
app.use("/api/dentists", dentistRoutes);
app.use("/api/clinic-settings", clinicSettingsRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/reports", reportRoutes);
app.post("/api/test", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Sri Dental POST API is working",
  });
});

console.log("Appointment routes loaded successfully");

mockWhatsApp.mountLogs(app, requireAdmin, requireRole("admin", "super_admin"));

// Handle unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found",
    method: req.method,
    path: req.originalUrl,
  });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Request body contains invalid JSON",
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      message: "Request body is too large",
    });
  }

  console.error("Unhandled API request failed:", error.name);
  return res.status(500).json({
    success: false,
    message: "Unable to process request",
  });
});

// Start Server
let reminderStop = () => {};
let httpServer;

async function loadDueReminders(nowMs = Date.now()) {
  const reminderWindowMs = 5 * 60 * 1000;
  const reminderHours = [2, 24];
  const appointments = await Appointment.find({
    status: "Confirmed",
    $or: reminderHours.map((hours) => ({
      confirmedStartAt: {
        $gte: new Date(nowMs + hours * 60 * 60 * 1000 - reminderWindowMs),
        $lte: new Date(nowMs + hours * 60 * 60 * 1000),
      },
    })),
  })
    .select("_id status whatsappConsent patientId confirmedStartAt updatedAt statusHistory")
    .lean();

  const patientIds = appointments
    .map((appointment) => appointment.patientId)
    .filter(Boolean);
  const patients = patientIds.length
    ? await Patient.find({
      _id: { $in: patientIds },
      mergedInto: null,
    }).select("_id whatsappConsent").lean()
    : [];
  const patientsById = new Map(patients.map((patient) => [String(patient._id), patient]));

  return appointments
    .map((appointment) => ({
      ...appointment,
      patientId: appointment.patientId
        ? patientsById.get(String(appointment.patientId)) || { whatsappConsent: false }
        : null,
    }))
    .map(buildReminderRow)
    .filter(Boolean);
}

const startServer = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      dbName: "sri_dental",
      serverSelectionTimeoutMS: 15000,
    });

    console.log("MongoDB Connected Successfully");

    await Promise.all([
      Feedback.init(),
      FeedbackInvitation.init(),
      WhatsAppLog.init(),
    ]);
    console.log("Feedback and WhatsApp log indexes created successfully");

    await migrateAppointmentWorkflow();

    console.log("Appointment indexes created successfully");

    await AdminMutationLock.updateOne(
      { _id: "admin-account-mutations" },
      { $setOnInsert: { version: 0 } },
      { upsert: true }
    );

    reminderStop = mockWhatsApp.startReminders(loadDueReminders);

    httpServer = app.listen(PORT, () => {
      console.log(`Sri Dental Server running on port ${PORT}`);
      console.log(`http://localhost:${PORT}`);
    });

  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully`);
  reminderStop();
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await mongoose.disconnect();
  process.exit(0);
}

process.once("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.once("SIGINT", () => void gracefulShutdown("SIGINT"));