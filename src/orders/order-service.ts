import type { ListingRepo } from "../listings/listing-repo.js";
import { SystemClock, type Clock } from "../shared/clock.js";
import { NotFoundError, ValidationError } from "../shared/errors.js";
import { newId } from "../shared/ids.js";
import type { UserRepo } from "../users/user-repo.js";
import type { OrderRepo } from "./order-repo.js";
import type { Order } from "./order.js";

export interface PlaceOrderInput {
  listingId: string;
  buyerId: string;
}

export interface OrderLifecycle {
  onOrderComplete(order: Order): void;
  onOrderRefund(order: Order): void;
}

export class OrderService {
  constructor(
    private readonly repo: OrderRepo,
    private readonly listings: ListingRepo,
    private readonly users: UserRepo,
    private readonly clock: Clock = SystemClock,
    private readonly lifecycle?: OrderLifecycle,
  ) {}

  placeOrder(input: PlaceOrderInput): Order {
    const listing = this.listings.findById(input.listingId);
    if (listing === undefined) {
      throw new NotFoundError("Listing");
    }
    if (!listing.active) {
      throw new ValidationError("listing must be active");
    }
    if (this.users.findById(input.buyerId) === undefined) {
      throw new NotFoundError("Buyer");
    }
    if (input.buyerId === listing.sellerId) {
      throw new ValidationError("buyer and seller must be different users");
    }

    const isRepeatBuyer = this.repo
      .listByBuyerAndSeller(input.buyerId, listing.sellerId)
      .some((order) => order.status === "completed");

    return this.repo.save({
      id: newId("o"),
      listingId: listing.id,
      sellerId: listing.sellerId,
      buyerId: input.buyerId,
      gmv: listing.priceGmv,
      status: "created",
      isRepeatBuyer,
      createdAt: this.clock.now(),
    });
  }

  completeOrder(id: string): Order {
    const order = this.requireOrder(id);
    if (order.status !== "created") {
      throw new ValidationError("only created orders can be completed");
    }
    const completed = this.repo.save({
      ...order,
      status: "completed",
      completedAt: this.clock.now(),
    });
    this.lifecycle?.onOrderComplete(completed);
    return completed;
  }

  cancelOrder(id: string): Order {
    const order = this.requireOrder(id);
    if (order.status !== "created") {
      throw new ValidationError("only created orders can be cancelled");
    }
    return this.repo.save({ ...order, status: "cancelled_by_seller" });
  }

  refundOrder(id: string): Order {
    const order = this.requireOrder(id);
    if (order.status !== "completed") {
      throw new ValidationError("only completed orders can be refunded");
    }
    const refunded = this.repo.save({ ...order, status: "refunded" });
    this.lifecycle?.onOrderRefund(refunded);
    return refunded;
  }

  rateOrder(id: string, rating: number): Order {
    const order = this.requireOrder(id);
    if (order.status !== "completed") {
      throw new ValidationError("only completed orders can be rated");
    }
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new ValidationError("rating must be between 1 and 5");
    }
    return this.repo.save({ ...order, rating });
  }

  private requireOrder(id: string): Order {
    const order = this.repo.findById(id);
    if (order === undefined) {
      throw new NotFoundError("Order");
    }
    return order;
  }
}
