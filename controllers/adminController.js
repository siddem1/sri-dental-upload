const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const AdminMutationLock = require("../models/AdminMutationLock");
const { normalizeRole } = require("../middleware/authMiddleware");

const MUTATION_LOCK_ID = "admin-account-mutations";

class AccountError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function publicAdmin(admin) {
  return {
    id: admin._id,
    name: admin.name,
    email: admin.email,
    role: normalizeRole(admin.role) || "admin",
    isActive: admin.isActive !== false,
    createdAt: admin.createdAt,
  };
}

function validateIdentity(name, email) {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name.trim().length <= 100 &&
    typeof email === "string" &&
    email.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  );
}

function validatePassword(password, confirmPassword) {
  return (
    typeof password === "string" &&
    password.length >= 12 &&
    Buffer.byteLength(password, "utf8") <= 72 &&
    password === confirmPassword
  );
}

function safeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function runLockedMutation(operation) {
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      await AdminMutationLock.updateOne(
        { _id: MUTATION_LOCK_ID },
        { $inc: { version: 1 } },
        { session }
      );
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function findAccountOrThrow(id, session) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AccountError(400, "Invalid administrator ID");
  }

  const admin = await Admin.findById(id)
    .select("+sessionVersion")
    .session(session);

  if (!admin) {
    throw new AccountError(404, "Administrator account not found");
  }

  return admin;
}

async function preventLastSuperAdminLoss(admin, nextRole, nextActive, session) {
  const currentlyActiveSuper =
    normalizeRole(admin.role) === "super_admin" &&
    admin.isActive !== false;
  const remainsActiveSuper =
    nextRole === "super_admin" && nextActive;

  if (currentlyActiveSuper && !remainsActiveSuper) {
    const activeCount = await Admin.countDocuments({
      role: "super_admin",
      isActive: true,
    }).session(session);

    if (activeCount <= 1) {
      throw new AccountError(
        409,
        "The last active Super Admin cannot be deactivated, downgraded or deleted"
      );
    }
  }
}

function sendAccountError(res, error, action) {
  if (error instanceof AccountError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
    });
  }

  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "An administrator with this email already exists",
    });
  }

  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Please check the administrator details",
    });
  }

  console.error(`${action} failed:`, error.name);
  return res.status(500).json({
    success: false,
    message: `Unable to ${action}`,
  });
}

exports.listAdminAccounts = async (req, res) => {
  try {
    const filter = {};
    const { search = "", role = "all", status = "all" } = req.query;

    if (typeof search !== "string" || search.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Search text is invalid",
      });
    }

    if (role === "super_admin") {
      filter.role = "super_admin";
    } else if (role === "admin") {
      filter.role = { $in: ["admin", "Administrator"] };
    } else if (role !== "all") {
      return res.status(400).json({
        success: false,
        message: "Role filter is invalid",
      });
    }

    if (status === "active") filter.isActive = true;
    else if (status === "inactive") filter.isActive = false;
    else if (status !== "all") {
      return res.status(400).json({
        success: false,
        message: "Status filter is invalid",
      });
    }

    if (search.trim()) {
      const expression = new RegExp(safeRegex(search.trim()), "i");
      filter.$or = [{ name: expression }, { email: expression }];
    }

    const accounts = await Admin.find(filter)
      .select("name email role isActive createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      accounts: accounts.map(publicAdmin),
    });
  } catch (error) {
    return sendAccountError(res, error, "retrieve administrator accounts");
  }
};

exports.createAdminAccount = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
      role,
    } = req.body || {};

    if (role !== undefined && role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only regular Admin accounts may be created here",
      });
    }

    if (
      !validateIdentity(name, email) ||
      !validatePassword(password, confirmPassword)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid name, email and matching password of at least 12 characters",
      });
    }

    const account = await Admin.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role: "admin",
    });

    return res.status(201).json({
      success: true,
      message: "Admin account created",
      account: publicAdmin(account),
    });
  } catch (error) {
    return sendAccountError(res, error, "create administrator account");
  }
};

