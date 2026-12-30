require("dotenv").config();

const mongoose = require("mongoose");
const Admin = require("../models/Admin");

const CONFIRMATION = "PROMOTE_EXISTING_ADMIN_TO_SUPER_ADMIN";

async function promoteExistingAdmin() {
  const {
    MONGO_URI,
    SUPER_ADMIN_EMAIL,
    CONFIRM_ADMIN_PROMOTION,
  } = process.env;

  if (!MONGO_URI || !SUPER_ADMIN_EMAIL) {
    throw new Error("MONGO_URI and SUPER_ADMIN_EMAIL must be set");
  }

  if (CONFIRM_ADMIN_PROMOTION !== CONFIRMATION) {
    throw new Error(
      `Set CONFIRM_ADMIN_PROMOTION=${CONFIRMATION} to explicitly confirm this local migration`
    );
  }

  const email = SUPER_ADMIN_EMAIL.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("SUPER_ADMIN_EMAIL is invalid");
  }

  await mongoose.connect(MONGO_URI, {
    dbName: "sri_dental",
    serverSelectionTimeoutMS: 15000,
  });

  const existing = await Admin.findOne({ email })
    .select("+sessionVersion");
  if (!existing) {
    throw new Error("No existing account has that email; no data was changed");
  }

  if (!existing.isActive) {
    throw new Error(
      "The existing account is inactive; it was not promoted or activated"
    );
  }

  if (existing.role === "super_admin") {
    console.log("The account is already a Super Admin; no data was changed.");
    return;
  }

  if (!["admin", "Administrator"].includes(existing.role)) {
    throw new Error("The existing account has an unsupported role");
  }

  const result = await Admin.updateOne(
    { _id: existing._id, role: existing.role, isActive: true },
    {
      $set: { role: "super_admin" },
      $inc: { sessionVersion: 1 },
    },
    { runValidators: true }
  );

  if (result.modifiedCount !== 1) {
    throw new Error(
      "The account changed during migration; no Super Admin promotion was applied"
    );
  }

  console.log(
    "Existing Admin promoted to Super Admin. Its password was retained and previous sessions were revoked."
  );
}

promoteExistingAdmin()
  .catch((error) => {
    console.error("Admin promotion failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
