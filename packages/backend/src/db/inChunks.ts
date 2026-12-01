/**
 * Requête `… IN (?, ?, …)` découpée en paquets : PostgreSQL refuse plus de 65 535 paramètres par requête,
 * et une liste venue de tous les tenants (titres, ETF) n'a pas de taille fixée.
 * `query` reçoit le paquet et ses marques (« ?, ?, ? ») ; les résultats sont mis bout à bout.
 */
export const IN_CHUNK = 500;

export async function inChunks<T>(values: readonly string[], query: (part: string[], marks: string) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += IN_CHUNK) {
    const part = values.slice(i, i + IN_CHUNK);
    out.push(...(await query(part, part.map(() => "?").join(", "))));
  }
  return out;
}
