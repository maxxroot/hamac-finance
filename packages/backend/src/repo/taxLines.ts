import { TAX_LINE_COMMENT, isIncomeType, type TxType } from "@hamac/core";
import type { RawDb } from "../db/driver";
import { newId, nowIso } from "../db/units";

/**
 * Ligne « Impôts » reliée à un revenu (`tax_for_id`) : un dividende ou des intérêts soumis à retenue s'enregistrent au
 * brut, et cette ligne débite le total retenu, à la même date et sur le même compte (`withholdingTaxLine` de @hamac/core).
 * Le serveur la crée, la met à jour ou la supprime après chaque écriture d'un revenu, quel que soit le chemin
 * (saisie, assistant, import de plateforme). À appeler dans la transaction SQL de l'écriture.
 */

interface IncomeRow {
  id: string;
  date: string;
  type: string;
  account_id: string;
  comment: string;
  withheld: string | number;
}

const taxComment = (income: string) => (income ? `${TAX_LINE_COMMENT} (${income})` : TAX_LINE_COMMENT);

export async function syncTaxLine(raw: RawDb, incomeId: string): Promise<void> {
  const income = await raw.get<IncomeRow>(
    `SELECT id, date, type, account_id, comment,
       COALESCE(withheld_income_tax_cents, 0) + COALESCE(withheld_social_cents, 0) + COALESCE(withheld_foreign_cents, 0) AS withheld
     FROM transactions WHERE id = ?`,
    [incomeId],
  );
  const withheld = income ? Number(income.withheld) : 0;
  const linked = await raw.get<{ id: string }>("SELECT id FROM transactions WHERE tax_for_id = ?", [incomeId]);
  if (!income || !isIncomeType(income.type as TxType) || withheld <= 0) {
    if (linked) await raw.run("DELETE FROM transactions WHERE id = ?", [linked.id]);
    return;
  }
  if (linked) {
    await raw.run("UPDATE transactions SET date = ?, account_id = ?, amount_cents = ?, updated_at = ? WHERE id = ?", [income.date, income.account_id, withheld, nowIso(), linked.id]);
    return;
  }
  // Une ligne « Impôts » déjà saisie à la main pour ces retenues (même jour, même compte, même montant) est reprise,
  // plutôt que doublée.
  const manual = await raw.get<{ id: string }>(
    "SELECT id FROM transactions WHERE type = 'impots' AND tax_for_id IS NULL AND account_id = ? AND date = ? AND amount_cents = ? ORDER BY created_at, id LIMIT 1",
    [income.account_id, income.date, withheld],
  );
  if (manual) await raw.run("UPDATE transactions SET tax_for_id = ?, updated_at = ? WHERE id = ?", [incomeId, nowIso(), manual.id]);
  else await raw.run("INSERT INTO transactions (id, date, type, account_id, amount_cents, comment, tax_for_id) VALUES (?, ?, 'impots', ?, ?, ?, ?)", [newId(), income.date, income.account_id, withheld, taxComment(income.comment), incomeId]);
}

export const LINKED_TAX_LINE = "Cette ligne « Impôts » débite les retenues d'un revenu : elle suit ce revenu. Modifiez ou supprimez le revenu.";

/** Ligne « Impôts » reliée : elle suit son revenu et ne se modifie ni ne se supprime seule. */
export async function isLinkedTaxLine(raw: RawDb, id: string): Promise<boolean> {
  return !!(await raw.get("SELECT 1 AS x FROM transactions WHERE id = ? AND tax_for_id IS NOT NULL", [id]));
}
