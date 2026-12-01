import { roundCents } from "../base";

/**
 * Retenues prélevées par l'établissement sur un dividende ou des intérêts : acompte d'impôt (prélèvement forfaitaire
 * non libératoire, art. 117 quater et 125 A du CGI) et prélèvements sociaux. Le relevé donne soit le net crédité,
 * soit le brut annoncé (un coupon d'obligation) : on retrouve l'un à partir de l'autre avec les taux de l'établissement.
 */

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
