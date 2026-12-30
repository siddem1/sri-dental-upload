const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const Admin = require("../models/Admin");
const AdminMutationLock = require("../models/AdminMutationLock");
const authRoutes = require("../routes/authRoutes");
const adminRoutes = require("../routes/adminRoutes");
const authController = require("../controllers/authController");

const SUPER_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ADMIN_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";
const JWT_SECRET = "test-rbac-secret-that-is-not-used-outside-tests";
const originalEnvSecret = process.env.JWT_SECRET;

function fakeAccount(id, role) {
  return {
    _id: id,
    name: role === "super_admin" ? "Super Admin" : "Clinic Admin",
    email: `${role}@example.test`,
    role,
    isActive: true,
    sessionVersion: 0,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

function tokenFor(account) {
  return jwt.sign(
    {
      id: account._id,
      role: account.role,
      sessionVersion: account.sessionVersion,
    },
    JWT_SECRET,
    { expiresIn: "5m" }
  );
}

async function withHttpServer(t, app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function restoreMethod(t, target, key, replacement) {
  const original = target[key];
  target[key] = replacement;
  t.after(() => {
    target[key] = original;
  });
}

test("login accepts both Super Admin and Admin roles", async (t) => {
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (originalEnvSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalEnvSecret;
  });

  let currentAccount;
  restoreMethod(t, Admin, "findOne", () => ({
    select: async () => currentAccount,
  }));

  for (const role of ["super_admin", "admin"]) {
    currentAccount = {
      ...fakeAccount(
        role === "super_admin" ? SUPER_ID : ADMIN_ID,
        role
      ),
      comparePassword: async () => true,
    };
    const response = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await authController.loginAdmin(
      {
        body: {
          email: currentAccount.email,
          password: "valid-test-password",
        },
      },
      response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.admin.role, role);
    assert.equal(
      jwt.verify(response.body.token, JWT_SECRET).role,
      role
    );
  }
});

test("public signup is not routed and login/profile remain available", async (t) => {
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (originalEnvSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalEnvSecret;
  });

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use((req, res) => res.status(404).json({ success: false }));
  const baseUrl = await withHttpServer(t, app);

  const signup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(signup.status, 404);

  const profile = await fetch(`${baseUrl}/api/auth/profile`);
  assert.equal(profile.status, 401);
});

test("Admin and Super Admin can create regular Admins, but cannot create a Super Admin through that API", async (t) => {
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (originalEnvSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalEnvSecret;
  });

  const superAdmin = fakeAccount(SUPER_ID, "super_admin");
  const regularAdmin = fakeAccount(ADMIN_ID, "admin");
  const accounts = new Map([
    [SUPER_ID, superAdmin],
    [ADMIN_ID, regularAdmin],
  ]);
  let createdRole;
  restoreMethod(t, Admin, "findById", (id) => {
    const account = accounts.get(String(id));
    return {
      select() { return this; },
      session() { return Promise.resolve(account || null); },
      then(resolve, reject) {
        return Promise.resolve(account || null).then(resolve, reject);
      },
    };
  });
  restoreMethod(t, Admin, "create", async (values) => {
    createdRole = values.role;
    return { ...values, _id: "cccccccccccccccccccccccc", createdAt: new Date() };
  });

  const app = express();
  app.use(express.json());
  app.use("/api/admins", adminRoutes);
  const baseUrl = await withHttpServer(t, app);

  for (const account of [regularAdmin, superAdmin]) {
    const response = await fetch(`${baseUrl}/api/admins`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenFor(account)}`,
      },
      body: JSON.stringify({
        name: "New Clinic Admin",
        email: "new-admin@example.test",
        password: "a-secure-password-123",
        confirmPassword: "a-secure-password-123",
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(createdRole, "admin");
    const body = await response.json();
    assert.equal(body.account.role, "admin");
    assert.equal("password" in body.account, false);
  }

  const escalation = await fetch(`${baseUrl}/api/admins`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenFor(regularAdmin)}`,
    },
    body: JSON.stringify({
      name: "Escalated",
      email: "escalated@example.test",
      password: "a-secure-password-123",
      confirmPassword: "a-secure-password-123",
      role: "super_admin",
    }),
  });
  assert.equal(escalation.status, 403);
});

test("regular Admin cannot directly modify or delete accounts; Super Admin is protected as the last active account", async (t) => {
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (originalEnvSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalEnvSecret;
  });

  const superAdmin = fakeAccount(SUPER_ID, "super_admin");
  const regularAdmin = fakeAccount(ADMIN_ID, "admin");
  const accounts = new Map([
    [SUPER_ID, superAdmin],
    [ADMIN_ID, regularAdmin],
  ]);
  let activeSuperCount = 1;
  restoreMethod(t, Admin, "findById", (id) => {
    const account = accounts.get(String(id));
    return {
      select() { return this; },
      session() { return Promise.resolve(account || null); },
      then(resolve, reject) {
        return Promise.resolve(account || null).then(resolve, reject);
      },
    };
  });
  restoreMethod(t, Admin, "updateOne", async () => ({ acknowledged: true }));
  restoreMethod(t, AdminMutationLock, "updateOne", async () => ({
    acknowledged: true,
  }));
  restoreMethod(t, mongoose, "startSession", async () => ({
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  }));
  restoreMethod(t, Admin, "countDocuments", () => ({
    session: async () => activeSuperCount,
  }));
  let deleted = false;
  restoreMethod(t, Admin, "findByIdAndDelete", async (id) => {
    deleted = true;
    const account = accounts.get(String(id));
    accounts.delete(String(id));
    return account;
  });

  const app = express();
  app.use(express.json());
  app.use("/api/admins", adminRoutes);
  const baseUrl = await withHttpServer(t, app);

  const adminDelete = await fetch(`${baseUrl}/api/admins/${SUPER_ID}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${tokenFor(regularAdmin)}` },
  });
  assert.equal(adminDelete.status, 403);
  assert.equal(deleted, false);

  const adminRoleEdit = await fetch(`${baseUrl}/api/admins/${SUPER_ID}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenFor(regularAdmin)}`,
    },
    body: JSON.stringify({ role: "super_admin" }),
  });
  assert.equal(adminRoleEdit.status, 403);

  const lastSuperDelete = await fetch(`${baseUrl}/api/admins/${SUPER_ID}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${tokenFor(superAdmin)}` },
  });
  assert.equal(lastSuperDelete.status, 409);
  assert.equal(deleted, false);

  activeSuperCount = 2;
  const allowedDelete = await fetch(`${baseUrl}/api/admins/${SUPER_ID}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${tokenFor(superAdmin)}` },
  });
  assert.equal(allowedDelete.status, 200);
  assert.equal(deleted, true);
});
