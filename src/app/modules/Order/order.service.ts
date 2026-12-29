import {
  Order,
  OrderItem,
  OrderPaymentStatus,
  OrderStatus,
  Prisma,
  ProductStatus,
  UserRole,
} from "@prisma/client";
import { TAuthUser } from "../../interface/common";
import prisma from "../../shared/prisma";
import ApiError from "../../errors/ApiError";
import { StatusCodes } from "http-status-codes";
import { IOrderFilterRequest } from "./order.interface";
import { IPaginationOptions } from "../../interface/pagination";
import { calculatePagination } from "../../utils/pagination";
import { orderSearchableFields } from "./order.constant";

// ********--- create order ---********
const createOrderIntoDB = async (
  user: TAuthUser,
  orderData: Order,
  products: OrderItem[]
) => {
  if (!products || products.length === 0) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "Order must contain at least one product"
    );
  }

  // check if user is valid
  const customerData = await prisma.customer.findFirstOrThrow({
    where: {
      user: {
        email: user?.email,
      },
    },
  });

  // check if shop is valid and active
  const shopData = await prisma.shop.findFirst({
    where: {
      id: orderData.shopId,
      isDeleted: false,
      status: "ACTIVE",
    },
  });
  if (!shopData) {
    throw new ApiError(StatusCodes.FORBIDDEN, "Shop does not exist");
  }

  // validate quantities and aggregate duplicate productIds
  const quantityByProductId = new Map<string, number>();
  for (const item of products) {
    if (!Number.isInteger(item?.quantity) || item.quantity <= 0) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        "Product quantity must be a positive integer"
      );
    }
    quantityByProductId.set(
      item.productId,
      (quantityByProductId.get(item.productId) ?? 0) + item.quantity
    );
  }

  const productIds = Array.from(quantityByProductId.keys());

  const result = await prisma.$transaction(async (tx) => {
    const dbProducts = await tx.product.findMany({
      where: {
        id: { in: productIds },
        isDeleted: false,
        status: ProductStatus.ACTIVE,
      },
    });

    if (dbProducts.length !== productIds.length) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        "One or more products were not found or are unavailable"
      );
    }

    let computedTotal = 0;
    const orderItemsData: {
      productId: string;
      quantity: number;
      price: number;
      discount: number;
    }[] = [];

    for (const product of dbProducts) {
      if (product.shopId !== shopData.id) {
        throw new ApiError(
          StatusCodes.BAD_REQUEST,
          `Product ${product.name} does not belong to this shop`
        );
      }

      const quantity = quantityByProductId.get(product.id)!;

      // atomically decrement stock only if sufficient quantity remains
      const decremented = await tx.product.updateMany({
        where: {
          id: product.id,
          shopId: shopData.id,
          isDeleted: false,
          status: ProductStatus.ACTIVE,
          stock: { gte: quantity },
        },
        data: {
          stock: { decrement: quantity },
        },
      });

      if (decremented.count === 0) {
        throw new ApiError(
          StatusCodes.BAD_REQUEST,
          `Insufficient stock for product ${product.name}`
        );
      }

      // Product.discount is a percentage off (0-100)
      const discountPercent = Math.min(Math.max(product.discount || 0, 0), 100);
      const discountedUnitPrice = product.price * (1 - discountPercent / 100);
      computedTotal += discountedUnitPrice * quantity;

      orderItemsData.push({
        productId: product.id,
        quantity,
        price: product.price,
        discount: discountPercent,
      });
    }

    const totalAmount = Math.round(computedTotal * 100) / 100;

    // create order using only server-derived totals and safe fields
    const orderCreatedData = await tx.order.create({
      data: {
        customerId: customerData.id,
        shopId: shopData.id,
        paymentType: orderData.paymentType,
        totalAmount,
      },
    });

    // create order items linked to the order
    await tx.orderItem.createMany({
      data: orderItemsData.map((item) => ({
        ...item,
        orderId: orderCreatedData.id,
      })),
    });

    return orderCreatedData;
  });

  return result;
};

// ********--- change order status ---********
const changeOrderStatusIntoDB = async (
  user: TAuthUser,
  id: string,
  payload: { status: OrderStatus }
) => {
  // check if the order is valid and belongs to the authenticated vendor's shop
  const orderData = await prisma.order.findUnique({
    where: {
      id,
    },
    include: {
      shop: {
        include: {
          vendor: true,
        },
      },
    },
  });
  if (!orderData) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Order does not exist");
  }
  if (orderData.shop.vendor.email !== user?.email) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to update this order"
    );
  }

  const result = await prisma.order.update({
    where: {
      id,
    },
    data: payload,
  });

  return result;
};

// ********--- change payment status ---********
const changePaymentStatusIntoDB = async (
  user: TAuthUser,
  id: string,
  payload: { paymentStatus: OrderPaymentStatus }
) => {
  // check if the order is valid and belongs to the authenticated vendor's shop
  const orderData = await prisma.order.findUnique({
    where: {
      id,
    },
    include: {
      shop: {
        include: {
          vendor: true,
        },
      },
    },
  });
  if (!orderData) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Order does not exist");
  }
  if (orderData.shop.vendor.email !== user?.email) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to update this order"
    );
  }

  const result = await prisma.order.update({
    where: {
      id,
    },
    data: payload,
  });

  return result;
};

