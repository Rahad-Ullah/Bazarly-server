import express from "express";
import { AuthControllers } from "./auth.controller";
import validateRequest from "../../middlewares/validateRequest";
import { AuthValidations } from "./auth.validation";
import auth from "../../middlewares/auth";
import { UserRole } from "@prisma/client";
import { UserValidations } from "../User/user.validation";
import { UserControllers } from "../User/user.controller";
import {
  authRateLimiter,
  emailActionRateLimiter,
} from "../../middlewares/rateLimiter";

const router = express.Router();

router.post(
  "/login",
  authRateLimiter,
  validateRequest(AuthValidations.login),
  AuthControllers.login
);

router.post("/logout", AuthControllers.logout);

router.post(
  "/sign-up",
  authRateLimiter,
  validateRequest(UserValidations.createCustomer),
  UserControllers.createCustomer
);

router.get("/verify-email", AuthControllers.verifyEmail);

router.post(
  "/resend-verification",
  emailActionRateLimiter,
  validateRequest(AuthValidations.resendVerification),
  AuthControllers.resendVerification
);

router.post("/refresh-token", AuthControllers.refreshToken);

router.post(
  "/change-password",
  auth(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.VENDOR,
    UserRole.CUSTOMER
  ),
  validateRequest(AuthValidations.changePassword),
  AuthControllers.changePassword
);

router.post(
  "/forgot-password",
  emailActionRateLimiter,
  validateRequest(AuthValidations.forgotPassword),
  AuthControllers.forgotPassword
);

router.post(
  "/reset-password",
  emailActionRateLimiter,
  validateRequest(AuthValidations.resetPassword),
  AuthControllers.resetPassword
);

export const AuthRoutes = router;
