import {
  createCircleSchema,
  inviteSchema,
  payoutOrderSchema,
  type CreateCircleInput,
  type InviteInput,
  type PayoutOrderInput,
} from "@ajo/shared";
import { Router } from "express";
import { z } from "zod";
import type { Db } from "../../db/client";
import { readIdempotencyKey } from "../../lib/idempotency";
import { notFound } from "../../lib/errors";
import { requireAuth } from "../../middleware/require-auth";
import { validateBody } from "../../middleware/validate";
import * as service from "./circles.service";
import * as rounds from "./rounds.service";

// Spelled out on routes with validateBody, where Express cannot infer it.
type CircleParams = { id: string };

export function circlesRoutes(db: Db): Router {
  const router = Router();
  router.use(requireAuth);

  // Runs for every route with :id. Postgres would reject a malformed UUID with
  // an error; to the client it is just a circle that does not exist.
  router.param("id", (_req, _res, next, id) => {
    if (!z.uuid().safeParse(id).success) throw notFound("Circle");
    next();
  });

  router.get("/", async (req, res) => {
    res.json(await service.listMyCircles(db, req.userId));
  });

  router.post("/", validateBody(createCircleSchema), async (req, res) => {
    const input = req.body as CreateCircleInput;
    res.status(201).json(await service.createCircle(db, req.userId, input));
  });

  router.get("/:id", async (req, res) => {
    res.json(await service.getCircleDetail(db, req.userId, req.params.id));
  });

  router.post<CircleParams>("/:id/invites", validateBody(inviteSchema), async (req, res) => {
    const { usernameOrEmail } = req.body as InviteInput;
    const circle = await service.inviteMember(db, req.userId, req.params.id, usernameOrEmail);
    res.status(201).json(circle);
  });

  router.post("/:id/invites/accept", async (req, res) => {
    res.json(await service.acceptInvite(db, req.userId, req.params.id));
  });

  // Declining or leaving ends your access, so there is no circle to send back.
  router.post("/:id/invites/decline", async (req, res) => {
    await service.declineInvite(db, req.userId, req.params.id);
    res.status(204).end();
  });

  router.post("/:id/leave", async (req, res) => {
    await service.leaveCircle(db, req.userId, req.params.id);
    res.status(204).end();
  });

  router.put<CircleParams>(
    "/:id/payout-order",
    validateBody(payoutOrderSchema),
    async (req, res) => {
      const { userIds } = req.body as PayoutOrderInput;
      res.json(await service.setPayoutOrder(db, req.userId, req.params.id, userIds));
    },
  );

  router.post("/:id/cancel", async (req, res) => {
    res.json(await service.cancelCircle(db, req.userId, req.params.id));
  });

  router.post("/:id/start", async (req, res) => {
    res.json(await rounds.startCircle(db, req.userId, req.params.id));
  });

  router.post("/:id/rounds/current/contributions", async (req, res) => {
    const key = readIdempotencyKey(req);
    res.status(201).json(await rounds.contribute(db, req.userId, req.params.id, key));
  });

  router.post("/:id/rounds/current/payout", async (req, res) => {
    const key = readIdempotencyKey(req);
    res.json(await rounds.releasePayout(db, req.userId, req.params.id, key));
  });

  return router;
}
