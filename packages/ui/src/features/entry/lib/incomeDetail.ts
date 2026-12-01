import { expectedCoupon, formatEur, formatMoney, grossFromNet, isForeign, netFromGross, roundCents, type Asset, type Transaction, type WithholdingRates } from "@hamac/core";
import { formatDate } from "@/shared/lib/numbers";

/**
 * Détail fiscal d'un dividende ou d'intérêts saisi dans le formulaire : le montant crédité (net) et, facultatifs,
 * le brut et les retenues. Un coupon d'obligation est annoncé brut : on part du brut pour trouver le net, ou du net
 * reçu pour retrouver le brut, avec les taux de retenue de l'établissement.
 */
export interface IncomeFields {
  amount: number | null;
  gross: number | null;
  withheldIncomeTax: number | null;
  withheldSocial: number | null;
  withheldForeign: number | null;
}

const withheldOf = (d: IncomeFields) => (d.withheldIncomeTax ?? 0) + (d.withheldSocial ?? 0) + (d.withheldForeign ?? 0);

/** Brut connu : retenues aux taux de l'établissement, et le net devient le montant crédité. */
export function fromGross(gross: number, rates: WithholdingRates): IncomeFields {
  const s = netFromGross(gross, rates);
  return { gross: s.gross, withheldIncomeTax: s.incomeTax, withheldSocial: s.social, withheldForeign: 0, amount: s.net };
}

/** Sens du calcul proposé : depuis le brut s'il est saisi (le relevé l'annonce), sinon depuis le net reçu. */
export function fillDirection(d: IncomeFields): "brut" | "net" | null {
  if (d.gross != null && d.gross > 0) return "brut";
  if (d.amount != null && d.amount > 0) return "net";
  return null;
}

/** Remplit le détail d'après les taux, dans le sens de `fillDirection`. */
export function fillIncome(d: IncomeFields, rates: WithholdingRates): IncomeFields | null {
  const dir = fillDirection(d);
  if (dir === "brut") return fromGross(d.gross!, rates);
  if (dir === "net") {
    const g = grossFromNet(d.amount!, rates);
    return { amount: d.amount, gross: g.gross, withheldIncomeTax: g.incomeTax, withheldSocial: g.social, withheldForeign: 0 };
  }
  return null;
}

/**
 * Ce qui cloche entre le montant crédité et le détail. Montant égal au brut malgré des retenues : soit le brut a été
 * saisi comme montant, soit l'établissement débite les retenues à part (une opération Impôts doit alors exister).
 */
export function incomeWarning(d: IncomeFields): string | null {
  if (d.gross == null || d.amount == null) return null;
  const withheld = roundCents(withheldOf(d));
  if (withheld > 0 && Math.abs(d.gross - d.amount) < 0.02) {
    return `Le montant crédité est égal au brut. Si l'établissement a versé le net, saisissez ${formatEur(roundCents(d.gross - withheld))} ; s'il a débité les ${formatEur(withheld)} de retenues à part, saisissez aussi une opération Impôts.`;
  }
  const gap = roundCents(d.gross - withheld - d.amount);
  return Math.abs(gap) >= 0.02 ? `Le brut moins les retenues diffère du montant crédité de ${formatEur(gap)}.` : null;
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
