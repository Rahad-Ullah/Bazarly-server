import { rateLimit } from "express-rate-limit";
import { StatusCodes } from "http-status-codes";

export const createRateLimiter = (options: {
  windowMs: number;
  limit: number;
  message?: string;
  skipInTest?: boolean;
}) =>
  rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => Boolean(options.skipInTest && process.env.NODE_ENV === "test"),
    handler: (_req, res) => {
      res.status(StatusCodes.TOO_MANY_REQUESTS).json({
        success: false,
        message:
          options.message || "Too many requests, please try again later",
      });
    },
  });

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const authRateLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  message: "Too many authentication attempts, please try again later",
  skipInTest: true,
});

export const emailActionRateLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  message: "Too many email requests, please try again later",
  skipInTest: true,
});
