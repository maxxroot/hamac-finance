import { version } from "../package.json";

type Env = Record<string, string | undefined>;

/**
 * Version de l'application, lue dans apps/server/package.json et intégrée au bundle par tsup. Ne pas passer par
 * `npm_package_version` : cette variable n'existe que sous `pnpm` ou `npm`, pas dans l'image Docker (`node server.mjs`).
 */
export const APP_VERSION: string = version;

/** Entier lu dans l'environnement. Vide : valeur par défaut ; invalide : le serveur refuse de démarrer. */
export function intFromEnv(env: Env, name: string, fallback: number, min: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) throw new Error(`${name} doit être un nombre entier, ${min} au minimum.`);
  return value;
}

/** Connexion PostgreSQL : DATABASE_URL, sinon la base locale avec le mot de passe du .env. */
export function databaseUrl(env: Env): string {
  return env.DATABASE_URL?.trim() || `postgres://hamac:${encodeURIComponent(env.HAMAC_DB_PASSWORD?.trim() || "hamac")}@localhost:5432/hamac`;
}
