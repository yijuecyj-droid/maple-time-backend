import { SystemClock, type Clock } from "../shared/clock.js";
import { NotFoundError, ValidationError } from "../shared/errors.js";
import { newId } from "../shared/ids.js";
import type { UserRepo } from "../users/user-repo.js";
import type { ListingRepo } from "./listing-repo.js";
import type { Listing, ListingCategory } from "./listing.js";

const listingCategories: ReadonlySet<string> = new Set([
  "design",
  "education",
  "companionship",
  "home",
  "consulting",
  "other",
]);

export interface CreateListingInput {
  sellerId: string;
  title: string;
  category: ListingCategory;
  priceGmv: number;
}

export class ListingService {
  constructor(
    private readonly repo: ListingRepo,
    private readonly users: UserRepo,
    private readonly clock: Clock = SystemClock,
  ) {}

  createListing(input: CreateListingInput): Listing {
    if (this.users.findById(input.sellerId) === undefined) {
      throw new NotFoundError("Seller");
    }
    if (input.title.length < 1 || input.title.length > 80) {
      throw new ValidationError("title must be between 1 and 80 characters");
    }
    if (input.priceGmv <= 0) {
      throw new ValidationError("priceGmv must be greater than 0");
    }
    if (!listingCategories.has(input.category)) {
      throw new ValidationError("category must be a supported listing category");
    }

    return this.repo.save({
      id: newId("l"),
      sellerId: input.sellerId,
      title: input.title,
      category: input.category,
      priceGmv: input.priceGmv,
      active: true,
      createdAt: this.clock.now(),
    });
  }

  getListing(id: string): Listing {
    const listing = this.repo.findById(id);
    if (listing === undefined) {
      throw new NotFoundError("Listing");
    }
    return listing;
  }

  listBySeller(sellerId: string): Listing[] {
    return this.repo.listBySeller(sellerId);
  }

  /** Marketplace feed: active listings from every seller, newest first. */
  listActive(limit = 100): Listing[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    return this.repo.listActive(safeLimit);
  }

  deactivate(id: string): Listing {
    const listing = this.getListing(id);
    return this.repo.save({ ...listing, active: false });
  }
}
