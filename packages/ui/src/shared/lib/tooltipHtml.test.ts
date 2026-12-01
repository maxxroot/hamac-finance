import { describe, expect, it } from "vitest";
import { escapeHtml, tooltipRow, tooltipTitle } from "./tooltipHtml";

describe("info-bulles des graphiques", () => {
  it("un libellé venu des données est affiché comme du texte, jamais interprété", () => {
    const name = `<img src=x onerror="alert(1)">Titre & Cie`;
    expect(escapeHtml(name)).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;Titre &amp; Cie");
    expect(tooltipRow("#000", name, "1 000 €")).not.toContain("<img");
    expect(tooltipTitle("#999", name)).not.toContain("<img");
  });

  it("l'icône, produite par l'application, reste du HTML", () => {
    expect(tooltipRow(null, "France", "10 %", `<img src="/fr.svg" alt="">`)).toContain(`<img src="/fr.svg" alt="">France`);
  });
});
