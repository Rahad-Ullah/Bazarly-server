import { UserRole } from "@prisma/client";

export type TAuthUser = {
  id?: string;
  email: string;
  role: UserRole;
} | null;
