import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Review } from "@prisma/client";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    customer: { findUniqueOrThrow: vi.fn() },
    product: { findUnique: vi.fn() },
    shop: { findUnique: vi.fn() },
    review: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      aggregate: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { ReviewServices } from "../../src/app/modules/Review/review.service";

const customerUser = {
  email: "buyer@example.com",
  role: "CUSTOMER" as const,
  status: "ACTIVE" as const,
};

describe("ReviewServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates review bound to authenticated customer id", async () => {
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "cust1" });
    mockPrisma.review.create.mockResolvedValue({ id: "r1", rating: 5 });

    const res = await ReviewServices.createReviewIntoDB(customerUser, {
      productId: "p1",
      rating: 5,
      comment: "Great",
    } as Review);

    expect(res).toEqual({ id: "r1", rating: 5 });
    expect(mockPrisma.review.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ customerId: "cust1", rating: 5 }),
    });
  });

  it("enforces existence and ownership on update and delete", async () => {
    mockPrisma.review.findUnique.mockResolvedValueOnce(null);
    await expect(
      ReviewServices.updateReviewIntoDB(customerUser, "missing", { rating: 4 })
    ).rejects.toMatchObject({ statusCode: 404 });

    mockPrisma.review.findUnique.mockResolvedValueOnce({
      id: "r1",
      customer: { email: "other@example.com" },
    });
    await expect(
      ReviewServices.updateReviewIntoDB(customerUser, "r1", { rating: 1 })
    ).rejects.toMatchObject({ statusCode: 403 });

    mockPrisma.review.findUnique.mockResolvedValueOnce({
      id: "r1",
      customer: { email: "other@example.com" },
    });
    await expect(
      ReviewServices.deleteReviewIntoDB(customerUser, "r1")
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mockPrisma.review.update).not.toHaveBeenCalled();

    mockPrisma.review.findUnique.mockResolvedValueOnce({
      id: "r1",
      customer: { email: "buyer@example.com" },
    });
    mockPrisma.review.update.mockResolvedValueOnce({ id: "r1", rating: 5 });
    await ReviewServices.updateReviewIntoDB(customerUser, "r1", {
      id: "bad",
      customerId: "bad",
      productId: "bad",
      rating: 5,
    });
    expect(mockPrisma.review.update).toHaveBeenCalledWith({
      where: { id: "r1" },
      data: { rating: 5 },
    });
  });

  it("returns product reviews and average rating (default 0)", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: "p1" });
    mockPrisma.review.findMany.mockResolvedValue([{ id: "r1", rating: 4 }]);
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: null } });

    const res = await ReviewServices.getProductReviews("p1");

    expect(res).toEqual({ reviews: [{ id: "r1", rating: 4 }], rating: 0 });
  });

  it("returns shop reviews and rejects missing shop", async () => {
    mockPrisma.shop.findUnique.mockResolvedValueOnce(null);
    await expect(ReviewServices.getShopReviews("missing")).rejects.toMatchObject({
      statusCode: 400,
    });

    mockPrisma.shop.findUnique.mockResolvedValueOnce({ id: "s1" });
    mockPrisma.review.findMany.mockResolvedValue([{ id: "r1", rating: 5 }]);
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.5 } });

    const res = await ReviewServices.getShopReviews("s1");
    expect(res.rating).toBe(4.5);
  });

  it("returns paginated reviews with vendorEmail and searchTerm filters", async () => {
    mockPrisma.review.findMany.mockResolvedValue([{ id: "r1" }]);
    mockPrisma.review.count.mockResolvedValue(1);

    const res = await ReviewServices.getAllReviewsFromDB(
      { searchTerm: "phone", vendorEmail: "v@example.com" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
  });
});
