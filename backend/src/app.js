import express from "express";
import session from "express-session";
import cors from "cors";
import helmet from "helmet";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import path from "node:path";

import productRoutes from "./routes/products.routes.js";
import authRoutes from "./routes/auth.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import orderRoutes from "./routes/orders.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import { handleRazorpayWebhook } from "./controllers/orders.controller.js";
import { getAllowedOrigins } from "./config/env.js";
import {
  getSessionCookieOptions,
  notFoundHandler,
  errorHandler,
} from "./middlewares/error.middleware.js";

const frontendDirectory = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
const spaPaths = ["/home", "/shop", "/cart", "/orders", "/login", "/signup", "/admin", "/products/:id"];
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
  const allowedOrigins = getAllowedOrigins();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    }),
  );

  // Strict scriptSrc CSP (no 'unsafe-inline') now that React + /theme-init.js handle all scripts.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "https://checkout.razorpay.com"],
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

  for (const privatePath of privatePaths) {
    app.use(privatePath, setNoStore);
  }

  // SPA routes served from frontend/dist (always revalidate HTML; privatePaths already set no-store)
  app.get("/", (req, res) => res.redirect(302, "/home"));
  for (const routePath of spaPaths) {
    app.get(routePath, (req, res) => {
      if (!res.get("Cache-Control")) {
        res.set("Cache-Control", "no-cache");
      }
      res.sendFile("index.html", { root: frontendDirectory });
    });
  }

  // Keep legacy .html links redirecting to clean URLs
  for (const file of ["index", "cart", "orders", "login", "signup", "admin"]) {
    app.get(`/${file}.html`, (req, res) => res.redirect(302, file === "index" ? "/home" : `/${file}`));
  }
  app.get("/product.html", (req, res) => {
    const id = Number(req.query.id);
    res.redirect(302, Number.isSafeInteger(id) && id > 0 ? `/products/${id}` : "/shop");
  });

  // Hashed Vite bundles get long-term immutable caching; non-hashed public files revalidate hourly
  app.use(
    "/assets",
    express.static(path.join(frontendDirectory, "assets"), {
      maxAge: "1y",
      immutable: true,
      index: false,
    }),
  );
  app.use(express.static(frontendDirectory, { index: false, maxAge: "1h" }));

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
