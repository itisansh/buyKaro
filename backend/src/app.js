import express from "express";
import session from "express-session";
import helmet from "helmet";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";

import productRoutes from "./routes/products.routes.js";
import authRoutes from "./routes/auth.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import orderRoutes from "./routes/orders.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import { handleRazorpayWebhook } from "./controllers/orders.controller.js";
import {
  getSessionCookieOptions,
  notFoundHandler,
  errorHandler,
} from "./middlewares/error.middleware.js";

const publicDirectory = fileURLToPath(new URL("../../public/", import.meta.url));
const pages = {
  home: "index",
  shop: "index",
  cart: "cart",
  orders: "orders",
  login: "login",
  signup: "signup",
  admin: "admin",
};
const privatePaths = ["/cart", "/orders", "/admin", "/api/auth/me", "/api/cart", "/api/orders", "/api/admin"];

function setNoStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

function createApp({ sessionSecret = process.env.SESSION_SECRET } = {}) {
  if (!sessionSecret || !sessionSecret.trim()) {
    throw new Error("SESSION_SECRET is missing. Set SESSION_SECRET in backend/.env.");
  }

  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // 'unsafe-inline' in scriptSrc is temporary until Phase 5 moves inline theme/onerror handlers to JS.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "https:", "http:"],
          connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
          frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
        },
      },
    }),
  );

  // Raw body required so Razorpay webhook HMAC is computed on the exact wire bytes.
  app.post(
    "/api/orders/razorpay/webhook",
    express.raw({ type: "application/json", limit: "64kb" }),
    handleRazorpayWebhook,
  );

  app.use(express.json({ limit: "16kb" }));

  for (const path of privatePaths) {
    app.use(path, setNoStore);
  }

  // Clean page URLs served from /public
  app.get("/", (req, res) => res.redirect(302, "/home"));
  for (const [url, file] of Object.entries(pages)) {
    app.get(`/${url}`, (req, res) => res.sendFile(`${file}.html`, { root: publicDirectory }));
  }
  app.get("/products/:id", (req, res) => res.sendFile("product.html", { root: publicDirectory }));

  // Keep legacy .html links redirecting to clean URLs
  for (const file of ["index", "cart", "orders", "login", "signup", "admin"]) {
    app.get(`/${file}.html`, (req, res) => res.redirect(302, file === "index" ? "/home" : `/${file}`));
  }
  app.get("/product.html", (req, res) => {
    const id = Number(req.query.id);
    res.redirect(302, Number.isSafeInteger(id) && id > 0 ? `/products/${id}` : "/shop");
  });

  app.use(express.static(publicDirectory, { index: false }));

  // Configure session once before all API routes; persist to MongoDB when connected.
  const sessionOptions = {
    secret: sessionSecret.trim(),
    resave: false,
    saveUninitialized: false,
    cookie: getSessionCookieOptions(),
  };
  if (mongoose.connection.readyState === 1) {
    sessionOptions.store = MongoStore.create({
      client: mongoose.connection.getClient(),
      ttl: 24 * 60 * 60,
      autoRemove: "native",
    });
  }
  app.use(session(sessionOptions));

  // API routes
  app.use("/api/products", productRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/chat", chatRoutes);

  // 404 + global error handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export { createApp };
