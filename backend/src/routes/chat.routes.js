import express from "express";
import { validate } from "../middlewares/validate.middleware.js";
import { chatRateLimiter } from "../middlewares/rate-limit.middleware.js";
import { chatBodySchema } from "../validators/chat.validator.js";
import { handleGetModels, handleChat } from "../controllers/chat.controller.js";

const router = express.Router();

router.get("/models", handleGetModels);
router.post("/", chatRateLimiter, validate({ body: chatBodySchema }), handleChat);

export default router;
