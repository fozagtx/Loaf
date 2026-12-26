import type { Offer } from "./market/offers";

/** Whose move it is: they answer the offer, or sign the sale. */
export function turnOf(offer: Pick<Offer, "status" | "sellerSigned">): "seller" | "buyer" | null {
  if (offer.status === "waiting") return "seller";
  if (offer.status === "countered") return "buyer";
  if (offer.status === "accepted") return offer.sellerSigned ? "buyer" : "seller";
  return null;
}
