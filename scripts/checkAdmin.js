require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");
mongoose.set("autoIndex", false);

const bcrypt = require("bcryptjs");
const Admin = require("../models/Admin");

async function main() {
  let databaseConnected = false;
  let adminFound = false;
  let accountActive = false;
  let roleValid = false;
  let passwordHashPresent = false;
  let passwordMatched = "not tested";

  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is not configured");
    }

    await mongoose.connect(process.env.MONGO_URI, {
      dbName: "sri_dental",
      serverSelectionTimeoutMS: 10000,
      autoIndex: false,
    });
    databaseConnected = true;

    const configuredEmail = process.env.SUPER_ADMIN_EMAIL;
    if (typeof configuredEmail === "string" && configuredEmail.trim()) {
      const email = configuredEmail.trim().toLowerCase();
      const admin = await Admin.findOne({ email }).select("+password");
      adminFound = Boolean(admin);

      if (admin) {
        accountActive = admin.isActive === true;
        roleValid = ["super_admin", "admin", "Administrator"].includes(admin.role);
        passwordHashPresent =
          typeof admin.password === "string" && admin.password.length > 0;

        if (
          passwordHashPresent &&
          typeof process.env.SUPER_ADMIN_PASSWORD === "string" &&
          process.env.SUPER_ADMIN_PASSWORD.length > 0
        ) {
          passwordMatched = await bcrypt.compare(
            process.env.SUPER_ADMIN_PASSWORD,
            admin.password
          );
        }
      }
    }
  } catch {
    // Keep diagnostics limited to booleans and the non-secret password result.
  } finally {
    console.log(`Database connected: ${databaseConnected}`);
    console.log(`Admin found: ${adminFound}`);
    console.log(`Account active: ${accountActive}`);
    console.log(`Role valid: ${roleValid}`);
    console.log(`Password hash present: ${passwordHashPresent}`);
    console.log(`Password matched: ${passwordMatched}`);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

main();
