import { isIP } from "node:net";

/**
 * Compteurs de tentatives par clé (adresse, compte), sur une fenêtre glissante simple.
 * La mémoire est bornée : les entrées expirées sont purgées, et au-delà de MAX_KEYS les plus anciennes partent.
 */

const MAX_KEYS = 50_000;
const PURGE_EVERY_MS = 10_000;

export class RateLimiter {
  private readonly hits = new Map<string, { n: number; reset: number }>();
  private lastPurge = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Compte une tentative (ou `n`, pour un lot) et dit si le total reste sous le plafond. */
  allow(key: string, n = 1): boolean {
    return this.hit(key, n) <= this.max;
  }

  /** Vrai si le plafond est déjà atteint, sans compter de tentative. */
  blocked(key: string): boolean {
    const h = this.hits.get(key);
    return !!h && h.reset >= this.now() && h.n >= this.max;
  }

  /** Compte une tentative (un échec, pour les compteurs d'échecs) ; renvoie le total de la fenêtre. */
  hit(key: string, n = 1): number {
    const now = this.now();
    this.purge(now);
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { n, reset: now + this.windowMs });
      return n;
    }
    return (h.n += n);
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private purge(now: number): void {
    if (this.hits.size >= 1000 && now - this.lastPurge >= PURGE_EVERY_MS) {
      this.lastPurge = now;
      for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
    }
    // Encore trop de clés : la plus ancienne (ordre d'insertion) laisse sa place, en temps constant.
    if (this.hits.size >= MAX_KEYS) this.hits.delete(this.hits.keys().next().value!);
  }
}

/**
 * Clé d'adresse pour les compteurs : une adresse IPv6 compte pour son réseau /64, qu'un seul abonné
 * reçoit en entier (sinon il changerait d'adresse à chaque essai) ; une IPv4 encapsulée redevient IPv4.
 */
export function networkKey(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  if (isIP(address) !== 6) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  const right = address.includes("::") && tail ? tail.split(":") : [];
  // Une IPv4 en fin d'adresse (« 64:ff9b::1.2.3.4 ») occupe deux groupes.
  const width = (parts: string[]) => parts.length + (parts.at(-1)?.includes(".") ? 1 : 0);
  const groups = [...left, ...new Array<string>(Math.max(0, 8 - width(left) - width(right))).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
