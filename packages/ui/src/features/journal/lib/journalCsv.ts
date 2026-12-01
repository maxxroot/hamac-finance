import { TX_LABELS, type Account, type Asset, type Transaction } from "@hamac/core";

/**
 * Lignes de l'export CSV du journal. Les retenues d'un revenu ont leur propre ligne « Impôts » : seul le brut est repris,
 * pour que la somme des montants reste juste.
 */
export function journalCsvRows(rows: readonly Transaction[], idx: { accountById: ReadonlyMap<string, Account>; assetById: ReadonlyMap<string, Asset> }) {
  return [
    ["Date", "Compte", "Opération", "Titre", "ISIN", "Montant", "Quantité", "Frais", "Brut", "Vers le compte", "Commentaire"],
    ...rows.map((t) => [
      t.date,
      idx.accountById.get(t.accountId)?.name,
      TX_LABELS[t.type],
      t.assetId ? idx.assetById.get(t.assetId)?.name : "",
      t.assetId ? idx.assetById.get(t.assetId)?.isin : "",
      t.amount,
      t.quantity,
      t.fee,
      t.gross,
      t.counterAccountId ? idx.accountById.get(t.counterAccountId)?.name : "",
      t.comment,
    ]),
  ];
}
