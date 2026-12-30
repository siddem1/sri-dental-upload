const jwt = require("jsonwebtoken");
const Admin = require("../models/Admin");

function normalizeRole(role) {
  if (role === "super_admin") return "super_admin";
  if (role === "admin" || role === "Administrator") return "admin";
  return null;
}

async function authenticateAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const [scheme, token, ...extra] = authorization.split(" ");

  if (scheme !== "Bearer" || !token || extra.length > 0) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(503).json({
      success: false,
      message: "Authentication is not configured",
    });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (!payload.id || !normalizeRole(payload.role)) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    const admin = await Admin.findById(payload.id)
      .select("+sessionVersion");
    const role = admin && normalizeRole(admin.role);

    if (
      !admin ||
      !admin.isActive ||
      !role ||
      role !== normalizeRole(payload.role) ||
      (admin.sessionVersion || 0) !== (payload.sessionVersion || 0)
    ) {
      return res.status(401).json({
        success: false,
        message: "Administrator session is no longer valid",
      });
    }

    req.admin = admin;
    req.adminRole = role;
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please sign in again.",
      });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    console.error("Admin authentication failed:", error.name);
    return res.status(500).json({
      success: false,
      message: "Unable to verify administrator session",
    });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.admin || !roles.includes(req.adminRole)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action",
      });
    }

    return next();
  };
}

module.exports = authenticateAdmin;
module.exports.requireRole = requireRole;
module.exports.normalizeRole = normalizeRole;
