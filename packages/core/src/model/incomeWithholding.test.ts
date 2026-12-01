import { describe, expect, it } from "vitest";
import { grossFromNet, incomeWithheld, netFromGross, withholdingTaxLine } from "./incomeWithholding";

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

  it("ligne « Impôts » d'un revenu : le total retenu, même date et même compte ; rien sans retenue", () => {
    const coupon = { type: "interets" as const, date: "2026-11-30", accountId: "cto", comment: "Coupon", withheldIncomeTax: 1.28, withheldSocial: 1.86, withheldForeign: 0.1 };
    expect(incomeWithheld(coupon)).toBe(3.24);
    expect(withholdingTaxLine(coupon)).toEqual({ type: "impots", date: "2026-11-30", accountId: "cto", amount: 3.24, comment: "Impôts retenus à la source (Coupon)" });
    expect(withholdingTaxLine({ ...coupon, comment: "", withheldForeign: null })?.comment).toBe("Impôts retenus à la source");
    expect(withholdingTaxLine({ ...coupon, withheldIncomeTax: 0, withheldSocial: 0, withheldForeign: null })).toBeNull();
    expect(withholdingTaxLine({ ...coupon, type: "versement" })).toBeNull();
  });
});
