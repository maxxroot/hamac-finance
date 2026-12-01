import { useState } from "react";
import { formatEur, type WithholdingRates } from "@hamac/core";
import { Button } from "@/shared/components/ui";
import { Field, FormGrid, MoneyInput } from "@/shared/components/form";
import { incomeWarning, netCredited, withholdingFromGross, withholdingFromNet, type CouponHint, type IncomeFields } from "@/features/entry/lib/incomeDetail";

/**
 * Retenues à la source d'un dividende ou d'intérêts, reprises dans le récapitulatif fiscal. Le montant de l'opération est
 * le brut ; les retenues notées ici sont débitées par une ligne « Impôts » reliée au revenu, créée à l'enregistrement.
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
  const [net, setNet] = useState<number | null>(null);
  const credited = netCredited(draft);
  const warning = incomeWarning(draft);
  return (
    <div className="rounded-xl border border-line bg-surface-2/40 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Retenues à la source (facultatif)</h3>
          <p className="text-xs text-fg-faint">Telles qu'indiquées sur le relevé. Elles forment une ligne « Impôts » reliée à ce revenu.</p>
        </div>
        {rates && draft.amount != null && draft.amount > 0 && (
          <Button type="button" variant="ghost" className="h-7 text-xs" onClick={() => onChange(withholdingFromGross(draft.amount!, rates))}>
            Calculer les retenues
          </Button>
        )}
      </div>
      {coupon && (
        <p className="mb-3 text-xs text-fg-muted">
          {coupon.label}{" "}
          {rates && (
            <button type="button" className="cursor-pointer font-medium text-accent underline-offset-2 hover:underline" onClick={() => onChange(withholdingFromGross(coupon.grossEur, rates))}>
              Reprendre ce coupon
            </button>
          )}
        </p>
      )}
      <FormGrid>
        <Field label="Acompte d'impôt retenu" error={error}>
          {(id) => <MoneyInput id={id} value={draft.withheldIncomeTax} onChange={(v) => onChange({ withheldIncomeTax: v })} />}
        </Field>
        <Field label="Prélèvements sociaux retenus">{(id) => <MoneyInput id={id} value={draft.withheldSocial} onChange={(v) => onChange({ withheldSocial: v })} />}</Field>
        <Field label="Retenue à l'étranger">{(id) => <MoneyInput id={id} value={draft.withheldForeign} onChange={(v) => onChange({ withheldForeign: v })} />}</Field>
      </FormGrid>
      {credited != null && (
        <p className="mt-3 text-xs text-fg-muted">
          Net crédité sur le compte : <span className="num text-fg">{formatEur(credited)}</span>
        </p>
      )}
      {warning && <p className="mt-3 text-xs text-warning">{warning}</p>}
      {rates && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <Field label="Seulement le net crédité ?">{(id) => <MoneyInput id={id} value={net} onChange={setNet} />}</Field>
          <Button type="button" variant="ghost" className="h-9 text-xs" disabled={!net || net <= 0} onClick={() => net && onChange(withholdingFromNet(net, rates))}>
            Retrouver le brut
          </Button>
        </div>
      )}
    </div>
  );
}
