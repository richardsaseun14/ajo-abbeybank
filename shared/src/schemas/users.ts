import { z } from "zod";

// Lower-cased because usernames and emails are stored lower-case.
export const userSearchSchema = z.object({
  q: z.string().trim().toLowerCase().min(2, "Type at least 2 characters").max(50),
});

export type UserSearchInput = z.infer<typeof userSearchSchema>;
