import { z } from "zod";
import { MAX_TOPUP_KOBO, MIN_TOPUP_KOBO } from "../money";

export const topupSchema = z.object({
  amountKobo: z
    .number()
    .int()
    .min(MIN_TOPUP_KOBO, "The smallest top-up is NGN 100")
    .max(MAX_TOPUP_KOBO, "The largest top-up is NGN 1,000,000"),
});

export type TopupInput = z.infer<typeof topupSchema>;
