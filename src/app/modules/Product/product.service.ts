import { Prisma, Product } from "@prisma/client";
import prisma from "../../shared/prisma";
import { TAuthUser } from "../../interface/common";
import ApiError from "../../errors/ApiError";
import { StatusCodes } from "http-status-codes";
import { Request } from "express";
import { IUploadedFile } from "../../interface/file";
import { fileUploader } from "../../utils/fileUploader";
import { calculatePagination } from "../../utils/pagination";
import { productSearchableFields } from "./product.constant";
import { IProductFilterRequest } from "./product.interface";
import { IPaginationOptions } from "../../interface/pagination";

// **********--- create product ---*********
const createProductIntoDB = async (user: TAuthUser, req: Request) => {
  // check if the shopId is valid
  const shopData = await prisma.shop.findFirst({
    where: {
      vendor: {
        email: user?.email,
      },
      isDeleted: false,
      status: "ACTIVE",
    },
  });
  if (!shopData) {
    throw new ApiError(StatusCodes.BAD_REQUEST, "Shop not found");
  }

  // set shopId to body data
  req.body.shopId = shopData.id;

  // check if the categoryId is valid
  await prisma.category.findUniqueOrThrow({
    where: {
      id: req.body.categoryId,
    },
  });

  // upload photo to cloudinary
  const file = req.file as IUploadedFile;
  if (file) {
    const uploadedFile = await fileUploader.uploadToCloudinary(file);
    req.body.image = uploadedFile?.secure_url;
  }

  // set status as ACTIVE
  req.body.status = "ACTIVE";

  // create product
  const result = await prisma.product.create({
    data: req.body,
  });

  return result;
};

// **********--- duplicate product ---*********
const duplicateProductIntoDB = async (user: TAuthUser, payload: Product) => {
  const shopData = await prisma.shop.findFirst({
    where: {
      vendor: {
        email: user?.email,
      },
      isDeleted: false,
      status: "ACTIVE",
    },
  });
  if (!shopData) {
    throw new ApiError(StatusCodes.BAD_REQUEST, "Shop not found");
  }

  const { id, shopId, createdAt, updatedAt, isDeleted, ...productData } =
    payload;

  // create product scoped to the authenticated vendor's shop
  const result = await prisma.product.create({
    data: {
      ...productData,
      shopId: shopData.id,
    },
  });

  return result;
};

// **********--- update product ---*********
const updateProductIntoDB = async (user: TAuthUser, req: Request) => {
  // check if the product exists and belongs to the authenticated vendor's shop
  const productData = await prisma.product.findUnique({
    where: {
      id: req.params.id,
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
    throw new ApiError(StatusCodes.NOT_FOUND, "Product does not exist");
  }
  if (productData.shop.vendor.email !== user?.email) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to update this product"
    );
  }

  // check if the categoryId is valid when provided
  if (req.body.categoryId) {
    const category = await prisma.category.findUnique({
      where: {
        id: req.body.categoryId,
      },
    });
    if (!category) {
      throw new ApiError(StatusCodes.BAD_REQUEST, "Category does not exist");
    }
  }

  // upload photo to cloudinary
  const file = req.file as IUploadedFile;
  if (file) {
    const uploadedFile = await fileUploader.uploadToCloudinary(file);
    req.body.image = uploadedFile?.secure_url;
  }

  // strip immutable/ownership fields before updating
  const { id, shopId, createdAt, updatedAt, isDeleted, ...updateData } =
    req.body;

  // update product
  const result = await prisma.product.update({
    where: {
      id: productData.id,
    },
    data: updateData,
  });

  return result;
};

// **********--- get single product ---*********
const getSingleProductFromDB = async (id: string) => {
  const result = await prisma.product.findUnique({
    where: {
      id,
    },
    include: {
      category: true,
      shop: true,
      _count: true,
      review: {
        include: {
          customer: true,
        },
      },
    },
  });

  return result;
};

