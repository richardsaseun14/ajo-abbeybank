import type { Db } from "../src/db/client";
import { users } from "../src/db/schema";

/** Inserts a user row directly, for tests that do not go through the API. */
export async function insertUser(db: Db, name: string) {
  const [user] = await db
    .insert(users)
    .values({
      email: `${name}@test.ng`,
      username: name,
      displayName: name,
      passwordHash: "not-a-real-hash",
    })
    .returning();
  return user!;
}
