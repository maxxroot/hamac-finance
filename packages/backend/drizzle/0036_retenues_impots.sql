ALTER TABLE "transactions" ADD COLUMN "tax_for_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_tax_for_id_transactions_id_fk" FOREIGN KEY ("tax_for_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tx_tax_for_idx" ON "transactions" USING btree ("tax_for_id");--> statement-breakpoint
-- Reprise des données. Un revenu soumis à retenue s'enregistre au brut, et une ligne « Impôts » reliée (tax_for_id) débite
-- le total retenu, à la même date et sur le même compte.
-- 1. Paires déjà saisies ainsi (intérêts de crowdlending) : le revenu au brut et la ligne « Impôts » du même jour, du même
--    compte et du total retenu sont reliés un à un, sans changer aucun montant.
WITH inc AS (
  SELECT id, account_id, date, w, row_number() OVER (PARTITION BY account_id, date, w ORDER BY created_at, id) AS rn
  FROM (
    SELECT id, account_id, date, created_at,
      COALESCE(withheld_income_tax_cents, 0) + COALESCE(withheld_social_cents, 0) + COALESCE(withheld_foreign_cents, 0) AS w
    FROM transactions
    WHERE type IN ('interets', 'dividende') AND gross_cents IS NOT NULL AND abs(amount_cents - gross_cents) <= 1
  ) x
  WHERE w > 0
), tax AS (
  SELECT id, account_id, date, amount_cents, row_number() OVER (PARTITION BY account_id, date, amount_cents ORDER BY created_at, id) AS rn
  FROM transactions
  WHERE type = 'impots' AND tax_for_id IS NULL
)
UPDATE transactions SET tax_for_id = inc.id
FROM tax JOIN inc ON inc.account_id = tax.account_id AND inc.date = tax.date AND inc.w = tax.amount_cents AND inc.rn = tax.rn
WHERE transactions.id = tax.id;--> statement-breakpoint
-- 2. Revenus saisis au net avec leur détail (net = brut − retenues, à 2 centimes près) : une ligne « Impôts » reliée débite
--    les retenues…
INSERT INTO transactions (id, date, type, account_id, amount_cents, comment, tax_for_id)
SELECT gen_random_uuid()::text, i.date, 'impots', i.account_id, i.w,
  CASE WHEN i.comment <> '' THEN 'Impôts retenus à la source (' || i.comment || ')' ELSE 'Impôts retenus à la source' END, i.id
FROM (
  SELECT id, date, account_id, comment, amount_cents, gross_cents,
    COALESCE(withheld_income_tax_cents, 0) + COALESCE(withheld_social_cents, 0) + COALESCE(withheld_foreign_cents, 0) AS w
  FROM transactions
  WHERE type IN ('interets', 'dividende') AND gross_cents IS NOT NULL
) i
WHERE i.w > 0 AND abs(i.amount_cents - (i.gross_cents - i.w)) <= 2
  AND NOT EXISTS (SELECT 1 FROM transactions x WHERE x.tax_for_id = i.id);--> statement-breakpoint
-- 3. … et le revenu passe au brut.
UPDATE transactions SET amount_cents = gross_cents
WHERE gross_cents IS NOT NULL AND amount_cents <> gross_cents
  AND id IN (SELECT tax_for_id FROM transactions WHERE tax_for_id IS NOT NULL);
