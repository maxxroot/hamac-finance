import type { WithholdingRates } from "@hamac/core";
import { Button } from "@/shared/components/ui";
import { Field, FormGrid, MoneyInput } from "@/shared/components/form";
import { fillDirection, fillIncome, fromGross, incomeWarning, type CouponHint, type IncomeFields } from "@/features/entry/lib/incomeDetail";

/**
 * Détail fiscal d'un dividende ou d'intérêts, repris dans le récapitulatif fiscal. Le montant de l'opération reste
 * ce qui est crédité sur le compte ; le calcul part du brut s'il est saisi (et met le net dans le montant), sinon du net.
 */
export function TaxDetailFields({
  draft,
  onChange,
  error,
  rates,
  coupon,
}: {
  draft: IncomeFields;
  onChange: (patch: Partial<IncomeFields>) => void;
  error: string | null;
  /** Taux de retenue de l'établissement ; null si inconnus. */
  rates: WithholdingRates | null;
  /** Coupon prévu par le calendrier de l'obligation choisie. */
  coupon: CouponHint | null;
}) {
  const dir = fillDirection(draft);
  const warning = incomeWarning(draft);
  return (
    <div className="rounded-xl border border-line bg-surface-2/40 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Détail fiscal (facultatif)</h3>
          <p className="text-xs text-fg-faint">Tel qu'indiqué sur le relevé. Saisissez le brut : retenues et net crédité se calculent.</p>
        </div>
        {rates && dir && (
          <Button type="button" variant="ghost" className="h-7 text-xs" onClick={() => onChange(fillIncome(draft, rates) ?? {})}>
            {dir === "brut" ? "Calculer retenues et net" : "Calculer le brut d'après le net"}
          </Button>
        )}
      </div>
      {coupon && (
        <p className="mb-3 text-xs text-fg-muted">
          {coupon.label}{" "}
          {rates && (
            <button type="button" className="cursor-pointer font-medium text-accent underline-offset-2 hover:underline" onClick={() => onChange(fromGross(coupon.grossEur, rates))}>
              Reprendre ce coupon
            </button>
          )}
        </p>
      )}
      <FormGrid>
        <Field label="Revenu brut" error={error}>
          {(id) => <MoneyInput id={id} value={draft.gross} onChange={(v) => onChange({ gross: v })} />}
        </Field>
        <Field label="Acompte d'impôt retenu">{(id) => <MoneyInput id={id} value={draft.withheldIncomeTax} onChange={(v) => onChange({ withheldIncomeTax: v })} />}</Field>
        <Field label="Prélèvements sociaux retenus">{(id) => <MoneyInput id={id} value={draft.withheldSocial} onChange={(v) => onChange({ withheldSocial: v })} />}</Field>
        <Field label="Retenue à l'étranger">{(id) => <MoneyInput id={id} value={draft.withheldForeign} onChange={(v) => onChange({ withheldForeign: v })} />}</Field>
      </FormGrid>
      {warning && <p className="mt-3 text-xs text-warning">{warning}</p>}
    </div>
  );
}
