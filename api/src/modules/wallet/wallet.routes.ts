import { topupSchema, type TopupInput } from "@ajo/shared";
import { Router } from "express";
import { z } from "zod";
import type { Db } from "../../db/client";
import { readIdempotencyKey } from "../../lib/idempotency";
import { requireAuth } from "../../middleware/require-auth";
import { parseQuery, validateBody } from "../../middleware/validate";
import { getWallet, listTransactions, topUp } from "./wallet.service";

const historyQuery = z.object({ cursor: z.uuid().optional() });

export function walletRoutes(db: Db): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    res.json(await getWallet(db, req.userId));
  });

  router.post("/topups", validateBody(topupSchema), async (req, res) => {
    const { amountKobo } = req.body as TopupInput;
    const wallet = await topUp(db, req.userId, amountKobo, readIdempotencyKey(req));
    res.status(201).json(wallet);
  });

  router.get("/transactions", async (req, res) => {
    const { cursor } = parseQuery(historyQuery, req);
    res.json(await listTransactions(db, req.userId, cursor));
  });

  return router;
}
