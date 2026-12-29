import express from "express";
import { ShopControllers } from "./shop.controller";
import auth from "../../middlewares/auth";
import { UserRole } from "@prisma/client";
import { fileUploader } from "../../utils/fileUploader";
import parseFormData from "../../middlewares/parseFormData";
import validateRequest from "../../middlewares/validateRequest";
import { ShopValidations } from "./shop.validation";

const router = express.Router();

// get all shops
router.get("/", ShopControllers.getAllShops);

// get single shop by shopId
router.get(
  "/:id",
  auth(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.VENDOR,
    UserRole?.CUSTOMER
  ),
  ShopControllers.getSingleShop
);

// get all shops of a vendor
router.get(
  "/vendor-shops/:vendorId",
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.VENDOR),
  ShopControllers.getVendorShops
);

// create a new shop
router.post(
  "/create",
  auth(UserRole.VENDOR),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(ShopValidations.create),
  ShopControllers.createShop
);

// update shop
router.patch(
  "/:id",
  auth(UserRole.VENDOR),
  fileUploader.upload.single("file"),
  parseFormData,
  validateRequest(ShopValidations.update),
  ShopControllers.updateShop
);

// change shop status
router.patch(
  "/change-status/:id",
  validateRequest(ShopValidations.changeShopStatus),
  auth(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  ShopControllers.changeShopStatus
);

// delete shop
router.delete(
    "/:id",
    auth(UserRole.VENDOR), ShopControllers.deleteShop
);

export const ShopRoutes = router;
