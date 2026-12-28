import express from "express";
import auth from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  authLoginLimiter,
  authSignupLimiter,
  authPasswordLimiter,
} from "../middlewares/rate-limit.middleware.js";
import { changePasswordBodySchema } from "../validators/auth.validator.js";
import { signup, login, changePassword, logout, me } from "../controllers/auth.controller.js";

const router = express.Router();

router.post("/signup", authSignupLimiter, signup);
router.post("/login", authLoginLimiter, login);
router.post("/change-password", auth, authPasswordLimiter, validate({ body: changePasswordBodySchema }), changePassword);
router.post("/logout", logout);
router.get("/me", auth, me);

export default router;
