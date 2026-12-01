import { randomBytes } from "node:crypto";
import type { StatementLine, TxType } from "@hamac/core";

/**
 * Aperçus d'import préparés par `prepare_import`, et importations appliquées qu'on peut encore annuler.
 * En mémoire du serveur, rangés par tenant : un aperçu ne peut être appliqué que par le compte qui l'a préparé.
 * Un redémarrage les perd ; c'est voulu (rien de sensible ne s'accumule) et documenté.
 * La mémoire est bornée : 20 aperçus par tenant, 200 en attente pour toute l'instance, et un aperçu
 * appliqué ne garde que les identifiants créés.
 */

export const DRAFT_TTL_MS = 60 * 60_000;
export const UNDO_TTL_MS = 24 * 3600_000;
const MAX_PER_TENANT = 20;
const MAX_PENDING_TOTAL = 200;

export interface Draft {
  id: string;
  accountId: string;
  lines: StatementLine[];
  defaultType: TxType | "auto";
  /** Statut de chaque ligne au moment de l'aperçu : l'application refuse s'il a changé. */
  statuses: string[];
  createdAt: number;
  /** Vrai pendant `apply_import` : un second appel simultané est refusé au lieu d'importer deux fois. */
  applying: boolean;
  /** Rempli quand l'aperçu est appliqué. */
  applied: { at: number; ids: string[] } | null;
}

export class DraftStore {
  private byTenant = new Map<string, Map<string, Draft>>();

  constructor(private now: () => number = Date.now) {}

  add(tenantId: string, draft: Omit<Draft, "id" | "createdAt" | "applied" | "applying">): Draft {
    const drafts = this.tenant(tenantId);
    for (const [id, d] of this.byTenant) {
      this.prune(d);
      if (!d.size && id !== tenantId) this.byTenant.delete(id);
    }
    // Au-delà du plafond, le plus ancien aperçu non appliqué laisse sa place : celui du tenant, puis celui de l'instance.
    if (drafts.size >= MAX_PER_TENANT) this.evictOldest([drafts], true);
    if (this.pendingTotal() >= MAX_PENDING_TOTAL) this.evictOldest([...this.byTenant.values()], false);
    const full: Draft = { ...draft, id: `imp_${randomBytes(9).toString("base64url")}`, createdAt: this.now(), applying: false, applied: null };
    drafts.set(full.id, full);
    return full;
  }

  get(tenantId: string, id: string): Draft | null {
    const drafts = this.tenant(tenantId);
    this.prune(drafts);
    return drafts.get(id) ?? null;
  }

  markApplied(tenantId: string, id: string, ids: string[]): void {
    const draft = this.get(tenantId, id);
    if (!draft) return;
    draft.applied = { at: this.now(), ids };
    // Seuls les identifiants servent encore (undo_import) : les lignes lues ne restent pas 24 heures en mémoire.
    draft.lines = [];
    draft.statuses = [];
  }

  remove(tenantId: string, id: string): void {
    this.tenant(tenantId).delete(id);
  }

  private tenant(tenantId: string): Map<string, Draft> {
    let drafts = this.byTenant.get(tenantId);
    if (!drafts) this.byTenant.set(tenantId, (drafts = new Map()));
    return drafts;
  }

  private pendingTotal(): number {
    let n = 0;
    for (const drafts of this.byTenant.values()) for (const d of drafts.values()) if (!d.applied) n++;
    return n;
  }

  /** Retire le plus ancien aperçu (non appliqué d'abord, si `appliedToo`), jamais celui en cours d'application. */
  private evictOldest(groups: Array<Map<string, Draft>>, appliedToo: boolean): void {
    const before = (a: Draft, b: Draft) => (Number(a.applied !== null) - Number(b.applied !== null) || a.createdAt - b.createdAt) < 0;
    let oldest: { drafts: Map<string, Draft>; draft: Draft } | null = null;
    for (const drafts of groups) {
      for (const d of drafts.values()) {
        if (d.applying || (!appliedToo && d.applied)) continue;
        if (!oldest || before(d, oldest.draft)) oldest = { drafts, draft: d };
      }
    }
    oldest?.drafts.delete(oldest.draft.id);
  }

  private prune(drafts: Map<string, Draft>): void {
    const now = this.now();
    for (const [id, d] of drafts) if (d.applied ? now - d.applied.at > UNDO_TTL_MS : now - d.createdAt > DRAFT_TTL_MS) drafts.delete(id);
  }
}
