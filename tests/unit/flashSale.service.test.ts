import { describe, it, expect, vi, beforeEach } from "vitest";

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

import { FlashSaleServices } from "../../src/app/modules/FlashSale/flashSale.service";

const future = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();
const past = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

const ownerVendor = {
  email: "owner@example.com",
  role: "VENDOR" as const,
  status: "ACTIVE" as const,
};
const otherVendor = {
  email: "other@example.com",
  role: "VENDOR" as const,
  status: "ACTIVE" as const,
};
const adminUser = {
  email: "admin@example.com",
  role: "ADMIN" as const,
  status: "ACTIVE" as const,
};

describe("FlashSaleServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects creating flash sale for missing product (404)", async () => {
    mockPrisma.product.findUnique.mockResolvedValue(null);

    await expect(
      FlashSaleServices.createFlashSaleIntoDB(ownerVendor, {
        productId: "p-bad",
        title: "Mega Deal",
        discountPercent: 20,
        startTime: future(1),
        endTime: future(2),
      })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("blocks a vendor from creating flash sale on another shop's product (403)", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      id: "p1",
      shop: { vendor: { email: "owner@example.com" } },
    });

    await expect(
      FlashSaleServices.createFlashSaleIntoDB(otherVendor, {
        productId: "p1",
        title: "Hijack Deal",
        discountPercent: 50,
        startTime: future(1),
        endTime: future(2),
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects past endTime and startTime >= endTime", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      id: "p1",
      shop: { vendor: { email: "owner@example.com" } },
    });

    await expect(
      FlashSaleServices.createFlashSaleIntoDB(ownerVendor, {
        productId: "p1",
        title: "Old Deal",
        discountPercent: 15,
        startTime: past(5),
        endTime: past(1),
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    const same = future(3);
    await expect(
      FlashSaleServices.createFlashSaleIntoDB(ownerVendor, {
        productId: "p1",
        title: "Same Time",
        discountPercent: 15,
        startTime: same,
        endTime: same,
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects overlapping flash sales on the same product (409)", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      id: "p1",
      shop: { vendor: { email: "owner@example.com" } },
    });
    mockPrisma.flashSale.findFirst.mockResolvedValue({ id: "existing-fs" });

    await expect(
      FlashSaleServices.createFlashSaleIntoDB(ownerVendor, {
        productId: "p1",
        title: "Overlap Deal",
        discountPercent: 25,
        startTime: future(1),
        endTime: future(3),
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows admin or owning vendor to create flash sale", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({
      id: "p1",
      shop: { vendor: { email: "owner@example.com" } },
    });
    mockPrisma.flashSale.findFirst.mockResolvedValue(null);
    mockPrisma.flashSale.create.mockResolvedValue({ id: "fs1", title: "Sale" });

    const res = await FlashSaleServices.createFlashSaleIntoDB(adminUser, {
      productId: "p1",
      title: "Sale",
      discountPercent: 30,
      startTime: future(1),
      endTime: future(2),
    });

    expect(res).toEqual({ id: "fs1", title: "Sale" });
  });

  it("filters activeOnly flash sales in getAllFlashSalesFromDB", async () => {
    mockPrisma.flashSale.findMany.mockResolvedValue([{ id: "fs1" }]);
    mockPrisma.flashSale.count.mockResolvedValue(1);

    const res = await FlashSaleServices.getAllFlashSalesFromDB(
      { activeOnly: "true", searchTerm: "summer" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
    expect(mockPrisma.flashSale.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: expect.arrayContaining([
            { startTime: { lte: expect.any(Date) }, endTime: { gte: expect.any(Date) } },
            { isDeleted: false },
          ]),
        },
      })
    );
  });

  it("enforces ownership on update and soft delete", async () => {
    mockPrisma.flashSale.findUnique.mockResolvedValue({
      id: "fs1",
      productId: "p1",
      startTime: new Date(future(1)),
      endTime: new Date(future(3)),
      product: { shop: { vendor: { email: "owner@example.com" } } },
    });

    await expect(
      FlashSaleServices.updateFlashSaleIntoDB(otherVendor, "fs1", {
        title: "Nope",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      FlashSaleServices.deleteFlashSaleFromDB(otherVendor, "fs1")
    ).rejects.toMatchObject({ statusCode: 403 });

    mockPrisma.flashSale.update.mockResolvedValue({ id: "fs1", isDeleted: true });
    const deleted = await FlashSaleServices.deleteFlashSaleFromDB(
      ownerVendor,
      "fs1"
    );
    expect(deleted.isDeleted).toBe(true);
  });
});
