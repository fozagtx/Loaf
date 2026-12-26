import { dueDates, EVERY, repaymentsLeft, showDay } from "@/lib/loan";
import { count, feeOf, money, percent, sharePercent, shareOf } from "@/lib/money";

import type { Offer } from "./offers";

/** The sale agreement, filled in from an accepted offer. Its fingerprint goes on Stellar, so the words can't change later. */
export function agreementText({ units, price, buyer, buyerName, sellerName, listing }: Offer, lenderName: string, now: Date) {
  const { loan, seller } = listing;
  const share = sharePercent(units, loan.units);
  const [next] = dueDates(loan).slice(Number(loan.received / loan.repayment));
  return `LOAF SALE AGREEMENT
${showDay(now)}

1. Who is in this sale
Seller: ${sellerName}
Seller's wallet: ${seller}
Buyer: ${buyerName}
Buyer's wallet: ${buyer}

2. What is sold
${count(units)} units of a loan of ${money(BigInt(loan.units) * 10_000_000n)}. That is ${share} of the loan.
Loan: ${loan.type}, secured by ${loan.securedBy}
Interest: ${percent(loan.rate)} a year
Loan number on Stellar: ${loan.id}
Fingerprint of the loan agreement: ${loan.fingerprint}

3. The price
The buyer pays ${money(price)} in USDC.
The seller pays Loaf's 1% fee of ${money(feeOf(price))} and receives ${money(price - feeOf(price))}.
The units and the money change hands at the same moment on Stellar. If either part fails, nothing moves.

4. What the buyer gets
${share} of every repayment that arrives after this sale. If every repayment arrives, that is ${money(shareOf(loan.repayment, units, loan.units))} ${EVERY[loan.every].each}, for ${repaymentsLeft(loan)} more repayments.
${next ? `The next repayment is due on ${showDay(next)}.` : ""}
Repayments that arrived before this sale belong to the seller.

5. If the borrower stops paying
The buyer can lose money. Each owner carries the loss in line with their share of the loan.
${lenderName}, who made the loan, chases missed payments for every owner. Whatever is recovered is split between the owners in line with their shares.

6. The papers
The trustee holds the original loan papers and has checked them. The buyer doesn't see the borrower's name.

7. Signing
Both sides sign with their Stellar wallets. Each signature covers this agreement, the loan, the units and the price. Changing any of them cancels both signatures.
This sale runs on Stellar's test network. No real money moves.
`;
}
