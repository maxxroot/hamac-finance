import { describe, expect, it } from "vitest";
import { grossFromNet, netFromGross } from "./incomeWithholding";

describe("retenues d'un établissement", () => {
  it("retrouve le brut à partir du net", () => {
    expect(grossFromNet(87.2, { incomeTax: 0.128, social: 0 })).toEqual({ gross: 100, incomeTax: 12.8, social: 0 });
    expect(grossFromNet(100, { incomeTax: 0, social: 0 })).toEqual({ gross: 100, incomeTax: 0, social: 0 });
  });

  it("retrouve le net à partir du brut annoncé (coupon d'obligation, PFU 12,8 % + 18,6 %)", () => {
    expect(netFromGross(100, { incomeTax: 0.128, social: 0.186 })).toEqual({ gross: 100, incomeTax: 12.8, social: 18.6, net: 68.6 });
    // Coupon fictif de 9,96 € : chaque retenue est arrondie, le net est le reste exact.
    expect(netFromGross(9.96, { incomeTax: 0.128, social: 0.186 })).toEqual({ gross: 9.96, incomeTax: 1.27, social: 1.85, net: 6.84 });
    expect(netFromGross(50, { incomeTax: 0, social: 0 })).toEqual({ gross: 50, incomeTax: 0, social: 0, net: 50 });
  });
});
