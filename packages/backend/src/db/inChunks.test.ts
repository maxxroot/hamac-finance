import { describe, expect, it } from "vitest";
import { IN_CHUNK, inChunks } from "./inChunks";

describe("requêtes IN découpées", () => {
  it("paquets d'au plus IN_CHUNK valeurs, résultats mis bout à bout, rien pour une liste vide", async () => {
    const values = Array.from({ length: IN_CHUNK * 2 + 3 }, (_, i) => `v${i}`);
    const sizes: number[] = [];
    const out = await inChunks(values, async (part, marks) => {
      sizes.push(part.length);
      expect(marks.split(", ")).toHaveLength(part.length);
      return part;
    });
    expect(sizes).toEqual([IN_CHUNK, IN_CHUNK, 3]);
    expect(out).toEqual(values);
    expect(await inChunks([], async () => ["jamais"])).toEqual([]);
  });
});
