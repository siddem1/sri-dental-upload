const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const patientRoutes = require("../routes/patientRoutes");

test("patient data and mutation endpoints reject unauthenticated requests", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/patients", patientRoutes);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/api/patients`;
  const requests = [
    ["GET", baseUrl],
    ["GET", `${baseUrl}/507f1f77bcf86cd799439011`],
    ["GET", `${baseUrl}/duplicate-reviews`],
    ["PATCH", `${baseUrl}/507f1f77bcf86cd799439011`],
    ["POST", `${baseUrl}/507f1f77bcf86cd799439011/duplicate-review`],
  ];

  for (const [method, url] of requests) {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({ decision: "distinct" }),
    });
    assert.equal(response.status, 401, `${method} ${url} must require authentication`);
    const body = await response.json();
    assert.equal(body.success, false);
  }
});
