import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import axios from "axios";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    payment: {
      update: vi.fn(),
    },
    order: {
      update: vi.fn(),
    },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      customer: {
        findUniqueOrThrow: vi.fn(),
      },
      order: {
        findUnique: vi.fn(),
      },
      payment: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    },
  };
});

vi.mock("../../src/app/shared/prisma", () => ({
  default: mockPrisma,
}));

vi.mock("axios", () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

import app from "../../src/app";

const CUSTOMER_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_CUSTOMER_ID = "22222222-2222-2222-2222-222222222222";
const ORDER_ID = "33333333-3333-3333-3333-333333333333";
const PAYMENT_ID = "44444444-4444-4444-4444-444444444444";

const customerToken = jwt.sign(
  { email: "buyer@example.com", role: "CUSTOMER", status: "ACTIVE" },
  process.env.JWT_SECRET as string,
  { expiresIn: "15m" }
);

describe("Payments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((cb) => cb(mockTx));
  });

  it("rejects creating payment for another customer's order", async () => {
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({
      id: CUSTOMER_ID,
      email: "buyer@example.com",
    });
    mockPrisma.order.findUnique.mockResolvedValue({
      id: ORDER_ID,
      customerId: OTHER_CUSTOMER_ID,
      totalAmount: 500,
    });

    const res = await request(app)
      .post("/api/v1/payments/create")
      .set("Authorization", customerToken)
      .send({ orderId: ORDER_ID, amount: 1 });

    expect(res.status).toBe(403);
    expect(mockPrisma.payment.create).not.toHaveBeenCalled();
  });

  it("creates payment with server-derived amount and returns redirect_url", async () => {
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({
      id: CUSTOMER_ID,
      name: "Buyer",
      email: "buyer@example.com",
      phoneNumber: "01700000000",
      address: "Dhaka",
    });
    mockPrisma.order.findUnique.mockResolvedValue({
      id: ORDER_ID,
      customerId: CUSTOMER_ID,
      totalAmount: 1250,
    });
    mockPrisma.payment.create.mockResolvedValue({ id: PAYMENT_ID });
    vi.mocked(axios.post).mockResolvedValue({
      status: 200,
      data: { payment_url: "https://sandbox.aamarpay.com/pay/abc" },
    });

    const res = await request(app)
      .post("/api/v1/payments/create")
      .set("Authorization", customerToken)
      .send({ orderId: ORDER_ID, amount: 1, transactionId: "SPOOFED" });

    expect(res.status).toBe(200);
    expect(res.body.data.redirect_url).toBe(
      "https://sandbox.aamarpay.com/pay/abc"
    );
    expect(mockPrisma.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: ORDER_ID,
        amount: 1250,
      }),
    });
    expect(
      mockPrisma.payment.create.mock.calls[0][0].data.transactionId
    ).not.toBe("SPOOFED");
  });

  it("returns 502 when Aamarpay does not return payment_url", async () => {
    mockPrisma.customer.findUniqueOrThrow.mockResolvedValue({
      id: CUSTOMER_ID,
      name: "Buyer",
      email: "buyer@example.com",
      phoneNumber: "01700000000",
      address: "Dhaka",
    });
    mockPrisma.order.findUnique.mockResolvedValue({
      id: ORDER_ID,
      customerId: CUSTOMER_ID,
      totalAmount: 1250,
    });
    mockPrisma.payment.create.mockResolvedValue({ id: PAYMENT_ID });
    vi.mocked(axios.post).mockResolvedValue({
      status: 200,
      data: { result: "false" },
    });

    const res = await request(app)
      .post("/api/v1/payments/create")
      .set("Authorization", customerToken)
      .send({ orderId: ORDER_ID });

    expect(res.status).toBe(502);
  });

  it("verifies success callback with Aamarpay and redirects cleanly", async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: PAYMENT_ID,
      orderId: ORDER_ID,
      transactionId: "TRX-123",
      amount: 1250,
      status: "PENDING",
    });
    vi.mocked(axios.get).mockResolvedValue({
      data: { pay_status: "Successful", amount: "1250.00" },
    });
    mockTx.payment.update.mockResolvedValue({
      id: PAYMENT_ID,
      status: "COMPLETED",
    });
    mockTx.order.update.mockResolvedValue({
      id: ORDER_ID,
      paymentStatus: "PAID",
    });

    const res = await request(app).post(
      `/api/v1/payments/success?payment_id=${PAYMENT_ID}&order_id=${ORDER_ID}`
    );

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(
      `http://localhost:5173/payment/success?payment_id=${PAYMENT_ID}`
    );
    expect(axios.get).toHaveBeenCalledWith(
      "https://sandbox.aamarpay.com/api/v1/trxcheck/request.php",
      expect.objectContaining({
        params: expect.objectContaining({ request_id: "TRX-123" }),
      })
    );
  });

  it("rejects spoofed success callback when Aamarpay amount mismatches", async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: PAYMENT_ID,
      orderId: ORDER_ID,
      transactionId: "TRX-123",
      amount: 1250,
      status: "PENDING",
    });
    vi.mocked(axios.get).mockResolvedValue({
      data: { pay_status: "Successful", amount: "1.00" },
    });

    const res = await request(app).post(
      `/api/v1/payments/success?payment_id=${PAYMENT_ID}&order_id=${ORDER_ID}`
    );

    expect(res.status).toBe(400);
    expect(mockTx.payment.update).not.toHaveBeenCalled();
  });

  it("refuses to mark or cancel an already COMPLETED payment", async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: PAYMENT_ID,
      orderId: ORDER_ID,
      status: "COMPLETED",
    });

    const failRes = await request(app).post(
      `/api/v1/payments/fail?payment_id=${PAYMENT_ID}&order_id=${ORDER_ID}`
    );
    const cancelRes = await request(app).post(
      `/api/v1/payments/cancel?payment_id=${PAYMENT_ID}&order_id=${ORDER_ID}`
    );

    expect(failRes.status).toBe(409);
    expect(cancelRes.status).toBe(409);
    expect(mockPrisma.payment.update).not.toHaveBeenCalled();
    expect(mockPrisma.payment.delete).not.toHaveBeenCalled();
  });

  it("restricts getSinglePayment to the owning customer", async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: PAYMENT_ID,
      order: { customer: { email: "someone-else@example.com" } },
    });

    const res = await request(app)
      .get(`/api/v1/payments/${PAYMENT_ID}`)
      .set("Authorization", customerToken);

    expect(res.status).toBe(403);
  });
});
