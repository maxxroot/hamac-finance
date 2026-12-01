/** Fichiers : mécanismes standard du navigateur. */
export function downloadText(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Choisit un fichier binaire (classeur xlsx…). */
export function pickBinaryFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    input.click();
  });
}

export function pickTextFile(accept: string): Promise<{ name: string; content: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      // Les relevés bancaires sont parfois en Windows-1252 : on tente l'UTF-8, sinon on relit en latin.
      const buf = await f.arrayBuffer();
      let text = new TextDecoder("utf-8").decode(buf);
      if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf);
      resolve({ name: f.name, content: text });
    };
    input.click();
  });
}

/**
 * Un tableur exécute une cellule qui commence par = + - @ (ou une tabulation, un retour) comme une formule :
 * un libellé de virement choisi par un tiers pourrait ainsi lancer un lien ou un calcul à l'ouverture du fichier.
 * Ces textes sont préfixés d'une apostrophe (recommandation OWASP « CSV Injection ») ; les nombres restent des nombres.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

type CsvValue = string | number | null | undefined;

export function toCsv(rows: CsvValue[][]): string {
  const text = (v: CsvValue): string => {
    if (v == null) return "";
    if (typeof v === "number") return String(v).replace(".", ",");
    return FORMULA_START.test(v) ? `'${v}` : v;
  };
  const cell = (v: CsvValue) => {
    const s = text(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}
