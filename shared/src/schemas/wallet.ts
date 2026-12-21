import { z } from "zod";
import { MAX_TOPUP_KOBO, MIN_TOPUP_KOBO } from "../money";

export const topupSchema = z.object({
  amountKobo: z
    .number()
    .int()
    .min(MIN_TOPUP_KOBO, "The smallest top-up is ₦100.00")
    .max(MAX_TOPUP_KOBO, "The largest top-up is ₦1,000,000.00"),
});

export type TopupInput = z.infer<typeof topupSchema>;
