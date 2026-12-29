import { Payment } from "@prisma/client";
import { TAuthUser } from "../../interface/common";
import prisma from "../../shared/prisma";
import ApiError from "../../errors/ApiError";
import { StatusCodes } from "http-status-codes";
import { generateTrxId } from "../../utils/generateTrxId";
import axios from "axios";
import config from "../../../config";

const aamarpayBaseUrl = config.amaarpay.base_url.replace(/\/+$/, "");

const verifyAamarpayTransaction = async (transactionId: string) => {
  const response = await axios.get(
    `${aamarpayBaseUrl}/api/v1/trxcheck/request.php`,
    {
      params: {
        request_id: transactionId,
        store_id: config.amaarpay.store_id,
        signature_key: config.amaarpay.sign_key,
        type: "json",
      },
    }
  );
  return response.data;
};

const createPaymentIntoDB = async (user: TAuthUser, payload: Payment) => {
  // get user data
  const userData = await prisma.customer.findUniqueOrThrow({
    where: {
      email: user?.email,
    },
  });

  // check if order exists and belongs to the authenticated customer
  const orderData = await prisma.order.findUnique({
    where: {
      id: payload.orderId,
    },
  });
  if (!orderData) {
    throw new ApiError(StatusCodes.BAD_REQUEST, "Order not found");
  }
  if (orderData.customerId !== userData.id) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to pay for this order"
    );
  }

  // generate transaction id
  const tranId = generateTrxId();

  // create a new payment in the DB using server-derived amount and transaction ID
  const payment = await prisma.payment.create({
    data: {
      orderId: orderData.id,
      amount: orderData.totalAmount,
      transactionId: tranId,
    },
  });

  // Initial data for payment
  const paymentData = {
    store_id: config.amaarpay.store_id,
    signature_key: config.amaarpay.sign_key,
    cus_name: userData.name,
    cus_email: userData.email,
    cus_phone: userData.phoneNumber,
    cus_add1: userData.address,
    amount: orderData.totalAmount,
    tran_id: tranId,
    success_url: `${config.site_url.server_url}/payments/success?payment_id=${payment.id}&order_id=${orderData.id}`,
    fail_url: `${config.site_url.server_url}/payments/fail?payment_id=${payment.id}&order_id=${orderData.id}`,
    cancel_url: `${config.site_url.server_url}/payments/cancel?payment_id=${payment.id}&order_id=${orderData.id}`,
    desc: `Payment for order ${orderData.id}`,
    currency: "BDT",
    type: "json",
  };

  try {
    const response = await axios.post(
      `${aamarpayBaseUrl}/jsonpost.php`,
      paymentData
    );

    if (response.status === 200 && response.data?.payment_url) {
      return { redirect_url: response.data.payment_url };
    }
    console.error("Error in Aamarpay response:", response.data);
    throw new ApiError(
      StatusCodes.BAD_GATEWAY,
      "Failed to initiate payment with Aamarpay"
    );
  } catch (error: any) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error.response) {
      console.error("Error response from Aamarpay:", error.response.data);
    } else {
      console.error("Error creating payment:", error.message);
    }
    throw new ApiError(
      StatusCodes.BAD_GATEWAY,
      "Failed to initiate payment with Aamarpay"
    );
  }
};

const successPaymentIntoDB = async (paymentId: string, orderId: string) => {
  if (!paymentId || !orderId) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "payment_id and order_id are required"
    );
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });
  if (!payment || payment.orderId !== orderId || !payment.transactionId) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Payment record not found");
  }

  if (payment.status === "COMPLETED") {
    return payment;
  }

  // Verify transaction status directly with Aamarpay before marking paid
  const verification = await verifyAamarpayTransaction(payment.transactionId);
  const verifiedAmount = Number(verification?.amount);
  const isVerified =
    verification?.pay_status === "Successful" &&
    Number.isFinite(verifiedAmount) &&
    Math.abs(verifiedAmount - payment.amount) < 0.01;

  if (!isVerified) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "Payment verification failed"
    );
  }

  // update the payment and order atomically
  const result = await prisma.$transaction(async (tx) => {
    const updatedPayment = await tx.payment.update({
      where: {
        id: paymentId,
      },
      data: {
        status: "COMPLETED",
      },
    });

    await tx.order.update({
      where: {
        id: orderId,
      },
      data: {
        paymentStatus: "PAID",
      },
    });
    return updatedPayment;
  });

  return result;
};

const failPaymentIntoDB = async (paymentId: string, orderId: string) => {
  if (!paymentId || !orderId) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "payment_id and order_id are required"
    );
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });
  if (!payment || payment.orderId !== orderId) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Payment record not found");
  }
  if (payment.status === "COMPLETED") {
    throw new ApiError(
      StatusCodes.CONFLICT,
      "Cannot mark a completed payment as failed"
    );
  }

  // update the payment
  const result = await prisma.payment.update({
    where: {
      id: paymentId,
    },
    data: {
      status: "FAILED",
    },
  });
  return result;
};

const cancelPaymentIntoDB = async (paymentId: string, orderId: string) => {
  if (!paymentId || !orderId) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      "payment_id and order_id are required"
    );
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });
  if (!payment || payment.orderId !== orderId) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Payment record not found");
  }
  if (payment.status === "COMPLETED") {
    throw new ApiError(
      StatusCodes.CONFLICT,
      "Cannot cancel a completed payment"
    );
  }

  const result = await prisma.payment.delete({
    where: {
      id: paymentId,
    },
  });
  return result;
};

const getSinglePayment = async (user: TAuthUser, id: string) => {
  const result = await prisma.payment.findUnique({
    where: {
      id,
    },
    include: {
      order: {
        include: {
          customer: true,
        },
      },
    },
  });

  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, "Payment not found");
  }

  if (result.order.customer.email !== user?.email) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      "You are not authorized to view this payment"
    );
  }

  return result;
};

export const PaymentServices = {
  createPaymentIntoDB,
  successPaymentIntoDB,
  cancelPaymentIntoDB,
  failPaymentIntoDB,
  getSinglePayment,
};
