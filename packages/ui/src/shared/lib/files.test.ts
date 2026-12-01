import { describe, expect, it } from "vitest";
import { toCsv } from "./files";

describe("export CSV", () => {
  it("un texte qui ressemble à une formule est neutralisé ; les nombres négatifs restent des nombres", () => {
    const csv = toCsv([["=HYPERLINK(\"https://x\")", "+33 6", "-note", "@SUM(A1)", "VIR SALAIRE", -12.5, 3]]).slice(1);
    expect(csv).toBe(`"'=HYPERLINK(""https://x"")";'+33 6;'-note;'@SUM(A1);VIR SALAIRE;-12,5;3`);
  });
});
