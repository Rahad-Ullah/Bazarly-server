import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request } from "express";

const { mockPrisma, mockUploadToCloudinary } = vi.hoisted(() => ({
  mockUploadToCloudinary: vi.fn(),
  mockPrisma: {
    vendor: { findUniqueOrThrow: vi.fn(), findUnique: vi.fn() },
    shop: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));
vi.mock("../../src/app/utils/fileUploader", () => ({
  fileUploader: { uploadToCloudinary: mockUploadToCloudinary },
}));

import { ShopServices } from "../../src/app/modules/Shop/shop.service";

const vendorUser = {
  email: "v@example.com",
  role: "VENDOR" as const,
  status: "ACTIVE" as const,
};

describe("ShopServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("prevents a vendor from creating more than one shop (409)", async () => {
    mockPrisma.vendor.findUniqueOrThrow.mockResolvedValue({ id: "v1" });
    mockPrisma.shop.findUnique.mockResolvedValueOnce({ id: "existing-shop" });

    await expect(
      ShopServices.createShopIntoDB(vendorUser, {
        body: { name: "Second Shop" },
      } as Request)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rejects duplicate shop name with 409", async () => {
    mockPrisma.vendor.findUniqueOrThrow.mockResolvedValue({ id: "v1" });
    mockPrisma.shop.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "taken" });

    await expect(
      ShopServices.createShopIntoDB(vendorUser, {
        body: { name: "Taken Shop" },
      } as Request)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates shop with vendorId and uploaded logo", async () => {
    mockPrisma.vendor.findUniqueOrThrow.mockResolvedValue({ id: "v1" });
    mockPrisma.shop.findUnique.mockResolvedValue(null);
    mockUploadToCloudinary.mockResolvedValue({
      secure_url: "https://cdn.example.com/logo.png",
    });
    mockPrisma.shop.create.mockResolvedValue({ id: "s1", name: "My Shop" });

    const req = {
      body: { name: "My Shop" },
      file: { originalname: "logo.png", buffer: Buffer.from("img") },
    } as unknown as Request;

    const result = await ShopServices.createShopIntoDB(vendorUser, req);

    expect(result).toEqual({ id: "s1", name: "My Shop" });
    expect(mockPrisma.shop.create).toHaveBeenCalledWith({
      data: {
        name: "My Shop",
        vendorId: "v1",
        logoUrl: "https://cdn.example.com/logo.png",
      },
    });
  });

  it("returns paginated shops with search filtering", async () => {
    mockPrisma.shop.findMany.mockResolvedValue([{ id: "s1" }]);
    mockPrisma.shop.count.mockResolvedValue(1);

    const res = await ShopServices.getAllShopsFromDB(
      { searchTerm: "tech" },
      { page: 1, limit: 5 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 5, total: 1 });
    expect(res.data).toEqual([{ id: "s1" }]);
  });

  it("rejects getVendorShopsFromDB for invalid vendor", async () => {
    mockPrisma.vendor.findUnique.mockResolvedValue(null);

    await expect(ShopServices.getVendorShopsFromDB("v-bad")).rejects.toMatchObject(
      { statusCode: 400 }
    );
  });

  it("rejects deleteShopFromDB when vendor is unauthorized", async () => {
    mockPrisma.vendor.findUnique.mockResolvedValue(null);

    await expect(
      ShopServices.deleteShopFromDB(vendorUser, "s1")
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("updates shop status when shop exists", async () => {
    mockPrisma.shop.findUnique.mockResolvedValue({ id: "s1" });
    mockPrisma.shop.update.mockResolvedValue({ id: "s1", status: "SUSPENDED" });

    const res = await ShopServices.changeStatusIntoDB("s1", {
      status: "SUSPENDED",
    });

    expect(res.status).toBe("SUSPENDED");
  });
});
