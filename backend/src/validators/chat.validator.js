import { z } from "zod";
import { MAX_MESSAGE_LENGTH } from "../services/chat.service.js";

const chatBodySchema = z.object({
  message: z
    .string({ message: "Enter a message to ask the shopping assistant." })
    .trim()
    .min(1, { message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.` })
    .max(MAX_MESSAGE_LENGTH, { message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.` }),
  history: z.any().optional(),
});

export { chatBodySchema };
