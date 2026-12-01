import { describe, expect, it } from "vitest";
import type { Asset, Transaction } from "../../model";
import { expectedCoupon } from ".";

// Montants fictifs.
const bond = (extra: Partial<Asset>): Asset => ({
  id: "oat", kind: "obligation", name: "OAT fictive", isin: null, symbol: null, priceSource: "modele", priceProvider: null, priceUrl: null, pricePath: null, classId: null, inAllocation: null, manualPrice: null, manualPriceDate: null,
  targetWeight: null, ter: null, couponRate: 0.03, maturityDate: "2030-05-25", couponFrequency: 1, nextCouponDate: null, issuer: null, bondKind: "etat", issuerCountry: null, archived: false, ...extra,
});
let n = 0;
const tx = (date: string, type: Transaction["type"], extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, date, type, accountId: "cto", assetId: "oat", counterAccountId: null, amount: 1000, quantity: null, fee: null, comment: "", ...extra,
});

describe("coupon attendu à la saisie", () => {
  const oat = bond({});
  const buys = [tx("2025-06-02", "achat", { quantity: 2000 }), tx("2026-01-10", "achat", { quantity: 1000 })];

  it("coupon du calendrier le plus proche, sur le nominal détenu la veille", () => {
    expect(expectedCoupon(buys, oat, "cto", "2026-05-27")).toEqual({ date: "2026-05-25", nominal: 3000, gross: 90, currency: "EUR" });
    // Saisi un peu avant la date : le même coupon.
    expect(expectedCoupon(buys, oat, "cto", "2026-05-20")?.date).toBe("2026-05-25");
  });

  it("aucun coupon prévu autour de la date, ou rien détenu la veille : null", () => {
    expect(expectedCoupon(buys, oat, "cto", "2026-09-01")).toBeNull();
    expect(expectedCoupon(buys, oat, "autre", "2026-05-27")).toBeNull();
    expect(expectedCoupon([tx("2026-05-25", "achat", { quantity: 1000 })], oat, "cto", "2026-05-27")).toBeNull();
  });

  it("titre en devise et coupon semestriel : brut dans la devise du titre", () => {
    const ust = bond({ couponRate: 0.04, maturityDate: "2030-05-31", couponFrequency: 2, currency: "USD" } as Partial<Asset>);
    expect(expectedCoupon([tx("2026-11-24", "achat", { quantity: 500 })], ust, "cto", "2026-12-01")).toEqual({ date: "2026-11-30", nominal: 500, gross: 10, currency: "USD" });
  });

  it("une vente avant le coupon réduit le nominal ; l'opération corrigée est ignorée", () => {
    const sale = tx("2026-03-01", "vente", { quantity: 1000 });
    expect(expectedCoupon([...buys, sale], oat, "cto", "2026-05-27")?.nominal).toBe(2000);
    expect(expectedCoupon([...buys, sale], oat, "cto", "2026-05-27", sale.id)?.nominal).toBe(3000);
  });
});
