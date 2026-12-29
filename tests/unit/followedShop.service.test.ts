import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FollowedShop } from "@prisma/client";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    shop: { findUnique: vi.fn() },
    customer: { findUniqueOrThrow: vi.fn() },
    followedShop: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { FollowedShopServices } from "../../src/app/modules/FollowedShop/followedShop.service";

const customerUser = {
  email: "buyer@example.com",
  role: "CUSTOMER" as const,
  status: "ACTIVE" as const,
};

describe("FollowedShopServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects following a non-existent shop", async () => {
    mockPrisma.shop.findUnique.mockResolvedValue(null);

    await expect(
      FollowedShopServices.followShopIntoDB(customerUser, {
        shopId: "s-bad",
      } as FollowedShop)
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects duplicate follow with 409", async () => {
    mockPrisma.shop.findUnique.mockResolvedValue({ id: "s1" });
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "c1" });
    mockPrisma.followedShop.findFirst.mockResolvedValue({ id: "f1" });

    await expect(
      FollowedShopServices.followShopIntoDB(customerUser, {
        shopId: "s1",
      } as FollowedShop)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("follows and unfollows a shop cleanly", async () => {
    mockPrisma.shop.findUnique.mockResolvedValue({ id: "s1" });
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "c1" });
    mockPrisma.followedShop.findFirst.mockResolvedValueOnce(null);
    mockPrisma.followedShop.create.mockResolvedValue({ id: "f1" });

    const created = await FollowedShopServices.followShopIntoDB(customerUser, {
      shopId: "s1",
    } as FollowedShop);
    expect(created).toEqual({ id: "f1" });

    mockPrisma.followedShop.findFirst.mockResolvedValueOnce({ id: "f1" });
    mockPrisma.followedShop.delete.mockResolvedValue({ id: "f1" });

    const deleted = await FollowedShopServices.unfollowShopFromDB(customerUser, {
      shopId: "s1",
    } as FollowedShop);
    expect(deleted).toEqual({ id: "f1" });
  });

  it("returns 404 when unfollowing a shop not followed", async () => {
    mockPrisma.shop.findUnique.mockResolvedValue({ id: "s1" });
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "c1" });
    mockPrisma.followedShop.findFirst.mockResolvedValue(null);

    await expect(
      FollowedShopServices.unfollowShopFromDB(customerUser, {
        shopId: "s1",
      } as FollowedShop)
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns paginated shop followers by vendorEmail", async () => {
    mockPrisma.followedShop.findMany.mockResolvedValue([{ id: "f1" }]);
    mockPrisma.followedShop.count.mockResolvedValue(1);

    const res = await FollowedShopServices.getShopFollowersFromDB(
      "v@example.com",
      { searchTerm: "alice" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
  });
});
