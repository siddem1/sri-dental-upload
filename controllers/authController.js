const Admin = require("../models/Admin");
const jwt = require("jsonwebtoken");

function normalizedRole(role) {
  return role === "super_admin" ? "super_admin" : "admin";
}

function publicAdmin(admin) {
  return {
    id: admin._id,
    name: admin.name,
    email: admin.email,
    role: normalizedRole(admin.role),
  };
}

function createToken(admin) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured");
  }

  return jwt.sign(
    {
      id: admin._id.toString(),
      role: normalizedRole(admin.role),
      sessionVersion: admin.sessionVersion || 0,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "2h",
    }
  );
}

exports.loginAdmin = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid email and password are required",
      });
    }

    const admin = await Admin.findOne({
      email: email.toLowerCase().trim(),
      isActive: true,
    }).select("+password +sessionVersion");

    if (!admin || !(await admin.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Admin login successful",
      token: createToken(admin),
      admin: publicAdmin(admin),
    });
  } catch (error) {
    console.error("Admin login failed:", error.name);
    return res.status(500).json({
      success: false,
      message: "Unable to login",
    });
  }
};

exports.getAdminProfile = async (req, res) => {
  return res.status(200).json({
    success: true,
    admin: publicAdmin(req.admin),
  });
};
