import { describe, it, expect, vi, beforeEach } from "vitest";
import type { OrderItem } from "@prisma/client";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    product: { findUnique: vi.fn() },
    order: { findUnique: vi.fn() },
    orderItem: { createMany: vi.fn() },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { OrderItemServices } from "../../src/app/modules/OrderItem/orderItem.service";

describe("OrderItemServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects missing product", async () => {
    mockPrisma.product.findUnique.mockResolvedValue(null);

    await expect(
      OrderItemServices.createOrderItemIntoDB([
        { orderId: "o1", productId: "p-bad", quantity: 1, price: 10 },
      ] as OrderItem[])
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects missing order", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: "p1" });
    mockPrisma.order.findUnique.mockResolvedValue(null);

    await expect(
      OrderItemServices.createOrderItemIntoDB([
        { orderId: "o-bad", productId: "p1", quantity: 1, price: 10 },
      ] as OrderItem[])
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates order items when product and order exist", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: "p1" });
    mockPrisma.order.findUnique.mockResolvedValue({ id: "o1" });
    mockPrisma.orderItem.createMany.mockResolvedValue({ count: 1 });

    const payload = [
      { orderId: "o1", productId: "p1", quantity: 2, price: 50 },
    ] as OrderItem[];

    const res = await OrderItemServices.createOrderItemIntoDB(payload);
    expect(res).toEqual({ count: 1 });
    expect(mockPrisma.orderItem.createMany).toHaveBeenCalledWith({
      data: payload,
    });
  });
});
