import type { PublicUser, RegisterInput } from "@ajo/shared";
import argon2 from "argon2";
import { withTransaction, type Db } from "../../db/client";
import { AppError, conflict } from "../../lib/errors";
import { createWalletAccount } from "../ledger/accounts.repository";
import { findUserWithHashByEmail, insertUser } from "./users.repository";

/** Creates the user and their wallet together: nobody can exist without one. */
export async function register(db: Db, input: RegisterInput): Promise<PublicUser> {
  const { password, ...profile } = input;
  const passwordHash = await argon2.hash(password);

  try {
    return await withTransaction(db, async (tx) => {
      const user = await insertUser(tx, { ...profile, passwordHash });
      await createWalletAccount(tx, user.id);
      return user;
    });
  } catch (err) {
    // We let the database's unique constraints decide, rather than checking
    // first: two people registering the same name at once would both pass a check.
    const constraint = violatedConstraint(err);
    if (constraint === "users_email_unique") {
      throw conflict("EMAIL_TAKEN", "An account with this email already exists");
    }
    if (constraint === "users_username_unique") {
      throw conflict("USERNAME_TAKEN", "This username is already taken");
    }
    throw err;
  }
}

// Checked when the email is unknown, so that case takes as long as a wrong
// password. Otherwise response time would reveal which emails have accounts.
const decoyHash = argon2.hash("no account has this password");

export async function verifyCredentials(
  db: Db,
  email: string,
  password: string,
): Promise<PublicUser> {
  const found = await findUserWithHashByEmail(db, email);
  const matches = await argon2.verify(found?.passwordHash ?? (await decoyHash), password);
  if (!found || !matches) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }
  return found.user;
}

/** Name of the database constraint that rejected a write, if that is what failed. */
function violatedConstraint(err: unknown): string | undefined {
  // Drizzle wraps the Postgres error and keeps the original as `cause`.
  return (err as { cause?: { constraint?: string } }).cause?.constraint;
}
