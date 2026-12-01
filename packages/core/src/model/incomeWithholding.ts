import { roundCents } from "../base";
import type { Transaction } from "./domain";

/**
 * Retenues prélevées par l'établissement sur un dividende ou des intérêts : acompte d'impôt (prélèvement forfaitaire
 * non libératoire, art. 117 quater et 125 A du CGI) et prélèvements sociaux. Le relevé donne soit le net crédité,
 * soit le brut annoncé (un coupon d'obligation) : on retrouve l'un à partir de l'autre avec les taux de l'établissement.
 *
 * Au journal, un revenu soumis à retenue s'enregistre au brut, et ses retenues forment une ligne « Impôts » reliée
 * (`taxForId`), créée et tenue à jour par le serveur : même écriture pour un coupon, un dividende ou des intérêts
 * de crowdlending, comme sur le relevé d'une plateforme qui crédite le brut puis débite les impôts.
 */

type Withheld = Pick<Transaction, "withheldIncomeTax" | "withheldSocial" | "withheldForeign">;

/** Total retenu à la source sur un revenu : acompte d'impôt, prélèvements sociaux et retenue étrangère. */
export const incomeWithheld = (t: Withheld): number => roundCents((t.withheldIncomeTax ?? 0) + (t.withheldSocial ?? 0) + (t.withheldForeign ?? 0));

export const isIncomeType = (type: Transaction["type"]): boolean => type === "dividende" || type === "interets";

/** Ce qu'un revenu a crédité sur le compte : le brut moins les retenues que débite sa ligne « Impôts » reliée. */
export const incomeNet = (t: Pick<Transaction, "amount" | "gross"> & Withheld): number => roundCents(t.amount - (t.gross != null ? incomeWithheld(t) : 0));

export const TAX_LINE_COMMENT = "Impôts retenus à la source";

/** Ligne « Impôts » qu'entraîne un revenu soumis à retenue : même date, même compte, le total retenu ; null sans retenue. */
export function withholdingTaxLine(income: Pick<Transaction, "type" | "date" | "accountId" | "comment"> & Withheld): Pick<Transaction, "type" | "date" | "accountId" | "amount" | "comment"> | null {
  const amount = incomeWithheld(income);
  if (!isIncomeType(income.type) || amount <= 0) return null;
  return { type: "impots", date: income.date, accountId: income.accountId, amount, comment: income.comment ? `${TAX_LINE_COMMENT} (${income.comment})` : TAX_LINE_COMMENT };
}

export interface WithholdingRates {
  incomeTax: number;
  social: number;
}

export interface IncomeSplit {
  gross: number;
  incomeTax: number;
  social: number;
  /** Ce qui arrive sur le compte : le brut moins les deux retenues. */
  net: number;
}

/** Brut et retenues d'un revenu dont on connaît le net crédité. */
export function grossFromNet(net: number, rates: WithholdingRates): { gross: number; incomeTax: number; social: number } {
  const gross = roundCents(net / (1 - rates.incomeTax - rates.social));
  return { gross, incomeTax: roundCents(gross * rates.incomeTax), social: roundCents(gross * rates.social) };
}

/** Retenues et net d'un revenu dont on connaît le brut : chaque retenue est arrondie au centime, le net en découle. */
export function netFromGross(gross: number, rates: WithholdingRates): IncomeSplit {
  const incomeTax = roundCents(gross * rates.incomeTax);
  const social = roundCents(gross * rates.social);
  return { gross, incomeTax, social, net: roundCents(gross - incomeTax - social) };
}
