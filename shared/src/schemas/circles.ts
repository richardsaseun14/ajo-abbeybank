import { z } from "zod";
import { MAX_CONTRIBUTION_KOBO, MAX_MEMBERS, MIN_CONTRIBUTION_KOBO, MIN_MEMBERS } from "../money";

const nameRule = "Use between 3 and 60 characters";
const membersRule = "Between 2 and 12 members, including you";

export const createCircleSchema = z.object({
  name: z.string().trim().min(3, nameRule).max(60, nameRule),
  contributionKobo: z
    .number()
    .int()
    .min(MIN_CONTRIBUTION_KOBO, "Minimum contribution is ₦1,000.00")
    .max(MAX_CONTRIBUTION_KOBO, "Maximum contribution is ₦1,000,000.00"),
  memberCount: z.number().int().min(MIN_MEMBERS, membersRule).max(MAX_MEMBERS, membersRule),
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
