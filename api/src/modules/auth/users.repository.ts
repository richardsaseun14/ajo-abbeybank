import type { PublicUser, PublicUserSummary } from "@ajo/shared";
import { and, asc, eq, like, ne, or } from "drizzle-orm";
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

/** Exact match only. Usernames cannot contain "@", so the two never overlap. */
export async function findUserIdByUsernameOrEmail(
  db: Db | DbTx,
  usernameOrEmail: string,
): Promise<string | undefined> {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.username, usernameOrEmail), eq(users.email, usernameOrEmail)));
  return user?.id;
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

const SEARCH_LIMIT = 10;

/**
 * LIKE treats % and _ as wildcards and \ as their escape character. Escaping
 * them makes the search text match only itself.
 */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Finds people to invite. Matches the start of a username, or a whole email.
 * Matching only part of an email would let anyone guess emails one letter at
 * a time, so it is all or nothing. `q` must already be lower-case.
 */
export async function searchUsers(
  db: Db,
  q: string,
  excludeUserId: string,
): Promise<PublicUserSummary[]> {
  return db
    .select({ id: users.id, username: users.username, displayName: users.displayName })
    .from(users)
    .where(
      and(
        ne(users.id, excludeUserId),
        or(like(users.username, `${escapeLike(q)}%`), eq(users.email, q)),
      ),
    )
    .orderBy(asc(users.username))
    .limit(SEARCH_LIMIT);
}
