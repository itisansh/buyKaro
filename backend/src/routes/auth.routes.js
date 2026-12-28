import express from "express";
import auth from "../middlewares/auth.middleware.js";
import { signup, login, changePassword, logout, me } from "../controllers/auth.controller.js";

const router = express.Router();

router.post("/signup", signup);
router.post("/login", login);
router.post("/change-password", auth, changePassword);
router.post("/logout", logout);
router.get("/me", auth, me);

export default router;
