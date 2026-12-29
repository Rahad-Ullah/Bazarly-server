import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request } from "express";
import type { Product } from "@prisma/client";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    shop: {
      findFirst: vi.fn(),
    },
    product: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    category: {
      findUnique: vi.fn(),
    },
    customer: {
      findUnique: vi.fn(),
    },
    followedShop: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({
  default: mockPrisma,
}));

import { ProductServices } from "../../src/app/modules/Product/product.service";

const vendorUser = {
  email: "vendor@example.com",
  role: "VENDOR" as const,
  status: "ACTIVE" as const,
};

describe("ProductServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getAllProductsFromDB (followed-shop prioritization)", () => {
    it("fills page 1 with followed shops first and remaining from other shops", async () => {
      mockPrisma.customer.findUnique.mockResolvedValue({ id: "cust1" });
      mockPrisma.followedShop.findMany.mockResolvedValue([
        { shopId: "shop-followed" },
      ]);
      // 1 followed product, 5 other products
      mockPrisma.product.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(5);
      mockPrisma.product.findMany
        .mockResolvedValueOnce([{ id: "p-followed", shopId: "shop-followed" }])
        .mockResolvedValueOnce([
          { id: "p-other-1", shopId: "shop-other" },
          { id: "p-other-2", shopId: "shop-other" },
        ]);

      const result = await ProductServices.getAllProductsFromDB(
        { userEmail: "buyer@example.com" },
        { page: 1, limit: 3 }
      );

      expect(result.meta).toEqual({ page: 1, limit: 3, total: 6 });
      expect(result.data.map((p) => p.id)).toEqual([
        "p-followed",
        "p-other-1",
        "p-other-2",
      ]);
      expect(mockPrisma.product.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ skip: 0, take: 2 })
      );
    });

    it("offsets into non-followed shops when skip >= followedTotal", async () => {
      mockPrisma.customer.findUnique.mockResolvedValue({ id: "cust1" });
      mockPrisma.followedShop.findMany.mockResolvedValue([
        { shopId: "shop-followed" },
      ]);
      mockPrisma.product.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(10);
      mockPrisma.product.findMany.mockResolvedValueOnce([
        { id: "p-other-3", shopId: "shop-other" },
      ]);

      const result = await ProductServices.getAllProductsFromDB(
        { userEmail: "buyer@example.com" },
        { page: 2, limit: 5 }
      );

      expect(result.meta).toEqual({ page: 2, limit: 5, total: 12 });
      expect(mockPrisma.product.findMany).toHaveBeenCalledTimes(1);
      // skip = (2-1)*5 = 5; followedTotal = 2 => other skip = 3
      expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 3, take: 5 })
      );
    });

    it("runs a single query when user has no followed shops", async () => {
      mockPrisma.product.findMany.mockResolvedValue([{ id: "p1" }]);
      mockPrisma.product.count.mockResolvedValue(1);

      const result = await ProductServices.getAllProductsFromDB({}, {});

      expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
      expect(mockPrisma.product.findMany).toHaveBeenCalledTimes(1);
    });
  });

  describe("updateProductIntoDB", () => {
    it("returns 404 if product does not exist", async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);

      await expect(
        ProductServices.updateProductIntoDB(vendorUser, {
          params: { id: "missing" },
          body: {},
        } as unknown as Request)
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("returns 403 when vendor does not own the product's shop", async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        id: "p1",
        shop: { vendor: { email: "other@example.com" } },
      });

      await expect(
        ProductServices.updateProductIntoDB(vendorUser, {
          params: { id: "p1" },
          body: { name: "Hijack" },
        } as unknown as Request)
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mockPrisma.product.update).not.toHaveBeenCalled();
    });

    it("strips immutable fields and skips category check when categoryId is omitted", async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        id: "p1",
        shop: { vendor: { email: "vendor@example.com" } },
      });
      mockPrisma.product.update.mockResolvedValue({ id: "p1", name: "Clean" });

      await ProductServices.updateProductIntoDB(vendorUser, {
        params: { id: "p1" },
        body: {
          id: "spoof-id",
          shopId: "spoof-shop",
          isDeleted: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          name: "Clean",
        },
      } as unknown as Request);

      expect(mockPrisma.category.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: "p1" },
        data: { name: "Clean" },
      });
    });
  });

  describe("duplicateProductIntoDB", () => {
    it("overrides client shopId with the authenticated vendor's active shop", async () => {
      mockPrisma.shop.findFirst.mockResolvedValue({ id: "vendor-shop" });
      mockPrisma.product.create.mockResolvedValue({
        id: "p-copy",
        shopId: "vendor-shop",
      });

      await ProductServices.duplicateProductIntoDB(vendorUser, {
        id: "old-id",
        shopId: "attacker-shop",
        name: "Widget",
      } as Product);

      expect(mockPrisma.product.create).toHaveBeenCalledWith({
        data: { name: "Widget", shopId: "vendor-shop" },
      });
    });
  });
});
