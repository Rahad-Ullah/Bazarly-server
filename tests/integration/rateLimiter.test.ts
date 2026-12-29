import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { createRateLimiter } from "../../src/app/middlewares/rateLimiter";

describe("Rate Limiter Middleware", () => {
  it("allows requests up to the limit and returns 429 JSON afterwards", async () => {
    const app = express();
    app.post(
      "/test",
      createRateLimiter({
        windowMs: 60_000,
        limit: 2,
        message: "Too many test attempts",
      }),
      (_req, res) => {
        res.status(200).json({ success: true });
      }
    );

    const first = await request(app).post("/test");
    const second = await request(app).post("/test");
    const third = await request(app).post("/test");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({
      success: false,
      message: "Too many test attempts",
    });
  });

  it("skips rate limiting in test mode when skipInTest is true", async () => {
    const app = express();
    app.post(
      "/test",
      createRateLimiter({
        windowMs: 60_000,
        limit: 1,
        skipInTest: true,
      }),
      (_req, res) => {
        res.status(200).json({ success: true });
      }
    );

    const first = await request(app).post("/test");
    const second = await request(app).post("/test");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });
});
