import { describe, expect, it } from "vitest";

import { DAY, daysLate, dueDates, monthsLeft, mostForSale, nextDue, statusOf, usualRepayment } from "@/lib/loan";
import { dollars } from "@/lib/money";

const loan = { firstDue: "2027-01-31", every: "month" as const, repayments: 12, alreadyRepaid: 0, repayment: dollars(4_500), received: 0n };
const day = (date: Date) => date.toISOString().slice(0, 10);

describe("the schedule", () => {
  it("keeps to the end of short months", () => {
    expect(dueDates(loan).slice(0, 4).map(day)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(day(dueDates({ ...loan, firstDue: "2027-12-31" })[2])).toBe("2028-02-29");
  });

  it("leaves out repayments that were already made", () => {
    const later = { ...loan, alreadyRepaid: 3 };
    expect(dueDates(later)).toHaveLength(9);
    expect(day(dueDates(later)[0])).toBe("2027-04-30");
  });

  it("knows weeks and fortnights", () => {
    expect(day(dueDates({ ...loan, every: "week" })[5])).toBe("2027-03-07");
    expect(day(dueDates({ ...loan, every: "fortnight" })[1])).toBe("2027-02-14");
    expect(monthsLeft({ ...loan, every: "week", repayments: 26 })).toBe(6);
  });
});

describe("the status", () => {
  const due = nextDue(loan)!.getTime();
  const after = (days: number) => new Date(due + days * DAY + 1);

  it("is late after 5 days and in default after 90", () => {
    expect(statusOf(loan, after(-1))).toBe("active");
    expect(statusOf(loan, new Date(due + 5 * DAY))).toBe("active");
    expect(statusOf(loan, after(5))).toBe("late");
    expect(statusOf(loan, after(90))).toBe("default");
    expect(daysLate(loan, after(6))).toBe(6);
  });

  it("moves on only when a whole repayment has arrived", () => {
    expect(statusOf({ ...loan, received: dollars(4_499) }, after(6))).toBe("late");
    expect(statusOf({ ...loan, received: dollars(4_500) }, after(6))).toBe("active");
    expect(statusOf({ ...loan, received: dollars(54_000) }, after(6))).toBe("repaid");
  });
});

it("always leaves the lender 10%", () => {
  expect(mostForSale(50_000)).toBe(45_000);
  expect(mostForSale(1_005)).toBe(904);
});

it("works out a usual repayment", () => {
  expect(Math.round(usualRepayment(50_000, 1450, 12, "month"))).toBe(4_501);
});
