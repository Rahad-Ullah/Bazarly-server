import { describe, it, expect } from "vitest";
import ApiError from "../../src/app/errors/ApiError";
import { generateTrxId } from "../../src/app/utils/generateTrxId";
import { calculatePagination } from "../../src/app/utils/pagination";
import pick from "../../src/app/utils/pick";
import { jwtHelpers } from "../../src/app/utils/jwtHelpers";

describe("ApiError", () => {
  it("sets statusCode, message, and stack trace", () => {
    const err = new ApiError(404, "Not found");
    expect(err).toBeInstanceOf(Error);
    expect(err.statusCode).toBe(404);
    expect(err.message).toBe("Not found");
    expect(err.stack).toBeTruthy();
  });

  it("uses custom stack when provided", () => {
    const err = new ApiError(400, "Bad request", "custom stack");
    expect(err.stack).toBe("custom stack");
  });
});

describe("generateTrxId", () => {
  it("returns a 10-character uppercase hex string", () => {
    const id = generateTrxId();
    expect(id).toMatch(/^[A-F0-9]{10}$/);
  });

  it("generates unique IDs across calls", () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateTrxId()));
    expect(ids.size).toBe(20);
  });
});

describe("calculatePagination", () => {
  it("applies default values when options are empty", () => {
    expect(calculatePagination({})).toEqual({
      page: 1,
      limit: 10,
      skip: 0,
      sortBy: "createdAt",
      sortOrder: "desc",
    });
  });

  it("computes skip and preserves custom sorting", () => {
    expect(
      calculatePagination({
        page: 3,
        limit: 20,
        sortBy: "price",
        sortOrder: "asc",
      })
    ).toEqual({
      page: 3,
      limit: 20,
      skip: 40,
      sortBy: "price",
      sortOrder: "asc",
    });
  });
});

describe("pick", () => {
  it("picks only specified own properties and ignores missing keys", () => {
    const obj = { a: 1, b: "two", c: true };
    expect(pick(obj, ["a", "c", "d" as keyof typeof obj])).toEqual({
      a: 1,
      c: true,
    });
  });
});

describe("jwtHelpers", () => {
  it("generates and verifies HS256 tokens", () => {
    const token = jwtHelpers.generateToken(
      { email: "a@b.com", role: "CUSTOMER" },
      "my-secret",
      "1h"
    );
    const decoded = jwtHelpers.verifyToken(token, "my-secret");
    expect(decoded.email).toBe("a@b.com");
    expect(decoded.role).toBe("CUSTOMER");
  });

  it("throws when verifying with the wrong secret", () => {
    const token = jwtHelpers.generateToken(
      { email: "a@b.com" },
      "secret-a",
      "1h"
    );
    expect(() => jwtHelpers.verifyToken(token, "secret-b")).toThrow();
  });
});
