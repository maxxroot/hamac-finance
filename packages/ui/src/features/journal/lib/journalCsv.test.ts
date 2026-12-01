import { describe, expect, it } from "vitest";
import type { Account, Transaction } from "@hamac/core";
import { journalCsvRows } from "./journalCsv";

describe("export CSV du journal", () => {
  it("le revenu au brut et sa ligne « Impôts » à part : pas de colonne de retenues qui ferait double compte", () => {
    const base = { accountId: "cto", assetId: null, counterAccountId: null, quantity: null, fee: null };
    const rows: Transaction[] = [
      { ...base, id: "c", date: "2026-11-30", type: "interets", amount: 9.97, gross: 9.97, withheldIncomeTax: 1.28, withheldSocial: 1.86, comment: "Coupon" },
      { ...base, id: "i", date: "2026-11-30", type: "impots", amount: 3.14, taxForId: "c", comment: "Impôts retenus à la source (Coupon)" },
    ];
    const accountById = new Map([["cto", { id: "cto", name: "CTO fictif" } as Account]]);
    const out = journalCsvRows(rows, { accountById, assetById: new Map() });
    expect(out[0]).not.toContain("Retenues");
    expect(out[1]).toEqual(["2026-11-30", "CTO fictif", "Intérêts / coupon", "", "", 9.97, null, null, 9.97, "", "Coupon"]);
    expect(out[2]?.[5]).toBe(3.14);
  });
});
