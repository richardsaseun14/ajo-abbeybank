import { z } from "zod";
import {
  MAX_CONTRIBUTION_KOBO,
  MAX_MEMBERS,
  MIN_CONTRIBUTION_KOBO,
  MIN_MEMBERS,
} from "../money";

export const createCircleSchema = z.object({
  name: z.string().trim().min(3, "Use at least 3 characters").max(60),
  contributionKobo: z
    .number()
    .int()
    .min(MIN_CONTRIBUTION_KOBO, "The smallest contribution is NGN 1,000")
    .max(MAX_CONTRIBUTION_KOBO, "The largest contribution is NGN 1,000,000"),
  memberCount: z
    .number()
    .int()
    .min(MIN_MEMBERS, "A circle needs at least 2 members")
    .max(MAX_MEMBERS, "A circle can have at most 12 members"),
  frequency: z.enum(["weekly", "monthly"]),
});

// Lower-cased because usernames and emails are stored lower-case.
export const inviteSchema = z.object({
  usernameOrEmail: z.string().trim().toLowerCase().min(3, "Enter a username or email").max(254),
});

export const payoutOrderSchema = z.object({ userIds: z.array(z.uuid()) });

export type CreateCircleInput = z.infer<typeof createCircleSchema>;
export type InviteInput = z.infer<typeof inviteSchema>;
export type PayoutOrderInput = z.infer<typeof payoutOrderSchema>;
