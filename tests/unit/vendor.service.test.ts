import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    vendor: { delete: vi.fn(), update: vi.fn() },
    user: { delete: vi.fn(), update: vi.fn() },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      vendor: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    },
  };
});

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { VendorServices } from "../../src/app/modules/Vendor/vendor.service";

describe("VendorServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("returns paginated vendors", async () => {
    mockPrisma.vendor.findMany.mockResolvedValue([{ id: "v1" }]);
    mockPrisma.vendor.count.mockResolvedValue(1);

    const res = await VendorServices.getAllVendorsFromDB(
      { searchTerm: "shop" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
  });

  it("rejects missing vendor on update/delete/softDelete", async () => {
    mockPrisma.vendor.findUnique.mockResolvedValue(null);

    await expect(
      VendorServices.updateVendorIntoDB("missing", { name: "X" })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      VendorServices.deleteVendorFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      VendorServices.softDeleteVendorFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("hard deletes vendor and linked user in a transaction", async () => {
    mockPrisma.vendor.findUnique.mockResolvedValue({ id: "v1" });
    mockTx.vendor.delete.mockResolvedValue({
      id: "v1",
      email: "v@example.com",
    });

    await VendorServices.deleteVendorFromDB("v1");

    expect(mockTx.vendor.delete).toHaveBeenCalledWith({ where: { id: "v1" } });
    expect(mockTx.user.delete).toHaveBeenCalledWith({
      where: { email: "v@example.com" },
    });
  });

  it("soft deletes vendor and marks linked user DELETED", async () => {
    mockPrisma.vendor.findUnique.mockResolvedValue({ id: "v1" });
    mockTx.vendor.update.mockResolvedValue({
      id: "v1",
      email: "v@example.com",
      isDeleted: true,
    });

    await VendorServices.softDeleteVendorFromDB("v1");

    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { email: "v@example.com" },
      data: { status: "DELETED" },
    });
  });
});
