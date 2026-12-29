import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    product: { findUnique: vi.fn() },
    flashSale: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import app from "../../src/app";

const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";
const FLASH_SALE_ID = "22222222-2222-2222-2222-222222222222";

const makeToken = (email: string, role: string) =>
  jwt.sign(
    { email, role, status: "ACTIVE" },
    process.env.JWT_SECRET as string,
    { expiresIn: "15m" }
  );

const future = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();

describe("FlashSale API (/api/v1/flash-sales)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists flash sales publicly with pagination meta", async () => {
    mockPrisma.flashSale.findMany.mockResolvedValue([{ id: FLASH_SALE_ID }]);
    mockPrisma.flashSale.count.mockResolvedValue(1);

    const res = await request(app).get("/api/v1/flash-sales?activeOnly=true");

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 1 });
    expect(res.body.data).toHaveLength(1);
  });

  it("returns 404 for missing single flash sale", async () => {
    mockPrisma.flashSale.findUnique.mockResolvedValue(null);

    const res = await request(app).get(`/api/v1/flash-sales/${FLASH_SALE_ID}`);
    expect(res.status).toBe(404);
  });

  it("rejects customer role from creating a flash sale (403)", async () => {
    const res = await request(app)
      .post("/api/v1/flash-sales/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({
        productId: PRODUCT_ID,
        title: "Nope",
        discountPercent: 10,
        startTime: future(1),
        endTime: future(2),
      });

    expect(res.status).toBe(403);
  });

  it("validates discountPercent bounds (0 < x <= 100)", async () => {
    const res = await request(app)
      .post("/api/v1/flash-sales/create")
      .set("Authorization", makeToken("vendor@example.com", "VENDOR"))
      .send({
        productId: PRODUCT_ID,
        title: "Bad Discount",
        discountPercent: 150,
        startTime: future(1),
        endTime: future(2),
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
  });

  it("creates flash sale (201) for owning vendor", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      id: PRODUCT_ID,
      shop: { vendor: { email: "vendor@example.com" } },
    });
    mockPrisma.flashSale.findFirst.mockResolvedValue(null);
    mockPrisma.flashSale.create.mockResolvedValue({
      id: FLASH_SALE_ID,
      productId: PRODUCT_ID,
      title: "Weekend Flash",
      discountPercent: 25,
    });

    const res = await request(app)
      .post("/api/v1/flash-sales/create")
      .set("Authorization", makeToken("vendor@example.com", "VENDOR"))
      .send({
        productId: PRODUCT_ID,
        title: "Weekend Flash",
        discountPercent: 25,
        startTime: future(1),
        endTime: future(3),
      });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe("Weekend Flash");
  });

  it("soft deletes flash sale for owning vendor", async () => {
    mockPrisma.flashSale.findUnique.mockResolvedValue({
      id: FLASH_SALE_ID,
      productId: PRODUCT_ID,
      product: { shop: { vendor: { email: "vendor@example.com" } } },
    });
    mockPrisma.flashSale.update.mockResolvedValue({
      id: FLASH_SALE_ID,
      isDeleted: true,
    });

    const res = await request(app)
      .delete(`/api/v1/flash-sales/${FLASH_SALE_ID}`)
      .set("Authorization", makeToken("vendor@example.com", "VENDOR"));

    expect(res.status).toBe(200);
    expect(res.body.data.isDeleted).toBe(true);
  });
});
