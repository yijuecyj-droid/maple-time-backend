export type UserRole = "buyer" | "seller" | "both";

export interface User {
  id: string;
  displayName: string;
  role: UserRole;
  kycVerified: boolean;
  createdAt: number;
}
