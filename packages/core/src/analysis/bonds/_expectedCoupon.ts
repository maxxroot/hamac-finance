import { addDays, currencyOf, daysBetween, roundCents, type IsoDate } from "../../base";
import { remainingFlows } from "../../investments";
import type { Asset, Transaction } from "../../model";
import { bondTerms } from "../../portfolio";
import { couponWindow } from "./_coupons";

export interface ExpectedCoupon {
  /** Date du coupon prévu par le calendrier. */
  date: IsoDate;
  /** Nominal détenu la veille, dans la devise du titre. */
  nominal: number;
  /** Coupon brut, dans la devise du titre (à convertir au taux du jour du versement). */
  gross: number;
  currency: string;
}

/**
 * Coupon brut prévu pour une ligne (compte × obligation) autour de la date où il est saisi : le coupon du calendrier
 * le plus proche dans la fenêtre de rapprochement, sur le nominal détenu la veille. Sert à pré-remplir la saisie
 * d'un coupon, que l'établissement annonce brut. Null hors calendrier ou sans nominal détenu.
 */
export function expectedCoupon(transactions: readonly Transaction[], asset: Asset, accountId: string, date: IsoDate, excludeId?: string): ExpectedCoupon | null {
  const terms = bondTerms(asset);
  if (!terms) return null;
  const moves: Array<{ date: IsoDate; qty: number }> = [];
  for (const tx of transactions) {
    if (tx.accountId !== accountId || tx.id === excludeId) continue;
    if (tx.assetId === asset.id && tx.quantity) {
      if (tx.type === "achat") moves.push({ date: tx.date, qty: tx.quantity });
      if (tx.type === "vente" || tx.type === "arbitrage") moves.push({ date: tx.date, qty: -tx.quantity });
    }
    if (tx.type === "arbitrage" && tx.counterAssetId === asset.id && tx.counterQuantity) moves.push({ date: tx.date, qty: tx.counterQuantity });
  }
  const first = moves.map((m) => m.date).sort()[0];
  if (!first) return null;
  // Saisi entre `before` jours avant et `after` jours après le coupon : le coupon tombe dans la fenêtre inverse.
  const { before, after } = couponWindow(terms);
  const from = addDays(date, -after);
  const to = addDays(date, before);
  const flow = remainingFlows(terms, first)
    .filter((f) => f.date >= from && f.date <= to)
    .sort((a, b) => Math.abs(daysBetween(a.date, date)) - Math.abs(daysBetween(b.date, date)))[0];
  if (!flow) return null;
  const nominal = moves.filter((m) => m.date < flow.date).reduce((s, m) => s + m.qty, 0);
  const couponPart = flow.date === terms.maturityDate ? flow.amount - 1 : flow.amount;
  if (nominal <= 1e-9 || couponPart <= 0) return null;
  return { date: flow.date, nominal, gross: roundCents(couponPart * nominal), currency: currencyOf(asset) };
}
