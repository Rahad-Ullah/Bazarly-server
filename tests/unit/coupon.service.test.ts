import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Coupon } from "@prisma/client";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    customerCoupon: {
      count: vi.fn(),
      create: vi.fn(),
    },
    coupon: {
      updateMany: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      coupon: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      customer: {
        findUniqueOrThrow: vi.fn(),
      },
      $transaction: vi.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    },
  };
});

vi.mock("../../src/app/shared/prisma", () => ({
  default: mockPrisma,
}));

import { CouponServices } from "../../src/app/modules/Coupon/coupon.service";

const futureDate = (daysAhead: number) =>
  new Date(Date.now() + daysAhead * 86_400_000);
const pastDate = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000);

describe("CouponServices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  describe("createCouponIntoDB", () => {
    it("rejects duplicate coupon code with 409", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue({ id: "c1" });

      await expect(
        CouponServices.createCouponIntoDB({
          code: "SAVE10",
          startTime: futureDate(1),
          endTime: futureDate(5),
        } as Coupon)
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it("rejects expired endTime with clear future-date error message", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue(null);

      await expect(
        CouponServices.createCouponIntoDB({
          code: "OLD",
          startTime: pastDate(5),
          endTime: pastDate(1),
        } as Coupon)
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "Coupon end time must be in the future",
      });
    });

    it("rejects startTime >= endTime", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue(null);
      const same = futureDate(2);

      await expect(
        CouponServices.createCouponIntoDB({
          code: "BADRANGE",
          startTime: same,
          endTime: same,
        } as Coupon)
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "Start time must be before end time",
      });
    });

    it("creates valid future coupon", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue(null);
      mockPrisma.coupon.create.mockResolvedValue({ id: "c1", code: "NEW20" });

      const result = await CouponServices.createCouponIntoDB({
        code: "NEW20",
        discountAmount: 20,
        usageLimit: 1,
        startTime: futureDate(1),
        endTime: futureDate(10),
      } as Coupon);

      expect(result).toEqual({ id: "c1", code: "NEW20" });
    });
  });

  describe("updateCouponIntoDB", () => {
    it("merges existing dates when updating non-date fields", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue({
        id: "c1",
        startTime: futureDate(1),
        endTime: futureDate(10),
      });
      mockPrisma.coupon.update.mockResolvedValue({ id: "c1", code: "UPDATED" });

      const result = await CouponServices.updateCouponIntoDB("c1", {
        code: "UPDATED",
      });

      expect(result).toEqual({ id: "c1", code: "UPDATED" });
      expect(mockPrisma.coupon.update).toHaveBeenCalledTimes(1);
    });

    it("rejects when merged startTime is after endTime", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue({
        id: "c1",
        startTime: futureDate(1),
        endTime: futureDate(5),
      });

      await expect(
        CouponServices.updateCouponIntoDB("c1", { startTime: futureDate(10) })
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });

  describe("applyCouponIntoDB", () => {
    const authUser = {
      email: "buyer@example.com",
      role: "CUSTOMER" as const,
      status: "ACTIVE" as const,
    };

    it("rejects inactive, deleted, or expired coupons", async () => {
      mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "cust1" });
      mockPrisma.coupon.findFirst.mockResolvedValue(null);

      await expect(
        CouponServices.applyCouponIntoDB(authUser, { code: "EXPIRED" })
      ).rejects.toMatchObject({ statusCode: 400 });

      expect(mockPrisma.coupon.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({
          code: "EXPIRED",
          isDeleted: false,
          startTime: { lte: expect.any(Date) },
          endTime: { gte: expect.any(Date) },
        }),
      });
    });

    it("enforces per-customer usageLimit inside transaction", async () => {
      mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "cust1" });
      mockPrisma.coupon.findFirst.mockResolvedValue({
        id: "c1",
        usageLimit: 1,
        totalUsageLimit: null,
      });
      mockTx.customerCoupon.count.mockResolvedValue(1);

      await expect(
        CouponServices.applyCouponIntoDB(authUser, { code: "ONCE" })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mockTx.coupon.update).not.toHaveBeenCalled();
    });

    it("enforces global totalUsageLimit atomically", async () => {
      mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "cust1" });
      mockPrisma.coupon.findFirst.mockResolvedValue({
        id: "c1",
        usageLimit: 2,
        totalUsageLimit: 100,
      });
      mockTx.customerCoupon.count.mockResolvedValue(0);
      mockTx.coupon.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        CouponServices.applyCouponIntoDB(authUser, { code: "LIMITED" })
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "Coupon usage limit has been reached",
      });
      expect(mockTx.customerCoupon.create).not.toHaveBeenCalled();
    });

    it("atomically increments usedCount and records CustomerCoupon", async () => {
      mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({ id: "cust1" });
      mockPrisma.coupon.findFirst.mockResolvedValue({
        id: "c1",
        usageLimit: 2,
        totalUsageLimit: 100,
      });
      mockTx.customerCoupon.count.mockResolvedValue(0);
      mockTx.coupon.updateMany.mockResolvedValue({ count: 1 });
      mockTx.coupon.findUnique.mockResolvedValue({ id: "c1", usedCount: 5 });

      const result = await CouponServices.applyCouponIntoDB(authUser, {
        code: "VALID",
      });

      expect(result).toEqual({ id: "c1", usedCount: 5 });
      expect(mockTx.coupon.updateMany).toHaveBeenCalledWith({
        where: { id: "c1", isDeleted: false, usedCount: { lt: 100 } },
        data: { usedCount: { increment: 1 } },
      });
      expect(mockTx.customerCoupon.create).toHaveBeenCalledWith({
        data: { customerId: "cust1", couponId: "c1" },
      });
    });
  });
});
