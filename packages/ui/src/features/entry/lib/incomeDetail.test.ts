import { describe, expect, it } from "vitest";
import type { Asset, Transaction } from "@hamac/core";
import { couponHint, grossToStore, incomeWarning, netCredited, withholdingFromGross, withholdingFromNet } from "./incomeDetail";

// Montants fictifs. Taux du prélèvement forfaitaire : 12,8 % d'acompte et 18,6 % de prélèvements sociaux.
const PFU = { incomeTax: 0.128, social: 0.186 };
const nbsp = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, " ");

describe("revenu saisi au brut avec ses retenues", () => {
  it("le brut donne les retenues ; le net seul redonne le brut", () => {
    expect(withholdingFromGross(100, PFU)).toEqual({ amount: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 });
    expect(withholdingFromNet(68.6, PFU)).toEqual({ amount: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 });
  });

  it("net crédité affiché, brut enregistré dès qu'il y a des retenues", () => {
    const d = { amount: 9.97, withheldIncomeTax: 1.28, withheldSocial: 1.86, withheldForeign: null };
    expect(netCredited(d)).toBe(6.83);
    expect(grossToStore(d)).toBe(9.97);
    const none = { ...d, withheldIncomeTax: 0, withheldSocial: 0 };
    expect(netCredited(none)).toBeNull();
    expect(grossToStore(none)).toBeNull();
  });

  it("retenues supérieures au brut : signalé", () => {
    expect(nbsp(incomeWarning({ amount: 10, withheldIncomeTax: 8, withheldSocial: 4, withheldForeign: 0 }))).toContain("12,00 €");
    expect(incomeWarning({ amount: 100, withheldIncomeTax: 12.8, withheldSocial: 18.6, withheldForeign: 0 })).toBeNull();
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
