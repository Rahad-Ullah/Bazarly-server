import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request } from "express";

const { mockTx, mockPrisma, mockUploadToCloudinary, mockSendVerificationEmail } =
  vi.hoisted(() => {
    const tx = {
      user: { create: vi.fn() },
      admin: { create: vi.fn() },
      vendor: { create: vi.fn() },
      customer: { create: vi.fn() },
    };
    return {
      mockTx: tx,
      mockUploadToCloudinary: vi.fn(),
      mockSendVerificationEmail: vi.fn().mockResolvedValue(undefined),
      mockPrisma: {
        user: {
          findUnique: vi.fn(),
          findUniqueOrThrow: vi.fn(),
          update: vi.fn(),
        },
        admin: { findUnique: vi.fn(), update: vi.fn() },
        vendor: { findUnique: vi.fn(), update: vi.fn() },
        customer: { findUnique: vi.fn(), update: vi.fn() },
        $transaction: vi.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
      },
    };
  });

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));
vi.mock("../../src/app/utils/fileUploader", () => ({
  fileUploader: { uploadToCloudinary: mockUploadToCloudinary },
}));
vi.mock("../../src/app/utils/sendVerificationEmail", () => ({
  sendVerificationEmail: mockSendVerificationEmail,
}));

import { UserServices } from "../../src/app/modules/User/user.service";

describe("UserServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("rejects duplicate admin creation with 409", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1" });

    await expect(
      UserServices.createAdminIntoDB({
        password: "password123",
        data: {
          name: "Admin",
          email: "admin@example.com",
          phoneNumber: "01700000000",
        },
      })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("creates user + admin inside a transaction with hashed password", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockTx.admin.create.mockResolvedValue({ id: "a1", email: "a@example.com" });

    const res = await UserServices.createAdminIntoDB({
      password: "password123",
      role: "SUPER_ADMIN",
      data: {
        name: "Super",
        email: "a@example.com",
        phoneNumber: "01700000000",
      },
    });

    expect(res).toEqual({ id: "a1", email: "a@example.com" });
    const createdUser = mockTx.user.create.mock.calls[0][0].data;
    expect(createdUser.role).toBe("SUPER_ADMIN");
    expect(createdUser.isEmailVerified).toBe(true);
    expect(createdUser.password).not.toBe("password123");
    expect(mockSendVerificationEmail).not.toHaveBeenCalled();
  });

  it("creates vendor and customer via transaction and sends verification emails", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockTx.user.create
      .mockResolvedValueOnce({ id: "u-v1", email: "v@example.com" })
      .mockResolvedValueOnce({ id: "u-c1", email: "c@example.com" });
    mockTx.vendor.create.mockResolvedValue({ id: "v1" });
    mockTx.customer.create.mockResolvedValue({ id: "c1" });

    await UserServices.createVendorIntoDB({
      body: {
        password: "password123",
        data: {
          name: "Vendor",
          email: "v@example.com",
          phoneNumber: "01700000000",
        },
      },
    } as Request);

    await UserServices.createCustomerIntoDB({
      body: {
        password: "password123",
        data: {
          name: "Customer",
          email: "c@example.com",
          phoneNumber: "01700000000",
        },
      },
    } as Request);

    expect(mockTx.user.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          role: "VENDOR",
          isEmailVerified: false,
        }),
      })
    );
    expect(mockTx.user.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          role: "CUSTOMER",
          isEmailVerified: false,
        }),
      })
    );
    expect(mockSendVerificationEmail).toHaveBeenCalledTimes(2);
    expect(mockSendVerificationEmail).toHaveBeenNthCalledWith(1, {
      id: "u-v1",
      email: "v@example.com",
    });
    expect(mockSendVerificationEmail).toHaveBeenNthCalledWith(2, {
      id: "u-c1",
      email: "c@example.com",
    });
  });

  it("rejects changeUserStatus for missing user", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(
      UserServices.changeUserStatusIntoDB("missing", { status: "BLOCKED" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns merged role-specific profile in getMyProfileFromDB", async () => {
    mockPrisma.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      email: "c@example.com",
      needPasswordChange: false,
      role: "CUSTOMER",
      status: "ACTIVE",
    });
    mockPrisma.customer.findUnique.mockResolvedValue({
      name: "Alice",
      address: "Dhaka",
    });

    const profile = await UserServices.getMyProfileFromDB({
      email: "c@example.com",
      role: "CUSTOMER",
      status: "ACTIVE",
    });

    expect(profile).toMatchObject({
      email: "c@example.com",
      name: "Alice",
      address: "Dhaka",
    });
  });

  it("uploads profile photo and updates vendor profile", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "v@example.com",
      role: "VENDOR",
      status: "ACTIVE",
    });
    mockUploadToCloudinary.mockResolvedValue({
      secure_url: "https://cdn.example.com/p.png",
    });
    mockPrisma.vendor.update.mockResolvedValue({
      email: "v@example.com",
      profilePhoto: "https://cdn.example.com/p.png",
    });

    const req = {
      body: { name: "Updated Vendor" },
      file: { originalname: "p.png", buffer: Buffer.from("img") },
    } as unknown as Request;

    const updated = await UserServices.updateMyProfile(
      { email: "v@example.com", role: "VENDOR", status: "ACTIVE" },
      req
    );

    expect(mockUploadToCloudinary).toHaveBeenCalledTimes(1);
    expect(mockPrisma.vendor.update).toHaveBeenCalledWith({
      where: { email: "v@example.com" },
      data: {
        name: "Updated Vendor",
        profilePhoto: "https://cdn.example.com/p.png",
      },
    });
    expect(updated?.profilePhoto).toBe("https://cdn.example.com/p.png");
  });
});
