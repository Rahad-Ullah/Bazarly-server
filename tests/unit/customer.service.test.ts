import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    customer: { delete: vi.fn(), update: vi.fn() },
    user: { delete: vi.fn(), update: vi.fn() },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      customer: {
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

import { CustomerServices } from "../../src/app/modules/Customer/customer.service";

describe("CustomerServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("returns paginated customers", async () => {
    mockPrisma.customer.findMany.mockResolvedValue([{ id: "c1" }]);
    mockPrisma.customer.count.mockResolvedValue(1);

    const res = await CustomerServices.getAllCustomersFromDB(
      { searchTerm: "bob" },
      { page: 1, limit: 10 }
    );

    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
  });

  it("rejects missing customer on update/delete/softDelete", async () => {
    mockPrisma.customer.findUnique.mockResolvedValue(null);

    await expect(
      CustomerServices.updateCustomerIntoDB("missing", { name: "X" })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      CustomerServices.deleteCustomerFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      CustomerServices.softDeleteCustomerFromDB("missing")
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("hard deletes customer and linked user in a transaction", async () => {
    mockPrisma.customer.findUnique.mockResolvedValue({ id: "c1" });
    mockTx.customer.delete.mockResolvedValue({
      id: "c1",
      email: "c@example.com",
    });

    await CustomerServices.deleteCustomerFromDB("c1");

    expect(mockTx.customer.delete).toHaveBeenCalledWith({
      where: { id: "c1" },
    });
    expect(mockTx.user.delete).toHaveBeenCalledWith({
      where: { email: "c@example.com" },
    });
  });

  it("soft deletes customer and marks linked user DELETED", async () => {
    mockPrisma.customer.findUnique.mockResolvedValue({ id: "c1" });
    mockTx.customer.update.mockResolvedValue({
      id: "c1",
      email: "c@example.com",
      isDeleted: true,
    });

    await CustomerServices.softDeleteCustomerFromDB("c1");

    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { email: "c@example.com" },
      data: { status: "DELETED" },
    });
  });
});
