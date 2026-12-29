import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request } from "express";

const { mockPrisma, mockUploadToCloudinary } = vi.hoisted(() => ({
  mockUploadToCloudinary: vi.fn(),
  mockPrisma: {
    category: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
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

import { CategoryServices } from "../../src/app/modules/Category/category.service";

describe("CategoryServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects duplicate category with 409", async () => {
    mockPrisma.category.findFirst.mockResolvedValue({ id: "cat1" });

    await expect(
      CategoryServices.createCategoryIntoDB({
        body: { name: "Electronics" },
      } as Request)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates category with uploaded image", async () => {
    mockPrisma.category.findFirst.mockResolvedValue(null);
    mockUploadToCloudinary.mockResolvedValue({
      secure_url: "https://cdn.example.com/cat.png",
    });
    mockPrisma.category.create.mockResolvedValue({ id: "cat1", name: "Books" });

    const res = await CategoryServices.createCategoryIntoDB({
      body: { name: "Books" },
      file: { originalname: "cat.png", buffer: Buffer.from("img") },
    } as unknown as Request);

    expect(res).toEqual({ id: "cat1", name: "Books" });
    expect(mockPrisma.category.create).toHaveBeenCalledWith({
      data: { name: "Books", image: "https://cdn.example.com/cat.png" },
    });
  });

  it("returns paginated categories with searchTerm", async () => {
    mockPrisma.category.findMany.mockResolvedValue([{ id: "cat1" }]);
    mockPrisma.category.count.mockResolvedValue(1);

    const res = await CategoryServices.getAllCategoriesFromDB(
      { searchTerm: "book" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
  });

  it("rejects update and delete for missing category", async () => {
    mockPrisma.category.findUnique.mockResolvedValue(null);

    await expect(
      CategoryServices.updateCategoryIntoDB("missing", { body: {} } as Request)
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      CategoryServices.deleteCategoryFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
