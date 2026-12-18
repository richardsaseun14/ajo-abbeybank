import { userSearchSchema } from "@ajo/shared";
import { Router } from "express";
import type { Db } from "../../db/client";
import { requireAuth } from "../../middleware/require-auth";
import { parseQuery } from "../../middleware/validate";
import { searchUsers } from "../auth/users.repository";

export function usersRoutes(db: Db): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/search", async (req, res) => {
    const { q } = parseQuery(userSearchSchema, req);
    res.json(await searchUsers(db, q, req.userId));
  });

  return router;
}
