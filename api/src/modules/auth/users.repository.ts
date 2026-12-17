import type { PublicUser } from "@ajo/shared";
import { eq } from "drizzle-orm";
import type { Db, DbTx } from "../../db/client";
import { users } from "../../db/schema";

/** The only columns we ever send to a client. The password hash is not one. */
const publicColumns = {
  id: users.id,
  email: users.email,
  username: users.username,
  displayName: users.displayName,
};

export async function insertUser(
  tx: DbTx,
  values: { email: string; username: string; displayName: string; passwordHash: string },
): Promise<PublicUser> {
  const [user] = await tx.insert(users).values(values).returning(publicColumns);
  return user!;
}

export async function findUserById(db: Db, id: string): Promise<PublicUser | undefined> {
  const [user] = await db.select(publicColumns).from(users).where(eq(users.id, id));
  return user;
}

/** For login only: the one query that reads the password hash. */
export async function findUserWithHashByEmail(
  db: Db,
  email: string,
): Promise<{ user: PublicUser; passwordHash: string } | undefined> {
  const [row] = await db
    .select({ user: publicColumns, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email));
  return row;
}

export async function updateDisplayName(
  db: Db,
  id: string,
  displayName: string,
): Promise<PublicUser | undefined> {
  const [user] = await db
    .update(users)
    .set({ displayName })
    .where(eq(users.id, id))
    .returning(publicColumns);
  return user;
}