// ********--- get single order ---********
const getSingleOrderFromDB = async (user: TAuthUser, id: string) => {
  const result = await prisma.order.findUnique({
    where: {
      id,
    },
    include: {
      orderItem: true,
      customer: true,
      shop: {
        include: {
          vendor: true,
        },
      },
    },
  });

  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Order does not exist");
  }

  const isAdmin =
    user?.role === UserRole.ADMIN || user?.role === UserRole.SUPER_ADMIN;
  const isOwnerCustomer =
    user?.role === UserRole.CUSTOMER && result.customer.email === user?.email;
  const isOwnerVendor =
    user?.role === UserRole.VENDOR && result.shop.vendor.email === user?.email;

  if (!isAdmin && !isOwnerCustomer && !isOwnerVendor) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to view this order"
    );
  }

  return result;
};

// ********--- get single order ---********
const getProductOrderFromDB = async (user: TAuthUser, id: string) => {
  // check the customer
  const customerData = await prisma.customer.findUnique({
    where: {
      email: user?.email,
    },
  });

  const productData = await prisma.product.findUnique({
    where: {
      id,
      isDeleted: false,
      status: ProductStatus.ACTIVE,
    },
  });
  if (!productData) {
    throw new ApiError(StatusCodes.BAD_REQUEST, "Product does not exits");
  }

  const result = await prisma.order.findMany({
    where: {
      customerId: customerData?.id,
      orderItem: {
        some: {
          productId: productData.id,
        },
      },
      paymentStatus: OrderPaymentStatus.PAID,
    },
  });

  return result;
};

// ********--- get my orders ---********
const getMyOrdersFromDB = async (
  user: TAuthUser,
  options: IPaginationOptions
) => {
  // format params and options information
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options);

  const conditions: Prisma.OrderWhereInput[] = [];

  conditions.push({
    customer: {
      email: user?.email,
    },
  });

  // execute query
  const result = await prisma.order.findMany({
    where: { AND: conditions } as Prisma.OrderWhereInput,
    skip,
    take: limit,
    orderBy: {
      [sortBy]: sortOrder,
    },
    include: {
      orderItem: {
        include: {
          product: true,
        },
      },
    },
  });

  // count total
  const total = await prisma.order.count({
    where: { AND: conditions } as Prisma.OrderWhereInput,
  });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

// *********--- retrieve all products ---*********
const getShopOrdersFromDB = async (
  user: TAuthUser,
  params: IOrderFilterRequest,
  options: IPaginationOptions
) => {
  // format params and options information
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options);
  const { searchTerm, ...filterData } = params;

  const conditions: Prisma.OrderWhereInput[] = [];

  // filter if search term specified
  if (searchTerm) {
    conditions.push({
      customer: {
        OR: orderSearchableFields.map((value) => ({
          [value]: {
            contains: searchTerm,
            mode: "insensitive",
          },
        })),
      },
    });
  }
  // filter if filter data specified
  if (Object.keys(filterData).length > 0) {
    conditions.push({
      AND: Object.keys(filterData).map((key) => ({
        [key]: {
          equals: (filterData as any)[key],
        },
      })),
    });
  }

  // filter by shop
  conditions.push({
    shop: {
      vendor: {
        email: user?.email,
      },
    },
  });

  // execute query
  const result = await prisma.order.findMany({
    where: { AND: conditions } as Prisma.OrderWhereInput,
    skip,
    take: limit,
    orderBy: {
      [sortBy]: sortOrder,
    },
    include: {
      orderItem: true,
    },
  });

  // count total
  const total = await prisma.order.count({
    where: { AND: conditions } as Prisma.OrderWhereInput,
  });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

// *********--- retrieve all products ---*********
const getAllOrdersFromDB = async (
  params: IOrderFilterRequest,
  options: IPaginationOptions
) => {
  // format params and options information
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options);
  const { searchTerm, shop, ...filterData } = params;

  const conditions: Prisma.OrderWhereInput[] = [];

  // filter if search term specified
  if (searchTerm) {
    conditions.push({
      customer: {
        OR: orderSearchableFields.map((value) => ({
          [value]: {
            contains: searchTerm,
            mode: "insensitive",
          },
        })),
      },
    });
  }
  // filter if filter data specified
  if (Object.keys(filterData).length > 0) {
    conditions.push({
      AND: Object.keys(filterData).map((key) => ({
        [key]: {
          equals: (filterData as any)[key],
        },
      })),
    });
  }

  // filter if shop specified
  if (shop) {
    conditions.push({
      shop: {
        name: {
          contains: shop,
          mode: "insensitive",
        },
      },
    });
  }

  // execute query
  const result = await prisma.order.findMany({
    where: { AND: conditions } as Prisma.OrderWhereInput,
    skip,
    take: limit,
    orderBy: {
      [sortBy]: sortOrder,
    },
    include: {
      orderItem: true,
    },
  });

  // count total
  const total = await prisma.order.count({
    where: { AND: conditions } as Prisma.OrderWhereInput,
  });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

export const OrderServices = {
  createOrderIntoDB,
  changeOrderStatusIntoDB,
  changePaymentStatusIntoDB,
  getSingleOrderFromDB,
  getProductOrderFromDB,
  getMyOrdersFromDB,
  getShopOrdersFromDB,
  getAllOrdersFromDB,
};
