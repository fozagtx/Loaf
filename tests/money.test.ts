import { describe, expect, it } from "vitest";

import { dollars, feeOf, money, priceOf, readCount, readMoney, readRate, sharePercent, shareOf, usdc } from "@/lib/money";

describe("money", () => {
  it("shows whole dollars without cents and never rounds up", () => {
    expect(money(dollars(19_600))).toBe("$19,600");
    expect(money(dollars(5) + 5_000_000n)).toBe("$5.50");
    expect(money(19_999_999n)).toBe("$1.99");
    expect(usdc(dollars(12_000))).toBe("12,000");
  });

  it("reads what people type", () => {
    expect(readMoney("19,600")).toBe(dollars(19_600));
    expect(readMoney("$ 4500.5")).toBe(45_005_000_000n);
    for (const wrong of ["", "0", "-5", "1.234", "ten", "1e5"]) expect(readMoney(wrong)).toBeNull();
    expect(readCount("20,000")).toBe(20_000);
    expect(readCount("0")).toBeNull();
    expect(readRate("14.5%")).toBe(1450);
    expect(readRate("101")).toBeNull();
  });

  it("gets the worked example right", () => {
    const price = dollars(19_600);
    expect(feeOf(price)).toBe(dollars(196));
    expect(price - feeOf(price)).toBe(dollars(19_404));
    expect(sharePercent(20_000, 50_000)).toBe("40%");
    expect(shareOf(dollars(4_500), 20_000, 50_000)).toBe(dollars(1_800));
  });

  it("prices part of a listing at the same rate, up to the next cent", () => {
    const listing = { units: 20_000, price: dollars(19_600) };
    expect(priceOf(listing, 20_000)).toBe(dollars(19_600));
    expect(priceOf(listing, 10_000)).toBe(dollars(9_800));
    expect(priceOf({ units: 300, price: dollars(100) }, 100)).toBe(333_400_000n);
  });
});
