import { describe, expect, it } from "vitest";
import { withheldDetail } from "./withheld";

describe("retenues affichées dans le journal", () => {
  it("détail d'un revenu dont le brut est saisi", () => {
    const t = { gross: 10, withheldIncomeTax: 1.28, withheldSocial: 1.86, withheldForeign: null };
    expect(withheldDetail(t)?.replace(/ | /g, " ")).toBe("Brut 10,00 € − acompte d'impôt 1,28 € − prélèvements sociaux 1,86 €");
  });

  it("sans détail fiscal : rien", () => {
    expect(withheldDetail({})).toBeNull();
  });
});
