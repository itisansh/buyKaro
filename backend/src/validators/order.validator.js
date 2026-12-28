import { z } from "zod";

const verifyPaymentBodySchema = z.object({
  razorpay_order_id: z
    .string({ message: "Missing payment verification details." })
    .trim()
    .min(1, { message: "Missing payment verification details." }),
  razorpay_payment_id: z
    .string({ message: "Missing payment verification details." })
    .trim()
    .min(1, { message: "Missing payment verification details." }),
  razorpay_signature: z
    .string({ message: "Missing payment verification details." })
    .trim()
    .min(1, { message: "Missing payment verification details." }),
});

const failedPaymentBodySchema = z.object({
  razorpay_order_id: z
    .string({ message: "Missing Razorpay order ID." })
    .trim()
    .min(1, { message: "Missing Razorpay order ID." }),
  reason: z.string().trim().max(200).optional(),
});

export { verifyPaymentBodySchema, failedPaymentBodySchema };