exports.updateAdminAccount = async (req, res) => {
  try {
    const body = req.body || {};
    const allowedKeys = ["name", "email", "role"];
    const unknownKeys = Object.keys(body).filter(
      (key) => !allowedKeys.includes(key)
    );

    if (unknownKeys.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Unsupported administrator fields",
      });
    }

    const updates = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
        return res.status(400).json({
          success: false,
          message: "Administrator name is invalid",
        });
      }
      updates.name = body.name.trim();
    }

    if (body.email !== undefined) {
      if (
        typeof body.email !== "string" ||
        body.email.trim().length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
      ) {
        return res.status(400).json({
          success: false,
          message: "Administrator email is invalid",
        });
      }
      updates.email = body.email.trim().toLowerCase();
    }

    if (body.role !== undefined) {
      if (!["admin", "super_admin"].includes(body.role)) {
        return res.status(400).json({
          success: false,
          message: "Administrator role is invalid",
        });
      }
      updates.role = body.role;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No administrator changes were supplied",
      });
    }

    const account = await runLockedMutation(async (session) => {
      const target = await findAccountOrThrow(req.params.id, session);
      const nextRole =
        updates.role || normalizeRole(target.role) || "admin";
      await preventLastSuperAdminLoss(
        target,
        nextRole,
        target.isActive !== false,
        session
      );
      const roleChanged =
        updates.role !== undefined && updates.role !== target.role;
      const update = { $set: updates };
      if (roleChanged) update.$inc = { sessionVersion: 1 };

      return Admin.findByIdAndUpdate(req.params.id, update, {
        returnDocument: "after",
        runValidators: true,
        session,
      });
    });

    return res.status(200).json({
      success: true,
      message: "Administrator account updated",
      account: publicAdmin(account),
    });
  } catch (error) {
    return sendAccountError(res, error, "update administrator account");
  }
};

exports.updateAdminStatus = async (req, res) => {
  try {
    const { isActive } = req.body || {};
    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Account status must be active or inactive",
      });
    }

    const account = await runLockedMutation(async (session) => {
      const target = await findAccountOrThrow(req.params.id, session);
      await preventLastSuperAdminLoss(
        target,
        normalizeRole(target.role) || "admin",
        isActive,
        session
      );

      return Admin.findByIdAndUpdate(
        req.params.id,
        {
          $set: { isActive },
          $inc: { sessionVersion: 1 },
        },
        { returnDocument: "after", runValidators: true, session }
      );
    });

    return res.status(200).json({
      success: true,
      message: `Administrator account ${isActive ? "activated" : "deactivated"}`,
      account: publicAdmin(account),
    });
  } catch (error) {
    return sendAccountError(res, error, "update administrator status");
  }
};

exports.resetAdminPassword = async (req, res) => {
  try {
    const { password, confirmPassword } = req.body || {};
    if (!validatePassword(password, confirmPassword)) {
      return res.status(400).json({
        success: false,
        message: "Enter matching passwords of at least 12 characters",
      });
    }

    const account = await runLockedMutation(async (session) => {
      const target = await findAccountOrThrow(req.params.id, session);
      target.password = password;
      target.sessionVersion = (target.sessionVersion || 0) + 1;
      await target.save({ session });
      return target;
    });

    return res.status(200).json({
      success: true,
      message: "Administrator password reset; previous sessions were revoked",
      account: publicAdmin(account),
    });
  } catch (error) {
    return sendAccountError(res, error, "reset administrator password");
  }
};

exports.deleteAdminAccount = async (req, res) => {
  try {
    const account = await runLockedMutation(async (session) => {
      const target = await findAccountOrThrow(req.params.id, session);
      await preventLastSuperAdminLoss(
        target,
        normalizeRole(target.role) || "admin",
        false,
        session
      );
      await Admin.findByIdAndDelete(req.params.id, { session });
      return target;
    });

    return res.status(200).json({
      success: true,
      message: "Administrator account deleted",
      account: publicAdmin(account),
    });
  } catch (error) {
    return sendAccountError(res, error, "delete administrator account");
  }
};
