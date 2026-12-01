/**
 * HTML des info-bulles des graphiques. ECharts insère le texte d'un `formatter` tel quel (innerHTML) : tout libellé
 * venu des données (nom d'un titre, d'un compte, d'un émetteur) est échappé ici. Seul `icon` reçoit du HTML,
 * réservé à du contenu produit par l'application (drapeau de `flagHtml`).
 */

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (ch) => ENTITIES[ch]!);

/** Ligne d'info-bulle : pastille de couleur (facultative), libellé, valeur alignée à droite. */
export function tooltipRow(color: string | null, label: string, value: string, icon = ""): string {
  const dot = color ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${color}"></span>` : "";
  return `<div style="display:flex;justify-content:space-between;gap:20px"><span>${dot}${icon}${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`;
}

/** Titre d'info-bulle, en couleur atténuée. */
export const tooltipTitle = (color: string, text: string, icon = ""): string => `<div style="margin-bottom:4px;color:${color}">${icon}${escapeHtml(text)}</div>`;
