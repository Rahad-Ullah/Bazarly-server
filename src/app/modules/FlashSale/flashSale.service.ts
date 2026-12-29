import { Prisma, ProductStatus, UserRole } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import prisma from "../../shared/prisma";
import ApiError from "../../errors/ApiError";
import { TAuthUser } from "../../interface/common";
import { IPaginationOptions } from "../../interface/pagination";
import { calculatePagination } from "../../utils/pagination";
import { IFlashSaleFilterRequest } from "./flashSale.interface";
import { flashSaleSearchableFields } from "./flashSale.constant";

const assertFlashSaleAccess = (user: TAuthUser, vendorEmail: string) => {
  const isAdmin =
    user?.role === UserRole.ADMIN || user?.role === UserRole.SUPER_ADMIN;
  const isOwnerVendor =
    user?.role === UserRole.VENDOR && vendorEmail === user?.email;

  if (!isAdmin && !isOwnerVendor) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to manage this flash sale"
    );
  }
};

const parseAndValidateDates = (
  startInput: Date | string,
  endInput: Date | string,
  requireFutureEnd: boolean
) => {
  const startTime = new Date(startInput);
  const endTime = new Date(endInput);

  if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "Start time and end time must be valid dates"
    );
  }
  if (requireFutureEnd && endTime <= new Date()) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "Flash sale end time must be in the future"
    );
  }
  if (startTime >= endTime) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "Start time must be before end time"
    );
  }

  return { startTime, endTime };
};

// ********--- create flash sale ---********
const createFlashSaleIntoDB = async (
  user: TAuthUser,
  payload: {
    productId: string;
    title: string;
    discountPercent: number;
    startTime: string | Date;
    endTime: string | Date;
  }
) => {
  const productData = await prisma.product.findUnique({
    where: {
      id: payload.productId,
      isDeleted: false,
      status: ProductStatus.ACTIVE,
    },
    include: {
      shop: {
        include: {
          vendor: true,
        },
      },
    },
  });
  if (!productData) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Product not found");
  }

  assertFlashSaleAccess(user, productData.shop.vendor.email);

  const { startTime, endTime } = parseAndValidateDates(
    payload.startTime,
    payload.endTime,
    true
  );

  // prevent overlapping flash sales on the same product
  const overlapping = await prisma.flashSale.findFirst({
    where: {
      productId: productData.id,
      isDeleted: false,
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
  });
  if (overlapping) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      "An overlapping flash sale already exists for this product"
    );
  }

  const result = await prisma.flashSale.create({
    data: {
      productId: productData.id,
      title: payload.title,
      discountPercent: payload.discountPercent,
      startTime,
      endTime,
    },
    include: {
      product: true,
    },
  });

  return result;
};

// ********--- get all flash sales ---********
const getAllFlashSalesFromDB = async (
  params: IFlashSaleFilterRequest,
  options: IPaginationOptions
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options);
  const { searchTerm, activeOnly, ...filterData } = params;

  const conditions: Prisma.FlashSaleWhereInput[] = [];

  if (searchTerm) {
    conditions.push({
      OR: flashSaleSearchableFields.map((field) => ({
        [field]: {
          contains: searchTerm,
          mode: "insensitive",
        },
      })),
    });
  }

  if (Object.keys(filterData).length > 0) {
    conditions.push({
      AND: Object.keys(filterData).map((key) => ({
        [key]: {
          equals: (filterData as any)[key],
        },
      })),
    });
  }

  if (activeOnly === "true") {
    const now = new Date();
    conditions.push({
      startTime: { lte: now },
      endTime: { gte: now },
    });
  }

  conditions.push({ isDeleted: false });

  const where: Prisma.FlashSaleWhereInput = { AND: conditions };

  const [data, total] = await Promise.all([
    prisma.flashSale.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: {
        product: {
          include: {
            category: true,
            shop: true,
          },
        },
      },
    }),
    prisma.flashSale.count({ where }),
  ]);

  return {
    meta: { page, limit, total },
    data,
  };
};

// ********--- get single flash sale ---********
const getSingleFlashSaleFromDB = async (id: string) => {
  const result = await prisma.flashSale.findUnique({
    where: {
      id,
      isDeleted: false,
    },
    include: {
      product: {
        include: {
          category: true,
          shop: true,
        },
      },
    },
  });

  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Flash sale not found");
  }

  return result;
};

// ********--- update flash sale ---********
const updateFlashSaleIntoDB = async (
  user: TAuthUser,
  id: string,
  payload: {
    title?: string;
    discountPercent?: number;
    startTime?: string | Date;
    endTime?: string | Date;
  }
) => {
  const existing = await prisma.flashSale.findUnique({
    where: {
      id,
      isDeleted: false,
    },
    include: {
      product: {
        include: {
          shop: {
            include: {
              vendor: true,
            },
          },
        },
      },
    },
  });
  if (!existing) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Flash sale not found");
  }

  assertFlashSaleAccess(user, existing.product.shop.vendor.email);

  const { startTime, endTime } = parseAndValidateDates(
    payload.startTime ?? existing.startTime,
    payload.endTime ?? existing.endTime,
    payload.endTime !== undefined
  );

  const overlapping = await prisma.flashSale.findFirst({
    where: {
      id: { not: existing.id },
      productId: existing.productId,
      isDeleted: false,
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
  });
  if (overlapping) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      "An overlapping flash sale already exists for this product"
    );
  }

  const updateData: Prisma.FlashSaleUpdateInput = {};
  if (payload.title !== undefined) updateData.title = payload.title;
  if (payload.discountPercent !== undefined) {
    updateData.discountPercent = payload.discountPercent;
  }
  if (payload.startTime !== undefined) updateData.startTime = startTime;
  if (payload.endTime !== undefined) updateData.endTime = endTime;

  const result = await prisma.flashSale.update({
    where: { id: existing.id },
    data: updateData,
    include: { product: true },
  });

  return result;
};

// ********--- delete flash sale (soft delete) ---********
const deleteFlashSaleFromDB = async (user: TAuthUser, id: string) => {
  const existing = await prisma.flashSale.findUnique({
    where: {
      id,
      isDeleted: false,
    },
    include: {
      product: {
        include: {
          shop: {
            include: {
              vendor: true,
            },
          },
        },
      },
    },
  });
  if (!existing) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Flash sale not found");
  }

  assertFlashSaleAccess(user, existing.product.shop.vendor.email);

  const result = await prisma.flashSale.update({
    where: { id: existing.id },
    data: { isDeleted: true },
  });

  return result;
};

export const FlashSaleServices = {
  createFlashSaleIntoDB,
  getAllFlashSalesFromDB,
  getSingleFlashSaleFromDB,
  updateFlashSaleIntoDB,
  deleteFlashSaleFromDB,
};
