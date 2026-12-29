import { z } from "zod";

const create = z.object({
  body: z.object({
    productId: z
      .string()
      .min(36, { message: "Product ID must be at least 36 characters" }),
    title: z
      .string()
      .min(2, { message: "Title must be at least 2 characters" }),
    discountPercent: z
      .number({ error: "Discount percent is required" })
      .gt(0, { message: "Discount percent must be greater than 0" })
      .lte(100, { message: "Discount percent cannot exceed 100" }),
    startTime: z.string().min(1, { message: "Start time is required" }),
    endTime: z.string().min(1, { message: "End time is required" }),
  }),
});

const update = z.object({
  body: z.object({
    title: z
      .string()
      .min(2, { message: "Title must be at least 2 characters" })
      .optional(),
    discountPercent: z
      .number()
      .gt(0, { message: "Discount percent must be greater than 0" })
      .lte(100, { message: "Discount percent cannot exceed 100" })
      .optional(),
    startTime: z.string().min(1).optional(),
    endTime: z.string().min(1).optional(),
  }),
});

export const FlashSaleValidations = {
  create,
  update,
};
