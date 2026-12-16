import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { testDeps } from "./test-deps";

describe("health", () => {
  it("GET /api/health returns ok", async () => {
    const res = await request(createApp(testDeps())).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});
