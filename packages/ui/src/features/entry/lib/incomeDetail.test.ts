import { describe, expect, it } from "vitest";
import type { Asset, Transaction } from "@hamac/core";
import { couponHint, fillDirection, fillIncome, fromGross, incomeWarning } from "./incomeDetail";

// Montants fictifs. Taux du prélèvement forfaitaire : 12,8 % d'acompte et 18,6 % de prélèvements sociaux.
const PFU = { incomeTax: 0.128, social: 0.186 };
const empty = { amount: null, gross: null, withheldIncomeTax: null, withheldSocial: null, withheldForeign: null };
const nbsp = (s: string | null) => s?.replace(/ | /g, " ");

describe("détail fiscal d'un revenu à la saisie", () => {
  it("le brut annoncé donne les retenues et le net crédité", () => {
    expect(fromGross(100, PFU)).toEqual({ gross: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0, amount: 68.6 });
  });

  it("calcule depuis le brut s'il est saisi, sinon depuis le net", () => {
    expect(fillDirection(empty)).toBeNull();
    expect(fillDirection({ ...empty, amount: 68.6 })).toBe("net");
    expect(fillDirection({ ...empty, amount: 100, gross: 100 })).toBe("brut");
    expect(fillIncome({ ...empty, amount: 100, gross: 100 }, PFU)).toMatchObject({ amount: 68.6 });
    expect(fillIncome({ ...empty, amount: 68.6 }, PFU)).toMatchObject({ amount: 68.6, gross: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6 });
  });

  it("montant égal au brut malgré des retenues : signalé, avec le net à saisir", () => {
    const w = nbsp(incomeWarning({ amount: 100, gross: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 }));
    expect(w).toContain("égal au brut");
    expect(w).toContain("68,60 €");
    expect(w).toContain("opération Impôts");
  });

  it("écart entre brut, retenues et montant : signalé ; cohérent : rien", () => {
    expect(nbsp(incomeWarning({ amount: 70, gross: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 }))).toContain("-1,40 €");
    expect(incomeWarning({ amount: 68.6, gross: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 })).toBeNull();
    expect(incomeWarning({ ...empty, amount: 50 })).toBeNull();
  });
});

describe("coupon prévu proposé à la saisie", () => {
  const ust = {
    id: "ust", kind: "obligation", name: "Trésor US fictif", isin: null, symbol: null, priceSource: "modele", priceProvider: null, priceUrl: null, pricePath: null, classId: null, inAllocation: null, manualPrice: null, manualPriceDate: null,
    targetWeight: null, ter: null, couponRate: 0.04, maturityDate: "2030-05-31", couponFrequency: 2, nextCouponDate: null, issuer: null, bondKind: "etat", issuerCountry: "US", currency: "USD", archived: false,
  } as unknown as Asset;
  const buy = { id: "a", date: "2026-11-24", type: "achat", accountId: "cto", assetId: "ust", counterAccountId: null, amount: 450, quantity: 500, fee: null, comment: "" } as Transaction;

  it("titre en devise : converti au taux du formulaire", () => {
    const hint = couponHint([buy], ust, "cto", "2026-12-01", undefined, 1.25);
    expect(hint?.grossEur).toBe(8);
    expect(nbsp(hint?.label ?? null)).toContain("Coupon prévu le 30/11/2026");
  });

  it("sans taux de change, autre titre ou autre compte : rien", () => {
    expect(couponHint([buy], ust, "cto", "2026-12-01", undefined, null)).toBeNull();
    expect(couponHint([buy], undefined, "cto", "2026-12-01", undefined, 1.25)).toBeNull();
    expect(couponHint([buy], ust, "pea", "2026-12-01", undefined, 1.25)).toBeNull();
  });
});
