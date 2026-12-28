import { z } from "zod";
import { MAX_MESSAGE_LENGTH, PROVIDER_IDS } from "../ai/index.js";

const chatBodySchema = z.object({
  message: z
    .string({ message: "Enter a message to ask the shopping assistant." })
    .trim()
    .min(1, { message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.` })
    .max(MAX_MESSAGE_LENGTH, { message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.` }),
  history: z.any().optional(),
  provider: z.enum(PROVIDER_IDS).optional().default("auto"),
});

export { chatBodySchema };
