import bcrypt from "bcrypt";
import { User } from "../models/user.model.js";
import { getNextId } from "../models/counter.model.js";
import { getSessionCookieOptions } from "../middlewares/error.middleware.js";

function parseCredentials(body) {
  if (typeof body?.email !== "string" || typeof body?.password !== "string") return null;
  const email = body.email.trim().toLowerCase();
  if (!email || email.length > 254 || !body.password.length || Buffer.byteLength(body.password) > 72) {
    return null;
  }
  return { email, password: body.password };
}

async function signup(req, res) {
  const input = parseCredentials(req.body);
  if (!input || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    return res.status(400).json({
      ok: false,
      message: "Enter a valid email and a password of at most 72 bytes.",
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
  if (!user || !(await bcrypt.compare(input.password, user.password))) {
    return res.status(401).json({
      ok: false,
      message: "Incorrect username, email, or password.",
    });
  }

  req.session.regenerate(err => {
    if (err) return next(err);
    req.session.userId = user.id;
    req.session.save(saveErr => {
      if (saveErr) return next(saveErr);
      return res.json({ ok: true, message: "Logged in." });
    });
  });
}

function logout(req, res, next) {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie("connect.sid", getSessionCookieOptions());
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

export { signup, login, logout, me };
