/** USDC is kept as a whole number with 7 decimal places, the way Stellar keeps it. */
export const USDC = 10_000_000n;
const CENT = 100_000n;

export const dollars = (whole: number) => BigInt(whole) * USDC;

const whole = new Intl.NumberFormat("en-US");

/** "$19,600", or "$19,600.50" when there are cents. Anything under a cent is dropped, so it never promises too much. */
export function money(amount: bigint) {
  return `$${usdc(amount)}`;
}

/** The same number without the dollar sign: "19,600". */
export function usdc(amount: bigint) {
  const cents = amount / CENT;
  const rest = cents % 100n;
  return whole.format(cents / 100n) + (rest ? `.${String(rest).padStart(2, "0")}` : "");
}

export const count = (n: number) => whole.format(n);

/** Reads "19,600" or "$19,600.50". Null when it isn't an amount above zero. */
export function readMoney(text: string): bigint | null {
  const match = /^\$?(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.replaceAll(/[,\s]/g, ""));
  if (!match) return null;
  const amount = BigInt(match[1]) * USDC + BigInt((match[2] ?? "").padEnd(2, "0")) * CENT;
  return amount > 0n ? amount : null;
}

/** Reads a whole number above zero, such as "20,000". */
export function readCount(text: string): number | null {
  const plain = text.replaceAll(/[,\s]/g, "");
  return /^\d{1,9}$/.test(plain) && Number(plain) > 0 ? Number(plain) : null;
}

/** Reads "14.5" or "14.5%" as 1450, in hundredths of a percent. */
export function readRate(text: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?%?$/.exec(text.trim());
  if (!match) return null;
  const rate = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return rate <= 10_000 ? rate : null;
}

export const percent = (hundredths: number) => `${Number((hundredths / 100).toFixed(2))}%`;

/** What part of the loan some units are: 20,000 of 50,000 is "40%". */
export function sharePercent(units: number, all: number) {
  const share = (units / all) * 100;
  if (share > 0 && share < 0.1) return "less than 0.1%";
  return `${Number(share.toFixed(1))}%`;
}

/** An owner's part of an amount. The contract rounds down in the same way. */
export const shareOf = (amount: bigint, units: number, all: number) => (amount * BigInt(units)) / BigInt(all);

/** The seller pays 1% of the price. */
export const feeOf = (price: bigint) => price / 100n;

/** The price of some of a listing's units, rounded up to a cent. */
export function priceOf(listing: { units: number; price: bigint }, units: number) {
  const exact = listing.price * BigInt(units);
  const each = BigInt(listing.units) * CENT;
  return ((exact + each - 1n) / each) * CENT;
}
