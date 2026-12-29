import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    product: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    order: {
      create: vi.fn(),
    },
    orderItem: {
      createMany: vi.fn(),
    },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      customer: {
        findFirstOrThrow: vi.fn(),
      },
      shop: {
        findFirst: vi.fn(),
      },
      order: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    },
  };
});

vi.mock("../../src/app/shared/prisma", () => ({
  default: mockPrisma,
}));

import app from "../../src/app";

const SHOP_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_SHOP_ID = "22222222-2222-2222-2222-222222222222";
const PRODUCT_A_ID = "33333333-3333-3333-3333-333333333333";
const PRODUCT_B_ID = "44444444-4444-4444-4444-444444444444";
const ORDER_ID = "55555555-5555-5555-5555-555555555555";
const CUSTOMER_ID = "66666666-6666-6666-6666-666666666666";

const makeToken = (email: string, role: string) =>
  jwt.sign(
    { email, role, status: "ACTIVE" },
    process.env.JWT_SECRET as string,
    { expiresIn: "15m" }
  );

describe("Orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("computes totalAmount server-side with percentage discount and decrements stock atomically", async () => {
    mockPrisma.customer.findFirstOrThrow.mockResolvedValue({
      id: CUSTOMER_ID,
      email: "buyer@example.com",
    });
    mockPrisma.shop.findFirst.mockResolvedValue({
      id: SHOP_ID,
      status: "ACTIVE",
      isDeleted: false,
    });
    mockTx.product.findMany.mockResolvedValue([
      {
        id: PRODUCT_A_ID,
        name: "Phone",
        shopId: SHOP_ID,
        price: 1000,
        discount: 10, // 10% off => 900
        stock: 5,
      },
      {
        id: PRODUCT_B_ID,
        name: "Case",
        shopId: SHOP_ID,
        price: 50,
        discount: 0,
        stock: 10,
      },
    ]);
    mockTx.product.updateMany.mockResolvedValue({ count: 1 });
    mockTx.order.create.mockImplementation(({ data }) => ({
      id: ORDER_ID,
      ...data,
    }));
    mockTx.orderItem.createMany.mockResolvedValue({ count: 2 });

    const res = await request(app)
      .post("/api/v1/orders/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({
        shopId: SHOP_ID,
        totalAmount: 1, // spoofed total must be ignored
        products: [
          { productId: PRODUCT_A_ID, quantity: 2, price: 1, discount: 99 },
          { productId: PRODUCT_B_ID, quantity: 1, price: 1 },
        ],
      });

    expect(res.status).toBe(200);
    // (1000 * 0.9 * 2) + (50 * 1) = 1850
    expect(mockTx.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: CUSTOMER_ID,
        shopId: SHOP_ID,
        totalAmount: 1850,
      }),
    });
    expect(mockTx.product.updateMany).toHaveBeenCalledTimes(2);
    expect(mockTx.product.updateMany).toHaveBeenCalledWith({
      where: {
        id: PRODUCT_A_ID,
        shopId: SHOP_ID,
        isDeleted: false,
        status: "ACTIVE",
        stock: { gte: 2 },
      },
      data: { stock: { decrement: 2 } },
    });
    expect(mockTx.orderItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          orderId: ORDER_ID,
          productId: PRODUCT_A_ID,
          quantity: 2,
          price: 1000,
          discount: 10,
        },
        {
          orderId: ORDER_ID,
          productId: PRODUCT_B_ID,
          quantity: 1,
          price: 50,
          discount: 0,
        },
      ],
    });
  });

  it("aggregates duplicate productIds before checking/decrementing stock", async () => {
    mockPrisma.customer.findFirstOrThrow.mockResolvedValue({ id: CUSTOMER_ID });
    mockPrisma.shop.findFirst.mockResolvedValue({ id: SHOP_ID });
    mockTx.product.findMany.mockResolvedValue([
      {
        id: PRODUCT_A_ID,
        name: "Limited Item",
        shopId: SHOP_ID,
        price: 100,
        discount: 0,
        stock: 3,
      },
    ]);
    mockTx.product.updateMany.mockResolvedValue({ count: 0 }); // combined qty 4 > stock 3

    const res = await request(app)
      .post("/api/v1/orders/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({
        shopId: SHOP_ID,
        products: [
          { productId: PRODUCT_A_ID, quantity: 2, price: 100 },
          { productId: PRODUCT_A_ID, quantity: 2, price: 100 },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain("Insufficient stock");
    expect(mockTx.product.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ stock: { gte: 4 } }),
        data: { stock: { decrement: 4 } },
      })
    );
  });

  it("rejects products belonging to a different shop", async () => {
    mockPrisma.customer.findFirstOrThrow.mockResolvedValue({ id: CUSTOMER_ID });
    mockPrisma.shop.findFirst.mockResolvedValue({ id: SHOP_ID });
    mockTx.product.findMany.mockResolvedValue([
      {
        id: PRODUCT_A_ID,
        name: "Foreign Product",
        shopId: OTHER_SHOP_ID,
        price: 100,
        discount: 0,
        stock: 5,
      },
    ]);

    const res = await request(app)
      .post("/api/v1/orders/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({
        shopId: SHOP_ID,
        products: [{ productId: PRODUCT_A_ID, quantity: 1, price: 100 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain("does not belong to this shop");
  });

  it("rejects empty products array and non-positive quantities", async () => {
    mockPrisma.customer.findFirstOrThrow.mockResolvedValue({ id: CUSTOMER_ID });
    mockPrisma.shop.findFirst.mockResolvedValue({ id: SHOP_ID });

    const emptyRes = await request(app)
      .post("/api/v1/orders/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({ shopId: SHOP_ID, products: [] });

    const zeroQtyRes = await request(app)
      .post("/api/v1/orders/create")
      .set("Authorization", makeToken("buyer@example.com", "CUSTOMER"))
      .send({
        shopId: SHOP_ID,
        products: [{ productId: PRODUCT_A_ID, quantity: 0, price: 100 }],
      });

    expect(emptyRes.status).toBe(400);
    expect(zeroQtyRes.status).toBe(400);
  });

  it("enforces ownership on get-single-order", async () => {
    mockPrisma.order.findUnique.mockResolvedValue({
      id: ORDER_ID,
      customer: { email: "owner@example.com" },
      shop: { vendor: { email: "vendor@example.com" } },
      orderItem: [],
    });

    const otherCustomer = await request(app)
      .get(`/api/v1/orders/get-single-order/${ORDER_ID}`)
      .set("Authorization", makeToken("stranger@example.com", "CUSTOMER"));
    const ownerCustomer = await request(app)
      .get(`/api/v1/orders/get-single-order/${ORDER_ID}`)
      .set("Authorization", makeToken("owner@example.com", "CUSTOMER"));
    const admin = await request(app)
      .get(`/api/v1/orders/get-single-order/${ORDER_ID}`)
      .set("Authorization", makeToken("admin@example.com", "ADMIN"));

    expect(otherCustomer.status).toBe(403);
    expect(ownerCustomer.status).toBe(200);
    expect(admin.status).toBe(200);
  });

  it("blocks vendors from updating another shop's order status", async () => {
    mockPrisma.order.findUnique.mockResolvedValue({
      id: ORDER_ID,
      shop: { vendor: { email: "owner-vendor@example.com" } },
    });

    const res = await request(app)
      .patch(`/api/v1/orders/change-status/${ORDER_ID}`)
      .set("Authorization", makeToken("other-vendor@example.com", "VENDOR"))
      .send({ status: "SHIPPED" });

    expect(res.status).toBe(403);
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });

  it("returns 404 when updating a missing order", async () => {
    mockPrisma.order.findUnique.mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/v1/orders/change-payment-status/${ORDER_ID}`)
      .set("Authorization", makeToken("vendor@example.com", "VENDOR"))
      .send({ paymentStatus: "PAID" });

    expect(res.status).toBe(404);
  });
});
