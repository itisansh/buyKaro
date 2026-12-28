import bcrypt from "bcrypt";
import { User } from "../models/user.model.js";
import { getNextId } from "../models/counter.model.js";
import { getClearSessionCookieOptions } from "../config/env.js";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;
// Valid cost-10 bcrypt hash used only to equalise login timing when user does not exist.
const DUMMY_BCRYPT_HASH =
  "$2b$10$CwTycUXWue0Thq9StjUM0uJ8l4W0L6pG2K1V5r2S8H3v7x9y1z2a.";

function parseCredentials(body) {
  if (typeof body?.email !== "string" || typeof body?.password !== "string") return null;
  const email = body.email.trim().toLowerCase();
  if (!email || email.length > 254 || !body.password.length || Buffer.byteLength(body.password) > MAX_PASSWORD_BYTES) {
    return null;
  }
  return { email, password: body.password };
}

function isStrongEnoughPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= MIN_PASSWORD_LENGTH &&
    Buffer.byteLength(password) <= MAX_PASSWORD_BYTES
  );
}

async function signup(req, res) {
  const input = parseCredentials(req.body);
  if (!input || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    return res.status(400).json({
      ok: false,
      message: "Enter a valid email and a password of 8 to 72 bytes.",
    });
  }
  if (!isStrongEnoughPassword(input.password)) {
    return res.status(400).json({
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters (max ${MAX_PASSWORD_BYTES} bytes).`,
    });
  }

  if (await User.exists({ email: input.email })) {
    return res.status(409).json({
      ok: false,
      message: "An account with that email already exists.",
    });
  }

  const password = await bcrypt.hash(input.password, 10);
  const id = await getNextId("user");

  try {
    // Always assign the standard user role; never trust a role sent by the client.
    await User.create({
      id,
      email: input.email,
      password,
      role: "user",
      cart: [],
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        ok: false,
        message: "An account with that email already exists.",
      });
    }
    throw err;
  }

  return res.status(201).json({
    ok: true,
    message: "Account created. Please log in.",
  });
}

async function login(req, res, next) {
  const input = parseCredentials(req.body);
  if (!input) {
    return res.status(400).json({
      ok: false,
      message: "Enter your username or email and password.",
    });
  }

  const user = await User.findOne({ email: input.email });
  const hashToCheck = user ? user.password : DUMMY_BCRYPT_HASH;
  const passwordMatches = await bcrypt.compare(input.password, hashToCheck);

  if (!user || !passwordMatches) {
    return res.status(401).json({
      ok: false,
      message: "Incorrect username, email, or password.",
    });
  }

  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.userId = user.id;
    req.session.save((saveErr) => {
      if (saveErr) return next(saveErr);
      return res.json({ ok: true, message: "Logged in." });
    });
  });
}

async function changePassword(req, res, next) {
  const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  if (!currentPassword || Buffer.byteLength(currentPassword) > MAX_PASSWORD_BYTES) {
    return res.status(400).json({ ok: false, message: "Enter your current password." });
  }
  if (!isStrongEnoughPassword(newPassword)) {
    return res.status(400).json({
      ok: false,
      message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters (max ${MAX_PASSWORD_BYTES} bytes).`,
    });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({
      ok: false,
      message: "New password must be different from your current password.",
    });
  }

  const matches = await bcrypt.compare(currentPassword, req.user.password);
  if (!matches) {
    return res.status(401).json({ ok: false, message: "Current password is incorrect." });
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  await User.updateOne({ id: req.user.id }, { $set: { password: hashedPassword } });

  const userId = req.user.id;
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.userId = userId;
    req.session.save((saveErr) => {
      if (saveErr) return next(saveErr);
      return res.json({ ok: true, message: "Password updated." });
    });
  });
}

function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("connect.sid", getClearSessionCookieOptions());
    return res.json({ ok: true, message: "Logged out." });
  });
}

function me(req, res) {
  return res.json({
    ok: true,
    userWithoutPassword: {
      id: req.user.id,
      email: req.user.email,
      role: req.user.role,
    },
  });
}

export { MIN_PASSWORD_LENGTH, isStrongEnoughPassword, signup, login, changePassword, logout, me };
