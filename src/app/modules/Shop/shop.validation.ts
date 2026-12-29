import { ShopStatus } from "@prisma/client";
import { z } from "zod";

const create = z.object({
  body: z.object({
    name: z.string().min(2, { message: "Name must be at least 2 characters" }),
    description: z
      .string()
      .min(5, { message: "Description must be at least 5 characters" }),
    logoUrl: z.string().optional(),
    phoneNumber: z
      .string()
      .min(6, { message: "Phone number must be at least 6 characters" }),
    shopAddress: z
      .string()
      .min(3, { message: "Shop address must be at least 3 characters" }),
  }),
});

const update = z.object({
  body: z.object({
    name: z
      .string()
      .min(2, { message: "Name must be at least 2 characters" })
      .optional(),
    description: z
      .string()
      .min(5, { message: "Description must be at least 5 characters" })
      .optional(),
    logoUrl: z.string().optional(),
    phoneNumber: z
      .string()
      .min(6, { message: "Phone number must be at least 6 characters" })
      .optional(),
    shopAddress: z
      .string()
      .min(3, { message: "Shop address must be at least 3 characters" })
      .optional(),
  }),
});

const changeShopStatus = z.object({
  body: z.object({
    status: z.enum([
      ShopStatus.ACTIVE,
      ShopStatus.BLOCKED,
      ShopStatus.DELETED,
      ShopStatus.PENDING,
      ShopStatus.SUSPENDED,
    ]),
  }),
});

export const ShopValidations = {
  create,
  update,
  changeShopStatus,
};
