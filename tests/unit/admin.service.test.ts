import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    admin: { delete: vi.fn(), update: vi.fn() },
    user: { delete: vi.fn(), update: vi.fn() },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      admin: {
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

import { AdminServices } from "../../src/app/modules/Admin/admin.service";

describe("AdminServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("returns paginated admins", async () => {
    mockPrisma.admin.findMany.mockResolvedValue([{ id: "a1" }]);
    mockPrisma.admin.count.mockResolvedValue(1);

    const res = await AdminServices.getAllAdminsFromDB(
      { searchTerm: "alice" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
    expect(res.data).toEqual([{ id: "a1" }]);
  });

  it("gets single admin by email", async () => {
    mockPrisma.admin.findUnique.mockResolvedValue({
      id: "a1",
      email: "a@example.com",
    });

    const res = await AdminServices.getSingleAdminFromDB("a@example.com");
    expect(res?.email).toBe("a@example.com");
  });

  it("rejects update/delete/softDelete when admin does not exist", async () => {
    mockPrisma.admin.findUnique.mockResolvedValue(null);

    await expect(
      AdminServices.updateAdminIntoDB("missing", { name: "X" })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(AdminServices.deleteAdminFromDB("missing")).rejects.toMatchObject(
      { statusCode: 400 }
    );
    await expect(
      AdminServices.softDeleteAdminFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("hard deletes admin and linked user in a transaction", async () => {
    mockPrisma.admin.findUnique.mockResolvedValue({ id: "a1" });
    mockTx.admin.delete.mockResolvedValue({ id: "a1", email: "a@example.com" });

    await AdminServices.deleteAdminFromDB("a1");

    expect(mockTx.admin.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
    expect(mockTx.user.delete).toHaveBeenCalledWith({
      where: { email: "a@example.com" },
    });
  });

  it("soft deletes admin and marks linked user DELETED", async () => {
    mockPrisma.admin.findUnique.mockResolvedValue({ id: "a1" });
    mockTx.admin.update.mockResolvedValue({
      id: "a1",
      email: "a@example.com",
      isDeleted: true,
    });

    await AdminServices.softDeleteAdminFromDB("a1");

    expect(mockTx.admin.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { isDeleted: true },
    });
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { email: "a@example.com" },
      data: { status: "DELETED" },
    });
  });
});
