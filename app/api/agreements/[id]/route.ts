import { ids } from "@/lib/jobs";
import { deal } from "@/lib/market/offers";
import { textPdf } from "@/lib/pdf";
import { pdfResponse } from "@/lib/pdf-response";
import { context } from "@/lib/session";

const at = (date: Date | null) => (date ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "not yet");

/** The agreement, with both signatures once the sale is finished. */
export async function GET(_: Request, { params }: RouteContext<"/api/agreements/[id]">) {
  const { id } = await params;
  const me = await context();
  const found = me && ids.id.safeParse(id).success ? await deal(me, id) : null;
  if (!found?.agreement) return new Response("Not found", { status: 404 });
  const { offer, agreement } = found;
  const signatures = `
SIGNATURES
Seller, ${offer.sellerName}: signed ${at(agreement.sellerSignedAt)}
${offer.listing.seller}
Buyer, ${offer.buyerName}: signed ${at(agreement.buyerSignedAt)}
${offer.buyer}

Stellar transaction: ${agreement.tx ?? (offer.status === "done" ? "saved with the fingerprint below" : "not yet")}
Fingerprint of the agreement above (SHA-256), saved on Stellar with the sale:
${agreement.fingerprint}
`;
  return pdfResponse(textPdf("Loaf sale agreement", agreement.text + signatures), `loaf-agreement-${id.slice(0, 8)}.pdf`);
}
