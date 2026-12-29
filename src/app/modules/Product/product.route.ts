import express from "express";
import { ProductControllers } from "./product.controller";
import auth from "../../middlewares/auth";
import { UserRole } from "@prisma/client";
import { fileUploader } from "../../utils/fileUploader";
import parseFormData from "../../middlewares/parseFormData";
import validateRequest from "../../middlewares/validateRequest";
import { ProductValidations } from "./product.validation";

const router = express.Router();

router.post(
  "/create",
  auth(UserRole.VENDOR),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(ProductValidations.create),
  ProductControllers.createProduct
);

router.post(
  "/duplicate",
  auth(UserRole.VENDOR),
  validateRequest(ProductValidations.duplicate),
  ProductControllers.duplicateProduct
);

router.patch(
  "/:id",
  auth(UserRole.VENDOR),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(ProductValidations.update),
  ProductControllers.updateProduct
);

router.get("/:id", ProductControllers.getSingleProduct);

router.get("/", ProductControllers.getAllProducts);

router.delete("/:id", auth(UserRole.VENDOR), ProductControllers.deleteProduct);

export const ProductRoutes = router;
