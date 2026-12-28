import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import User from "../src/models/user.model.js";
import admin from "../src/middlewares/admin.middleware.js";
import { errorHandler } from "../src/middlewares/error.middleware.js";
import { isStrongEnoughPassword } from "../src/controllers/auth.controller.js";
import { getClearSessionCookieOptions } from "../src/config/env.js";

test("password policy enforces 8..72 byte bounds", () => {
  assert.equal(isStrongEnoughPassword("a"), false);
  assert.equal(isStrongEnoughPassword("1234567"), false);
  assert.equal(isStrongEnoughPassword("12345678"), true);
  assert.equal(isStrongEnoughPassword("a".repeat(72)), true);
  assert.equal(isStrongEnoughPassword("a".repeat(73)), false);
  // Multi-byte UTF-8 > 72 bytes rejected even if char count < 72
  assert.equal(isStrongEnoughPassword("🔒".repeat(19)), false);
});

test("clearCookie options omit maxAge for Express 5 compatibility", () => {
  const opts = getClearSessionCookieOptions();
  assert.equal("maxAge" in opts, false);
  assert.equal(opts.httpOnly, true);
});

test("admin middleware forwards DB rejection to Express errorHandler instead of crashing", async () => {
  const originalFindOne = User.findOne;
  User.findOne = () => Promise.reject(new Error("Simulated DB blip"));

  const app = express();
  app.use((req, _res, next) => {
    req.session = { userId: 1 };
    next();
  });
  app.get("/admin-test", admin, (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);

  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/admin-test`);
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.ok, false);
  } finally {
    User.findOne = originalFindOne;
    await new Promise((resolve) => server.close(resolve));
  }
});
