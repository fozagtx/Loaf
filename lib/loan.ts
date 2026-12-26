export type Status = "active" | "late" | "default" | "repaid";
export type Every = "month" | "fortnight" | "week";

/** In the same order as the contract's numbers. */
export const STATUSES: Status[] = ["active", "late", "default", "repaid"];

/** Loans are named by what they paid for, never by the borrower. */
export const LOAN_TYPES = ["Shop stock", "Delivery van", "Farm equipment", "Kitchen equipment", "Shop fit-out", "Workshop tools", "Property", "Working capital"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

export const EVERY: Record<Every, { each: string; paid: string }> = {
  month: { each: "each month", paid: "Paid monthly" },
  fortnight: { each: "every two weeks", paid: "Paid every two weeks" },
  week: { each: "each week", paid: "Paid weekly" },
};

export const DAY = 86_400_000;
const LATE_AFTER = 5 * DAY;
const DEFAULT_AFTER = 90 * DAY;

export const MOST_REPAYMENTS = 120;
export const SMALLEST_SALE = 100;
export const MOST_OWNERS = 20;

/** The most units a lender can sell, because they always keep 10%. */
export const mostForSale = (units: number) => units - Math.ceil(units / 10);

type Schedule = { firstDue: string; every: Every; repayments: number; alreadyRepaid: number };

/** The end of each due day that is still to come, as the contract keeps it. `firstDue` is "2027-01-31". */
export function dueDates({ firstDue, every, repayments, alreadyRepaid }: Schedule): Date[] {
  const [year, month, day] = firstDue.split("-").map(Number);
  const dates: Date[] = [];
  for (let i = alreadyRepaid; i < repayments; i++) {
    if (every === "month") {
      // The 31st becomes the 30th or 28th in a shorter month.
      const last = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
      dates.push(new Date(Date.UTC(year, month - 1 + i, Math.min(day, last), 23, 59, 59)));
    } else {
      dates.push(new Date(Date.UTC(year, month - 1, day + i * (every === "week" ? 7 : 14), 23, 59, 59)));
    }
  }
  return dates;
}

type Progress = Schedule & { repayment: bigint; received: bigint };

/** The next repayment that hasn't fully arrived, or null when the loan is repaid. */
export function nextDue(loan: Progress): Date | null {
  return dueDates(loan)[Number(loan.received / loan.repayment)] ?? null;
}

export const repaymentsLeft = (loan: Progress) => loan.repayments - loan.alreadyRepaid - Number(loan.received / loan.repayment);

/** Everything the borrower still has to repay. */
export const stillOwed = (loan: Progress) => loan.repayment * BigInt(loan.repayments - loan.alreadyRepaid) - loan.received;

/** What is still missing from the next repayment. */
export const dueNow = (loan: Progress) => (stillOwed(loan) > 0n ? loan.repayment - (loan.received % loan.repayment) : 0n);

/** The same rule as the contract: late after 5 days, default after 90. */
export function statusOf(loan: Progress, now = new Date()): Status {
  const due = nextDue(loan);
  if (!due) return "repaid";
  const overdue = now.getTime() - due.getTime();
  return overdue > DEFAULT_AFTER ? "default" : overdue > LATE_AFTER ? "late" : "active";
}

/** Whole days since the next repayment was due, or 0. */
export function daysLate(loan: Progress, now = new Date()) {
  const due = nextDue(loan);
  return due ? Math.max(0, Math.floor((now.getTime() - due.getTime()) / DAY)) : 0;
}

/** How many months of repayments are still to come. */
export function monthsLeft(loan: Progress) {
  const left = repaymentsLeft(loan);
  return Math.ceil({ month: left, fortnight: (left * 14) / 30.4, week: (left * 7) / 30.4 }[loan.every]);
}

export const monthsWords = (months: number) => (months === 1 ? "1 month" : `${months} months`);

/** What a yearly rate and a schedule say one repayment should be, to help the lender spot a typing mistake. */
export function usualRepayment(amount: number, rate: number, repayments: number, every: Every) {
  const each = rate / 10_000 / { month: 12, fortnight: 26, week: 52 }[every];
  return each ? (amount * each) / (1 - (1 + each) ** -repayments) : amount / repayments;
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const showDay = (date: Date) => day.format(date);

const minute = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const showTime = (date: Date) => `${minute.format(date)} UTC`;

/** "GB7K…4Q2X" */
export const shortWallet = (wallet: string) => `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
