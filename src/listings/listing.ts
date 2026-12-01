export type ListingCategory =
  | "design"
  | "education"
  | "companionship"
  | "home"
  | "consulting"
  | "other";

export interface Listing {
  id: string;
  sellerId: string;
  title: string;
  category: ListingCategory;
  priceGmv: number;
  active: boolean;
  createdAt: number;
}
