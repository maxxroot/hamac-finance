import { parseAmount, parseDate } from "./csv";
import { ISIN_PATTERN } from "./isin";
import type { StatementLine } from "./statementImport";

/** Lecture des relevés OFX (banque et titres), ramenés aux lignes communes de l'import. */

const leaf = (block: string, tag: string): string | null => {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  return m ? decodeEntities(m[1]!.trim()) : null;
};

/**
 * Contenu de chaque bloc `<TAG>…</TAG>`, en un seul passage. Une expression `<TAG>([\s\S]*?)</TAG>` coûte
 * un temps quadratique sur un fichier piégé (des milliers d'ouvrantes sans fermante) et bloquerait le serveur.
 */
function blocks(text: string, tag: string): string[] {
  const open = new RegExp(`<${tag}>`, "gi");
  const close = new RegExp(`</${tag}>`, "gi");
  const out: string[] = [];
  for (;;) {
    if (!open.exec(text)) return out;
    close.lastIndex = open.lastIndex;
    const end = close.exec(text);
    // Sans fermante après cette ouvrante, les suivantes n'en ont pas non plus.
    if (!end) return out;
    out.push(text.slice(open.lastIndex, end.index));
    open.lastIndex = close.lastIndex;
  }
}

const decodeEntities = (s: string) => s.replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&apos;/gi, "'").replace(/&amp;/gi, "&");

function ofxDate(s: string | null): string | null {
  const m = s ? /^(\d{4})(\d{2})(\d{2})/.exec(s) : null;
  return m ? parseDate(`${m[1]}-${m[2]}-${m[3]}`) : null;
}

const OFX_TYPE_HINTS: Record<string, string> = { INT: "intérêts", DIV: "dividende", FEE: "frais", SRVCHG: "frais" };

export function parseOfx(text: string): { lines: StatementLine[]; accountRef: string | null } {
  const securities = new Map<string, string>();
  for (const info of blocks(text, "SECINFO")) {
    const id = leaf(info, "UNIQUEID");
    const name = leaf(info, "SECNAME");
    if (id && name) securities.set(id, name);
  }
  const lines: StatementLine[] = [];
  // Mouvements d'espèces (relevé bancaire, ou compte espèces d'un relevé de titres).
  for (const t of blocks(text, "STMTTRN")) {
    const name = leaf(t, "NAME") ?? "";
    const memo = leaf(t, "MEMO") ?? "";
    const label = name && memo && !memo.includes(name) && !name.includes(memo) ? `${name} ${memo}` : memo.length > name.length ? memo : name;
    lines.push({ date: ofxDate(leaf(t, "DTPOSTED")), amount: parseAmount(leaf(t, "TRNAMT") ?? ""), label, typeHint: OFX_TYPE_HINTS[(leaf(t, "TRNTYPE") ?? "").toUpperCase()] ?? "", quantity: null, isin: null, assetName: null, fee: null });
  }
  // Opérations sur titres.
  const trades: Array<[string, string]> = ["BUYSTOCK", "BUYMF", "BUYOTHER", "BUYDEBT"].map((t) => [t, "achat"] as [string, string]);
  trades.push(...["SELLSTOCK", "SELLMF", "SELLOTHER", "SELLDEBT"].map((t) => [t, "vente"] as [string, string]), ["INCOME", ""]);
  for (const [tag, hint] of trades) {
    for (const t of blocks(text, tag)) {
      const id = leaf(t, "UNIQUEID");
      const income = (leaf(t, "INCOMETYPE") ?? "").toUpperCase();
      const units = parseAmount(leaf(t, "UNITS") ?? "");
      const commission = parseAmount(leaf(t, "COMMISSION") ?? "");
      lines.push({
        date: ofxDate(leaf(t, "DTTRADE")),
        amount: parseAmount(leaf(t, "TOTAL") ?? ""),
        label: leaf(t, "MEMO") ?? (id ? (securities.get(id) ?? id) : ""),
        typeHint: hint || (income === "DIV" ? "dividende" : income === "INTEREST" ? "intérêts" : ""),
        quantity: units == null ? null : Math.abs(units),
        isin: id && ISIN_PATTERN.test(id) ? id : null,
        assetName: id ? (securities.get(id) ?? null) : null,
        fee: commission == null ? null : Math.abs(commission),
      });
    }
  }
  const account = leaf(text, "ACCTID");
  // Quatre derniers caractères : assez pour reconnaître le compte, sans conserver son numéro.
  return { lines, accountRef: account ? account.slice(-4) : null };
}
