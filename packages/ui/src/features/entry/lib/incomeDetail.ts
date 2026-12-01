import { expectedCoupon, formatEur, formatMoney, grossFromNet, incomeWithheld, isForeign, netFromGross, roundCents, type Asset, type Transaction, type WithholdingRates } from "@hamac/core";
import { formatDate } from "@/shared/lib/numbers";

/**
 * Revenu saisi avec ses retenues à la source : le montant de l'opération est le brut, et les retenues (acompte d'impôt,
 * prélèvements sociaux, retenue étrangère) forment une ligne « Impôts » reliée, créée par le serveur. Un coupon d'obligation
 * est annoncé brut ; si l'on n'a que le net crédité, on retrouve le brut avec les taux de retenue de l'établissement.
 */
export interface IncomeFields {
  /** Le brut. */
  amount: number | null;
  withheldIncomeTax: number | null;
  withheldSocial: number | null;
  withheldForeign: number | null;
}

/** Brut connu : retenues aux taux de l'établissement. */
export function withholdingFromGross(gross: number, rates: WithholdingRates): IncomeFields {
  const s = netFromGross(gross, rates);
  return { amount: s.gross, withheldIncomeTax: s.incomeTax, withheldSocial: s.social, withheldForeign: 0 };
}

/** Seul le net crédité est connu : brut et retenues retrouvés avec les taux de l'établissement. */
export function withholdingFromNet(net: number, rates: WithholdingRates): IncomeFields {
  const g = grossFromNet(net, rates);
  return { amount: g.gross, withheldIncomeTax: g.incomeTax, withheldSocial: g.social, withheldForeign: 0 };
}

/** Ce qui arrive sur le compte : le brut moins les retenues ; null sans brut ou sans retenue. */
export function netCredited(d: IncomeFields): number | null {
  const withheld = incomeWithheld(d);
  return d.amount == null || withheld <= 0 ? null : roundCents(d.amount - withheld);
}

/** Brut à enregistrer : le montant, dès que des retenues sont notées (le serveur en tire la ligne « Impôts »). */
export const grossToStore = (d: IncomeFields): number | null => (incomeWithheld(d) > 0 ? d.amount : null);

export function incomeWarning(d: IncomeFields): string | null {
  const withheld = incomeWithheld(d);
  return d.amount != null && withheld > d.amount + 0.005 ? `Les retenues (${formatEur(withheld)}) dépassent le montant brut.` : null;
}

export interface CouponHint {
  /** Coupon brut en euros, au taux du jour pour un titre en devise. */
  grossEur: number;
  label: string;
}

/** Coupon brut prévu pour l'obligation choisie autour de la date saisie, converti en euros au taux du formulaire. */
export function couponHint(transactions: readonly Transaction[], asset: Asset | undefined, accountId: string, date: string, txId: string | undefined, rate: number | null): CouponHint | null {
  if (!asset || asset.kind !== "obligation") return null;
  const c = expectedCoupon(transactions, asset, accountId, date, txId);
  if (!c) return null;
  const foreign = isForeign(c.currency);
  if (foreign && !rate) return null;
  const grossEur = roundCents(foreign ? c.gross / rate! : c.gross);
  const inCurrency = foreign ? `${formatMoney(c.gross, c.currency)} soit ${formatEur(grossEur)}` : formatEur(grossEur);
  return { grossEur, label: `Coupon prévu le ${formatDate(c.date)} : ${inCurrency} brut, pour ${formatMoney(c.nominal, c.currency)} de nominal.` };
}
