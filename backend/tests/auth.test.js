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

test("POST /api/auth/login returns 429 after exceeding rate-limit threshold", async () => {
  const { authLoginLimiter } = await import("../src/middlewares/rate-limit.middleware.js");
  const app = express();
  app.use(express.json());
  app.post("/login-test", authLoginLimiter, (_req, res) => res.status(401).json({ ok: false }));

  const server = app.listen(0);
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/login-test`;
  const email = `ratelimit-${Date.now()}@example.com`;
  try {
    for (let i = 0; i < 10; i++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "wrongpassword" }),
      });
      assert.equal(res.status, 401);
    }
    const blocked = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "wrongpassword" }),
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get("retry-after"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("createProductBodySchema rejects price below ₹1 and accepts ₹1", async () => {
  const { createProductBodySchema } = await import("../src/validators/product.validator.js");
  const base = {
    name: "Test Item",
    category: "Home",
    stock: 5,
    image: "https://example.com/item.jpg",
  };
  assert.equal(createProductBodySchema.safeParse({ ...base, price: 0.5 }).success, false);
  assert.equal(createProductBodySchema.safeParse({ ...base, price: 1 }).success, true);
});
