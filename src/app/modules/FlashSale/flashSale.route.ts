import express from "express";
import { UserRole } from "@prisma/client";
import auth from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { FlashSaleValidations } from "./flashSale.validation";
import { FlashSaleControllers } from "./flashSale.controller";

const router = express.Router();

router.get("/", FlashSaleControllers.getAllFlashSales);

router.get("/:id", FlashSaleControllers.getSingleFlashSale);

router.post(
  "/create",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.VENDOR),
  validateRequest(FlashSaleValidations.create),
  FlashSaleControllers.createFlashSale
);

router.patch(
  "/:id",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.VENDOR),
  validateRequest(FlashSaleValidations.update),
  FlashSaleControllers.updateFlashSale
);

router.delete(
  "/:id",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.VENDOR),
  FlashSaleControllers.deleteFlashSale
);

export const FlashSaleRoutes = router;