// *********--- retrieve all products ---*********
const getAllProductsFromDB = async (
  params: IProductFilterRequest,
  options: IPaginationOptions
) => {
  // format params and options information
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options);
  const {
    searchTerm,
    category,
    minPrice,
    maxPrice,
    vendorEmail,
    userEmail,
    ...filterData
  } = params;

  const conditions: Prisma.ProductWhereInput[] = [];

  // filter if search term specified
  if (searchTerm) {
    conditions.push({
      OR: productSearchableFields.map((value) => ({
        [value]: {
          contains: searchTerm,
          mode: "insensitive",
        },
      })),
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

  // filter if category specified
  if (category) {
    conditions.push({
      category: {
        name: {
          contains: category,
          mode: "insensitive",
        },
      },
    });
  }

  // filter if price specified
  if (minPrice && maxPrice) {
    conditions.push({
      AND: [
        {
          price: {
            gte: Number(minPrice), // Minimum price
          },
        },
        {
          price: {
            lte: Number(maxPrice), // Maximum price
          },
        },
      ],
    });
  } else if (minPrice) {
    conditions.push({
      price: {
        gte: Number(minPrice),
      },
    });
  } else if (maxPrice) {
    conditions.push({
      price: {
        lte: Number(maxPrice),
      },
    });
  }

  // filter if shopId specified
  if (vendorEmail) {
    conditions.push({
      shop: {
        vendor: {
          email: vendorEmail,
        },
      },
    });
  }

  // filter non deleted items
  conditions.push({
    isDeleted: false,
    status: "ACTIVE",
  });

  // get the customer data for prioritized his followed shops
  const customerData = userEmail
    ? await prisma.customer.findUnique({
        where: {
          email: userEmail,
        },
      })
    : null;

  // Retrieve followed shops for prioritization if user is logged in
  let followedShopIds: string[] = [];
  if (customerData) {
    followedShopIds = await prisma.followedShop
      .findMany({
        where: { customerId: customerData.id },
        select: { shopId: true },
      })
      .then((shops) => shops.map((shop) => shop.shopId));
  }

  const baseWhere: Prisma.ProductWhereInput = { AND: conditions };

  // execute query with followed-shop prioritization applied BEFORE pagination
  let data;
  let total: number;

  if (followedShopIds.length > 0) {
    const followedWhere: Prisma.ProductWhereInput = {
      AND: [...conditions, { shopId: { in: followedShopIds } }],
    };
    const otherWhere: Prisma.ProductWhereInput = {
      AND: [...conditions, { shopId: { notIn: followedShopIds } }],
    };

    const [followedTotal, otherTotal] = await Promise.all([
      prisma.product.count({ where: followedWhere }),
      prisma.product.count({ where: otherWhere }),
    ]);
    total = followedTotal + otherTotal;

    if (skip < followedTotal) {
      const followedProducts = await prisma.product.findMany({
        where: followedWhere,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: { category: true, _count: true },
      });

      const remaining = limit - followedProducts.length;
      if (remaining > 0) {
        const otherProducts = await prisma.product.findMany({
          where: otherWhere,
          skip: 0,
          take: remaining,
          orderBy: { [sortBy]: sortOrder },
          include: { category: true, _count: true },
        });
        data = [...followedProducts, ...otherProducts];
      } else {
        data = followedProducts;
      }
    } else {
      data = await prisma.product.findMany({
        where: otherWhere,
        skip: skip - followedTotal,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: { category: true, _count: true },
      });
    }
  } else {
    [data, total] = await Promise.all([
      prisma.product.findMany({
        where: baseWhere,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: { category: true, _count: true },
      }),
      prisma.product.count({ where: baseWhere }),
    ]);
  }

  return {
    meta: {
      page,
      limit,
      total,
    },
    data,
  };
};

// *********--- delete product ---*********
const deleteProductFromDB = async (user: TAuthUser, id: string) => {
  // check if the product is exists
  const productData = await prisma.product.findUnique({
    where: {
      id,
      shop: {
        vendor: {
          email: user?.email,
        },
      },
    },
  });
  if (!productData) {
    throw new ApiError(StatusCodes.BAD_REQUEST, "Product does not exist");
  }

  const result = await prisma.product.update({
    where: {
      id,
    },
    data: {
      isDeleted: true,
    },
  });

  return result;
};

export const ProductServices = {
  createProductIntoDB,
  duplicateProductIntoDB,
  updateProductIntoDB,
  getSingleProductFromDB,
  getAllProductsFromDB,
  deleteProductFromDB,
};
