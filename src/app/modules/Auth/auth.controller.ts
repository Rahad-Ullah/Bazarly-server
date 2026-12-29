import { StatusCodes } from "http-status-codes";
import catchAsync from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { AuthServices } from "./auth.service";
import { Request } from "express";
import config from "../../../config";

const getRefreshCookieOptions = () => ({
  secure: config.env === "production",
  httpOnly: true,
});

const login = catchAsync(async (req: Request & { user?: any }, res) => {
  const result = await AuthServices.loginIntoDB(req.body);

  const { refreshToken } = result;
  res.cookie("refreshToken", refreshToken, getRefreshCookieOptions());

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Login successful",
    data: result,
  });
});

const logout = catchAsync(async (_req, res) => {
  res.clearCookie("refreshToken", getRefreshCookieOptions());

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Logout successful",
    data: null,
  });
});

const refreshToken = catchAsync(async (req, res) => {
  const { refreshToken } = req.cookies;

  const result = await AuthServices.refreshToken(refreshToken);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Access token successful",
    data: result,
  });
});

const changePassword = catchAsync(
  async (req: Request & { user?: any }, res) => {
    const result = await AuthServices.changePassword(req.user, req.body);

    sendResponse(res, {
      statusCode: StatusCodes.OK,
      success: true,
      message: "Password changed successfully",
      data: result,
    });
  }
);

// forgot password
const forgotPassword = catchAsync(
    async (req: Request & { user?: any }, res) => {
      await AuthServices.forgotPassword(req.body);
  
      sendResponse(res, {
        statusCode: StatusCodes.OK,
        success: true,
        message: "Reset link is sent successfully",
        data: null,
      });
    }
  );

  // reset password
const resetPassword = catchAsync(
    async (req: Request & { user?: any }, res) => {
      const token = req.query.token;

      await AuthServices.resetPassword(token as string, req.body);
  
      sendResponse(res, {
        statusCode: StatusCodes.OK,
        success: true,
        message: "Password reseted successfully",
        data: null,
      });
    }
  );
  
// verify email
const verifyEmail = catchAsync(async (req, res) => {
  const result = await AuthServices.verifyEmail(req.query.token as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: result.message,
    data: null,
  });
});

// resend verification email
const resendVerification = catchAsync(async (req, res) => {
  await AuthServices.resendVerificationEmail(req.body);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Verification email sent successfully",
    data: null,
  });
});

export const AuthControllers = {
  login,
  logout,
  refreshToken,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
};
