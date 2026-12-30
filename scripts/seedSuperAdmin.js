require("dotenv").config();

const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const AdminMutationLock = require("../models/AdminMutationLock");

async function seedSuperAdmin() {
  const {
    MONGO_URI,
    SUPER_ADMIN_NAME,
    SUPER_ADMIN_EMAIL,
    SUPER_ADMIN_PASSWORD,
  } = process.env;

  if (
    !MONGO_URI ||
    !SUPER_ADMIN_NAME ||
    !SUPER_ADMIN_EMAIL ||
    !SUPER_ADMIN_PASSWORD
  ) {
    throw new Error(
      "MONGO_URI, SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set"
    );
  }

  const email = SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const invalidFields = [];

  if (
    SUPER_ADMIN_NAME.trim().length === 0 ||
    SUPER_ADMIN_NAME.trim().length > 100
  ) {
    invalidFields.push("SUPER_ADMIN_NAME (1-100 characters)");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    invalidFields.push("SUPER_ADMIN_EMAIL (valid email address required)");
  }
  if (SUPER_ADMIN_PASSWORD.length < 12) {
    invalidFields.push("SUPER_ADMIN_PASSWORD (at least 12 characters required)");
  } else if (Buffer.byteLength(SUPER_ADMIN_PASSWORD, "utf8") > 72) {
    invalidFields.push("SUPER_ADMIN_PASSWORD (maximum 72 UTF-8 bytes)");
  }

  if (invalidFields.length > 0) {
    throw new Error(`Invalid seed settings: ${invalidFields.join(", ")}`);
  }

  await mongoose.connect(MONGO_URI, {
    dbName: "sri_dental",
    serverSelectionTimeoutMS: 15000,
  });

  const existingSuperAdmin = await Admin.exists({ role: "super_admin" });
  if (existingSuperAdmin) {
    throw new Error(
      "A Super Admin already exists; seed did not change database data"
    );
  }

  const existingEmail = await Admin.findOne({ email }).select("role");
  if (existingEmail) {
    throw new Error(existingEmail.role === "super_admin"
      ? "This email already belongs to a Super Admin; no data was changed"
      : "This email already belongs to an Admin; no data was changed. To promote that account without changing its credentials, set SUPER_ADMIN_EMAIL and CONFIRM_ADMIN_PROMOTION=PROMOTE_EXISTING_ADMIN_TO_SUPER_ADMIN, then run npm run migrate:superadmin");
  }

  await Admin.create({
    name: SUPER_ADMIN_NAME.trim(),
    email,
    password: SUPER_ADMIN_PASSWORD,
    role: "super_admin",
    isActive: true,
  });

  await AdminMutationLock.updateOne(
    { _id: "admin-account-mutations" },
    { $setOnInsert: { version: 0 } },
    { upsert: true }
  );

  console.log("Initial Super Admin account created successfully.");
}

seedSuperAdmin()
  .catch((error) => {
    if (error.code === 11000) {
      console.error(
        "Super Admin seed stopped because the email is already in use. No account data was overwritten. For an existing Admin, use the explicitly confirmed npm run migrate:superadmin option."
      );
      process.exitCode = 1;
      return;
    }

    console.error("Super Admin seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
