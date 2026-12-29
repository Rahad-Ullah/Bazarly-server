import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import ApiError from "../errors/ApiError";

const parseFormData = (req: Request, res: Response, next: NextFunction) => {
  if (!req.body?.data) {
    return next(
      new ApiError(
        StatusCodes.BAD_REQUEST,
        "Request form-data field 'data' is required"
      )
    );
  }

  try {
    req.body =
      typeof req.body.data === "string"
        ? JSON.parse(req.body.data)
        : req.body.data;
    return next();
  } catch {
    return next(
      new ApiError(
        StatusCodes.BAD_REQUEST,
        "Invalid JSON in form-data field 'data'"
      )
    );
  }
};

export default parseFormData;
