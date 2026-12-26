/** What the trustee ticks off before a loan can be sold. */
export const CHECKS = { papers: "The original papers are here", borrower: "The borrower confirmed the loan", numbers: "The numbers match the agreement" } as const;
export type Check = keyof typeof CHECKS;
