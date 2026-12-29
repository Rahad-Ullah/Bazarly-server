import express from "express";
import { UserRole } from "@prisma/client";
import auth from "../../middlewares/auth";
import { CategoryControllers } from "./category.controller";
import validateRequest from "../../middlewares/validateRequest";
import { CategoryValidations } from "./category.validation";
import { fileUploader } from "../../utils/fileUploader";
import parseFormData from "../../middlewares/parseFormData";

const router = express.Router();

// create a new category
router.post(
  "/create",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(CategoryValidations.create),
  CategoryControllers.createCategory
);

router.get("/", CategoryControllers.getAllCategories);

router.get("/:id", CategoryControllers.getSingleCategory);

router.patch(
  "/:id",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(CategoryValidations.update),
  CategoryControllers.updateCategory
);

router.delete(
  "/:id",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  CategoryControllers.deleteCategory
);

export const CategoryRoutes = router;
