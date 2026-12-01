import { formatEur, roundCents, type Transaction } from "@hamac/core";

type Income = Pick<Transaction, "gross" | "withheldIncomeTax" | "withheldSocial" | "withheldForeign">;

/** Total des retenues d'un revenu dont le détail fiscal est saisi ; null sans détail. */
export function withheldTotal(t: Income): number | null {
  if (t.gross == null) return null;
  return roundCents((t.withheldIncomeTax ?? 0) + (t.withheldSocial ?? 0) + (t.withheldForeign ?? 0));
}

/** Détail affiché au survol : « Brut 10,00 € − acompte 1,28 € − prélèvements sociaux 1,86 € ». */
export function withheldDetail(t: Income): string | null {
  if (t.gross == null) return null;
  const parts = [`Brut ${formatEur(t.gross)}`];
  if (t.withheldIncomeTax) parts.push(`acompte d'impôt ${formatEur(t.withheldIncomeTax)}`);
  if (t.withheldSocial) parts.push(`prélèvements sociaux ${formatEur(t.withheldSocial)}`);
  if (t.withheldForeign) parts.push(`retenue étrangère ${formatEur(t.withheldForeign)}`);
  return parts.join(" − ");
}
