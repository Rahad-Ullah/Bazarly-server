import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    shop: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    vendor: {
      findUniqueOrThrow: vi.fn(),
    },
    category: {
      findUniqueOrThrow: vi.fn(),
      findUnique: vi.fn(),
    },
    product: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));
vi.mock("../../src/app/utils/fileUploader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/app/utils/fileUploader")>();
  return {
    fileUploader: {
      upload: actual.fileUploader.upload,
      uploadToCloudinary: vi.fn(),
    },
  };
});

import app from "../../src/app";

const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";
const SHOP_ID = "22222222-2222-2222-2222-222222222222";
const PRODUCT_ID = "33333333-3333-3333-3333-333333333333";

const vendorToken = jwt.sign(
  { email: "vendor@example.com", role: "VENDOR", status: "ACTIVE" },
  process.env.JWT_SECRET as string,
  { expiresIn: "15m" }
);

describe("Product & Shop Multipart Zod Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows POST /products/create without shopId in body", async () => {
    mockPrisma.shop.findFirst.mockResolvedValue({ id: SHOP_ID });
    mockPrisma.category.findUniqueOrThrow.mockResolvedValue({ id: CATEGORY_ID });
    mockPrisma.product.create.mockResolvedValue({
      id: PRODUCT_ID,
      shopId: SHOP_ID,
      name: "Wireless Mouse",
    });

    const res = await request(app)
      .post("/api/v1/products/create")
      .set("Authorization", vendorToken)
      .field(
        "data",
        JSON.stringify({
          categoryId: CATEGORY_ID,
          name: "Wireless Mouse",
          description: "Ergonomic wireless mouse",
          price: 25,
          stock: 10,
          discount: 5,
        })
      );

    expect(res.status).toBe(200);
    expect(res.body.data.shopId).toBe(SHOP_ID);
  });

  it("rejects invalid POST /products/create payload with 400", async () => {
    const res = await request(app)
      .post("/api/v1/products/create")
      .set("Authorization", vendorToken)
      .field("data", JSON.stringify({ name: "Hi" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
  });

  it("rejects invalid PATCH /products/:id payload with 400", async () => {
    const res = await request(app)
      .patch(`/api/v1/products/${PRODUCT_ID}`)
      .set("Authorization", vendorToken)
      .field("data", JSON.stringify({ price: "not-a-number" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
  });

  it("rejects incomplete POST /shops/create payload with 400", async () => {
    const res = await request(app)
      .post("/api/v1/shops/create")
      .set("Authorization", vendorToken)
      .field("data", JSON.stringify({ name: "A" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
  });

  it("allows valid POST /shops/create payload", async () => {
    mockPrisma.vendor.findUniqueOrThrow.mockResolvedValue({ id: "v1" });
    mockPrisma.shop.findUnique.mockResolvedValue(null);
    mockPrisma.shop.create.mockResolvedValue({ id: SHOP_ID, name: "Tech Hub" });

    const res = await request(app)
      .post("/api/v1/shops/create")
      .set("Authorization", vendorToken)
      .field(
        "data",
        JSON.stringify({
          name: "Tech Hub",
          description: "All things electronics",
          phoneNumber: "01700000000",
          shopAddress: "Dhaka, BD",
        })
      );

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Tech Hub");
  });

  it("rejects invalid PATCH /shops/:id payload with 400", async () => {
    const res = await request(app)
      .patch(`/api/v1/shops/${SHOP_ID}`)
      .set("Authorization", vendorToken)
      .field("data", JSON.stringify({ name: "X" }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Validation error");
  });
});
