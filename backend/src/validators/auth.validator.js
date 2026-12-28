import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "../controllers/auth.controller.js";

const MAX_PASSWORD_BYTES = 72;

const changePasswordBodySchema = z.object({
  currentPassword: z
    .string({ message: "Enter your current password." })
    .min(1, { message: "Enter your current password." })
    .refine((val) => Buffer.byteLength(val) <= MAX_PASSWORD_BYTES, {
      message: "Enter your current password.",
    }),
  newPassword: z
    .string({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters (max ${MAX_PASSWORD_BYTES} bytes).` })
    .min(MIN_PASSWORD_LENGTH, {
      message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters (max ${MAX_PASSWORD_BYTES} bytes).`,
    })
    .refine((val) => Buffer.byteLength(val) <= MAX_PASSWORD_BYTES, {
      message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters (max ${MAX_PASSWORD_BYTES} bytes).`,
    }),
});

export { changePasswordBodySchema };
