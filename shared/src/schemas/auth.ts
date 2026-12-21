import { z } from "zod";

// Lower-cased so "Ada@x.ng" and "ada@x.ng" can never be two accounts.
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));
const nameLength = "Use 2 to 60 characters";
const displayName = z.string().trim().min(2, nameLength).max(60, nameLength);

export const registerSchema = z.object({
  email,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "Use 3 to 20 letters, numbers or underscores"),
  displayName,
  password: z.string().min(8, "Use at least 8 characters").max(72),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(72),
});

export const updateProfileSchema = z.object({ displayName });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
