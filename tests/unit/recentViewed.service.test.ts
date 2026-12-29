import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    product: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    recentViewedProduct: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { RecentViewedServices } from "../../src/app/modules/RecentViewedProduct/recentViewed.service";

const customerUser = {
  email: "buyer@example.com",
  role: "CUSTOMER" as const,
  status: "ACTIVE" as const,
};

describe("RecentViewedServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 when adding a missing product", async () => {
    mockPrisma.product.findUnique.mockResolvedValue(null);

    await expect(
      RecentViewedServices.createRecentViewedProductIntoDB("buyer@example.com", {
        productId: "p-bad",
      })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("skips duplicate recent viewed entries gracefully", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: "p1" });
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1" });
    mockPrisma.recentViewedProduct.findFirst.mockResolvedValue({ id: "rv1" });

    const res = await RecentViewedServices.createRecentViewedProductIntoDB(
      "buyer@example.com",
      { productId: "p1" }
    );
    expect(res).toBe("Product already added");
    expect(mockPrisma.recentViewedProduct.create).not.toHaveBeenCalled();
  });

  it("creates new recent viewed product record", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: "p1" });
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1" });
    mockPrisma.recentViewedProduct.findFirst.mockResolvedValue(null);
    mockPrisma.recentViewedProduct.create.mockResolvedValue({ id: "rv1" });

    const res = await RecentViewedServices.createRecentViewedProductIntoDB(
      "buyer@example.com",
      { productId: "p1" }
    );
    expect(res).toEqual({ id: "rv1" });
  });

  it("throws 401 when fetching recent views for unknown user", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(
      RecentViewedServices.getRecentViewedProductsFromDB(customerUser)
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("enforces existence and ownership when removing item", async () => {
    mockPrisma.recentViewedProduct.findUnique.mockResolvedValueOnce(null);
    await expect(
      RecentViewedServices.removeRecentViewedProductFromDB(
        customerUser,
        "missing"
      )
    ).rejects.toMatchObject({ statusCode: 404 });

    mockPrisma.recentViewedProduct.findUnique.mockResolvedValueOnce({
      id: "rv1",
      user: { email: "other@example.com" },
    });
    await expect(
      RecentViewedServices.removeRecentViewedProductFromDB(customerUser, "rv1")
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mockPrisma.recentViewedProduct.delete).not.toHaveBeenCalled();

    mockPrisma.recentViewedProduct.findUnique.mockResolvedValueOnce({
      id: "rv1",
      user: { email: "buyer@example.com" },
    });
    mockPrisma.recentViewedProduct.delete.mockResolvedValue({ id: "rv1" });
    const res = await RecentViewedServices.removeRecentViewedProductFromDB(
      customerUser,
      "rv1"
    );
    expect(res).toEqual({ id: "rv1" });
  });
});
