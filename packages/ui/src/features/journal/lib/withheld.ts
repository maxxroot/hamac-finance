import { formatEur, type Transaction } from "@hamac/core";

type Income = Pick<Transaction, "gross" | "withheldIncomeTax" | "withheldSocial" | "withheldForeign">;

/** Détail affiché au survol du montant d'un revenu : « Brut 10,00 € − acompte 1,28 € − prélèvements sociaux 1,86 € ». La ligne « Impôts » reliée débite ces retenues. */
export function withheldDetail(t: Income): string | null {
  if (t.gross == null) return null;
  const parts = [`Brut ${formatEur(t.gross)}`];
  if (t.withheldIncomeTax) parts.push(`acompte d'impôt ${formatEur(t.withheldIncomeTax)}`);
  if (t.withheldSocial) parts.push(`prélèvements sociaux ${formatEur(t.withheldSocial)}`);
  if (t.withheldForeign) parts.push(`retenue étrangère ${formatEur(t.withheldForeign)}`);
  return parts.join(" − ");
}
