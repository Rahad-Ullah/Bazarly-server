import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Newsletter } from "@prisma/client";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    newsletter: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("../../src/app/shared/prisma", () => ({ default: mockPrisma }));

import { NewsletterService } from "../../src/app/modules/Newsletter/newsletter.service";

describe("NewsletterService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when email is already subscribed", async () => {
    mockPrisma.newsletter.findFirst.mockResolvedValue({
      id: "n1",
      email: "dup@example.com",
    });

    const res = await NewsletterService.createNewsletterIntoDB({
      email: "dup@example.com",
    } as Newsletter);

    expect(res).toBeNull();
    expect(mockPrisma.newsletter.create).not.toHaveBeenCalled();
  });

  it("creates newsletter subscription for a new email", async () => {
    mockPrisma.newsletter.findFirst.mockResolvedValue(null);
    mockPrisma.newsletter.create.mockResolvedValue({
      id: "n2",
      email: "new@example.com",
    });

    const res = await NewsletterService.createNewsletterIntoDB({
      email: "new@example.com",
    } as Newsletter);

    expect(res).toEqual({ id: "n2", email: "new@example.com" });
  });

  it("lists all newsletter subscribers", async () => {
    mockPrisma.newsletter.findMany.mockResolvedValue([{ id: "n1" }]);
    const res = await NewsletterService.getAllNewslettersFromDB();
    expect(res).toHaveLength(1);
  });
});
