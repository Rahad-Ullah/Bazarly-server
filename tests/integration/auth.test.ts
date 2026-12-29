import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    customer: {
      findUnique: vi.fn(),
    },
    admin: {
      findUnique: vi.fn(),
    },
    vendor: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({
  default: mockPrisma,
}));

vi.mock("../../src/app/utils/emailSender", () => ({
  default: vi.fn().mockResolvedValue(undefined),
}));

import app from "../../src/app";

const USER_ID = "11111111-1111-1111-1111-111111111111";

describe("Auth, Middleware & Routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logs in and sets httpOnly refreshToken cookie", async () => {
    const hashedPassword = await bcrypt.hash("secret123", 4);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: "user@example.com",
      password: hashedPassword,
      role: "CUSTOMER",
      status: "ACTIVE",
      needPasswordChange: false,
    });

    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "user@example.com", password: "secret123" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();

    const decoded = jwt.verify(
      res.body.data.accessToken,
      process.env.JWT_SECRET as string
    ) as jwt.JwtPayload;
    expect(decoded.email).toBe("user@example.com");

    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("refreshToken="))).toBe(true);
    expect(cookies.some((c) => c.toLowerCase().includes("httponly"))).toBe(true);
  });

  it("refreshes access token signed with JWT_SECRET (not REFRESH_SECRET)", async () => {
    const refreshToken = jwt.sign(
      { email: "user@example.com", role: "CUSTOMER" },
      process.env.REFRESH_SECRET as string,
      { expiresIn: "7d" }
    );
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: "user@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
      needPasswordChange: false,
    });

    const res = await request(app)
      .post("/api/v1/auth/refresh-token")
      .set("Cookie", [`refreshToken=${refreshToken}`]);

    expect(res.status).toBe(200);
    const newAccessToken = res.body.data.accessToken;
    const decoded = jwt.verify(
      newAccessToken,
      process.env.JWT_SECRET as string
    ) as jwt.JwtPayload;
    expect(decoded.email).toBe("user@example.com");
    expect(() =>
      jwt.verify(newAccessToken, process.env.REFRESH_SECRET as string)
    ).toThrow();
  });

  it("rejects reset-password when token email does not match target user id", async () => {
    const attackerToken = jwt.sign(
      { email: "attacker@example.com", role: "CUSTOMER", status: "ACTIVE" },
      process.env.RESET_PASS_SECRET as string,
      { expiresIn: "5m" }
    );
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: "victim@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
    });

    const res = await request(app)
      .post(`/api/v1/auth/reset-password?token=${attackerToken}`)
      .send({ id: USER_ID, password: "newpassword123" });

    expect(res.status).toBe(403);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("rejects reset-password with invalid/expired token", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: "victim@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
    });

    const res = await request(app)
      .post("/api/v1/auth/reset-password?token=invalid.token.here")
      .send({ id: USER_ID, password: "newpassword123" });

    expect(res.status).toBe(403);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("allows reset-password when token email matches user email", async () => {
    const validToken = jwt.sign(
      { email: "user@example.com", role: "CUSTOMER", status: "ACTIVE" },
      process.env.RESET_PASS_SECRET as string,
      { expiresIn: "5m" }
    );
    mockPrisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: "user@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
    });
    mockPrisma.user.update.mockResolvedValue({ id: USER_ID });

    const res = await request(app)
      .post(`/api/v1/auth/reset-password?token=${validToken}`)
      .send({ id: USER_ID, password: "newpassword123" });

    expect(res.status).toBe(200);
    expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
  });

  it("accepts both raw token and Bearer prefix in Authorization header", async () => {
    const token = jwt.sign(
      { email: "user@example.com", role: "CUSTOMER", status: "ACTIVE" },
      process.env.JWT_SECRET as string,
      { expiresIn: "15m" }
    );
    mockPrisma.user.findUniqueOrThrow.mockResolvedValue({
      id: USER_ID,
      email: "user@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
      needPasswordChange: false,
    });
    mockPrisma.customer.findUnique.mockResolvedValue({
      name: "Test User",
    });

    const rawRes = await request(app)
      .get("/api/v1/users/get-profile")
      .set("Authorization", token);
    const bearerRes = await request(app)
      .get("/api/v1/users/get-profile")
      .set("Authorization", `Bearer ${token}`);

    expect(rawRes.status).toBe(200);
    expect(bearerRes.status).toBe(200);
  });

  it("returns 401 when auth header missing and 403 on role mismatch", async () => {
    const customerToken = jwt.sign(
      { email: "user@example.com", role: "CUSTOMER", status: "ACTIVE" },
      process.env.JWT_SECRET as string,
      { expiresIn: "15m" }
    );

    const noAuthRes = await request(app).get("/api/v1/admins");
    const wrongRoleRes = await request(app)
      .get("/api/v1/admins")
      .set("Authorization", customerToken);

    expect(noAuthRes.status).toBe(401);
    expect(wrongRoleRes.status).toBe(403);
  });

  it("returns 404 for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it("formats Zod validation errors cleanly as 400", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
    expect(Array.isArray(res.body.error)).toBe(true);
  });

  it("returns 400 for missing or malformed multipart JSON data", async () => {
    const vendorToken = jwt.sign(
      { email: "vendor@example.com", role: "VENDOR", status: "ACTIVE" },
      process.env.JWT_SECRET as string,
      { expiresIn: "15m" }
    );

    const missingRes = await request(app)
      .post("/api/v1/products/create")
      .set("Authorization", vendorToken);
    const badJsonRes = await request(app)
      .post("/api/v1/products/create")
      .set("Authorization", vendorToken)
      .field("data", "{invalid json");

    expect(missingRes.status).toBe(400);
    expect(badJsonRes.status).toBe(400);
  });
});
