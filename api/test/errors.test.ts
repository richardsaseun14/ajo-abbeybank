import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp } from "../src/app";
import { notFound } from "../src/lib/errors";
import { errorHandler } from "../src/middleware/error-handler";
import { validateBody } from "../src/middleware/validate";
import { testDeps } from "./test-deps";

// A tiny app that uses the real middleware, so we test it in isolation.
function appWith(register: (app: express.Express) => void) {
  const app = express();
  app.use(express.json());
  register(app);
  app.use(errorHandler);
  return app;
}

describe("error handling", () => {
  it("maps AppError to its status and error shape", async () => {
    const app = appWith((a) =>
      a.get("/thing", () => {
        throw notFound("Circle");
      }),
    );

    const res = await request(app).get("/thing");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: "NOT_FOUND", message: "Circle not found" },
    });
  });

  it("maps unknown errors to 500 INTERNAL_ERROR without leaking details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const app = appWith((a) =>
      a.get("/boom", () => {
        throw new Error("database password is hunter2");
      }),
    );

    const res = await request(app).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
    });
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
  });

  it("validateBody rejects bad input with 400 VALIDATION_FAILED and issues", async () => {
    const schema = z.object({ name: z.string().min(3) });
    const app = appWith((a) =>
      a.post("/things", validateBody(schema), (req, res) => {
        res.json(req.body);
      }),
    );

    const res = await request(app).post("/things").send({ name: "ab" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
    expect(res.body.error.details.issues[0].path).toEqual(["name"]);
  });

  it("validateBody passes parsed data through on valid input", async () => {
    const schema = z.object({ name: z.string().trim() });
    const app = appWith((a) =>
      a.post("/things", validateBody(schema), (req, res) => {
        res.json(req.body);
      }),
    );

    const res = await request(app).post("/things").send({ name: "  ada  ", extra: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: "ada" });
  });

  it("unknown /api route returns 404 NOT_FOUND", async () => {
    const res = await request(createApp(testDeps())).get("/api/nope");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("malformed JSON body returns 400 INVALID_JSON", async () => {
    const res = await request(createApp(testDeps()))
      .post("/api/health")
      .set("content-type", "application/json")
      .send("{bad json");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });
});
