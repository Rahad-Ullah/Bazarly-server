import { z } from "zod";

const create = z.object({
  body: z.object({
    shopId: z.string().min(36).optional(),
    categoryId: z
      .string()
      .min(36, { message: "Category ID must be at least 36 characters" }),
    name: z.string().min(3, { message: "Name must be at least 3 characters" }),
    description: z
      .string()
      .min(10, { message: "Description must be at least 10 characters" }),
    price: z.number({ error: "Price is required" }),
    stock: z.number({ error: "Stock is required" }),
    discount: z.number({ error: "Discount is required" }),
    image: z.string().optional(),
  }),
});

const update = z.object({
  body: z.object({
    categoryId: z
      .string()
      .min(36, { message: "Category ID must be at least 36 characters" })
      .optional(),
    name: z
      .string()
      .min(3, { message: "Name must be at least 3 characters" })
      .optional(),
    description: z
      .string()
      .min(10, { message: "Description must be at least 10 characters" })
      .optional(),
    price: z.number().optional(),
    stock: z.number().optional(),
    discount: z.number().optional(),
    image: z.string().optional(),
  }),
});

const duplicate = z.object({
  body: z.object({
    shopId: z.string().min(36).optional(),
    categoryId: z
      .string()
      .min(36, { message: "Category ID must be at least 36 characters" }),
    name: z.string().min(3, { message: "Name must be at least 3 characters" }),
    description: z
      .string()
      .min(10, { message: "Description must be at least 10 characters" }),
    price: z.number({ error: "Price is required" }),
    stock: z.number({ error: "Stock is required" }),
    discount: z.number({ error: "Discount is required" }),
    image: z.string({ error: "Image is required" }),
  }),
});

export const ProductValidations = {
  create,
  update,
  duplicate,
};
