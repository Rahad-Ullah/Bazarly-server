import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { ZodError } from "zod";
import config from "../../config";

const globalErrorHandler = (
  err: Error & { statusCode?: number },
  req: Request,
  res: Response,
  next: NextFunction
) => {
  let statusCode = err?.statusCode || StatusCodes.INTERNAL_SERVER_ERROR;
  let message = err?.message || "Something went wrong";
  let error: unknown = undefined;

  if (err instanceof ZodError) {
    statusCode = StatusCodes.BAD_REQUEST;
    message = "Validation error";
    error = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  } else if (config.env === "development") {
    error = {
      name: err?.name,
      message: err?.message,
      stack: err?.stack,
    };
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(error !== undefined ? { error } : {}),
  });
};

export default globalErrorHandler;
