import { Request } from "express";
import { StatusCodes } from "http-status-codes";
import catchAsync from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { TAuthUser } from "../../interface/common";
import pick from "../../utils/pick";
import { paginationOptions } from "../../utils/pagination";
import { flashSaleFilterableFields } from "./flashSale.constant";
import { FlashSaleServices } from "./flashSale.service";

const createFlashSale = catchAsync(
  async (req: Request & { user?: TAuthUser }, res) => {
    const result = await FlashSaleServices.createFlashSaleIntoDB(
      req.user as TAuthUser,
      req.body
    );

    sendResponse(res, {
      statusCode: StatusCodes.CREATED,
      success: true,
      message: "Flash sale created successfully",
      data: result,
    });
  }
);

const getAllFlashSales = catchAsync(async (req, res) => {
  const filters = pick(req.query, flashSaleFilterableFields);
  const options = pick(req.query, paginationOptions);
  const result = await FlashSaleServices.getAllFlashSalesFromDB(
    filters,
    options
  );

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Flash sales retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getSingleFlashSale = catchAsync(async (req, res) => {
  const result = await FlashSaleServices.getSingleFlashSaleFromDB(req.params.id);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Flash sale retrieved successfully",
    data: result,
  });
});

const updateFlashSale = catchAsync(
  async (req: Request & { user?: TAuthUser }, res) => {
    const result = await FlashSaleServices.updateFlashSaleIntoDB(
      req.user as TAuthUser,
      req.params.id,
      req.body
    );

    sendResponse(res, {
      statusCode: StatusCodes.OK,
      success: true,
      message: "Flash sale updated successfully",
      data: result,
    });
  }
);

const deleteFlashSale = catchAsync(
  async (req: Request & { user?: TAuthUser }, res) => {
    const result = await FlashSaleServices.deleteFlashSaleFromDB(
      req.user as TAuthUser,
      req.params.id
    );

    sendResponse(res, {
      statusCode: StatusCodes.OK,
      success: true,
      message: "Flash sale deleted successfully",
      data: result,
    });
  }
);

export const FlashSaleControllers = {
  createFlashSale,
  getAllFlashSales,
  getSingleFlashSale,
  updateFlashSale,
  deleteFlashSale,
};
