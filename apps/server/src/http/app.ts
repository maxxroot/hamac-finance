import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getConnInfo } from "@hono/node-server/conninfo";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { LARGE_INPUT_PROCEDURES } from "@hamac/api";
import { createBackend, SharedMarket, type Backend, type MarketConfig, type PgProvider } from "@hamac/backend";
import { CHALLENGE_MAX_TRIES, ChallengeStore, TwoFactor } from "../auth/twoFactor";
import { KEY_FILE, loadTwoFactorKey } from "../auth/twoFactorKey";
import { PasswordBusyError } from "../auth/password";
import { sameSecret, UserStore, type User } from "../auth/users";
import { mountMcpRoutes } from "./mcpRoutes";
import { networkKey, RateLimiter } from "./rateLimiter";

export type SignupMode = "invite" | "open" | "closed";

export interface ServerConfig {
  provider: PgProvider;
  /** Dossier des copies faites avant une migration, un sous-dossier par tenant ; null pour les désactiver. */
  dataDir: string | null;
  signup: SignupMode;
  /** Considère toute requête comme HTTPS, quel que soit ce qu'annonce le proxy. */
  secureCookies: boolean;
  /** Autorise les connexions en HTTP simple hors de cette machine : mots de passe et sessions circulent alors en clair. */
  allowHttp?: boolean;
  /** Derrière un reverse proxy de confiance : l'adresse du client se lit dans X-Forwarded-For. */
  trustProxy: boolean;
  /** Interface construite (packages/ui/dist) ; absente en test. */
  staticDir: string | null;
  appVersion: string;
  autoRefreshPrices: boolean;
  /** Clé Twelve Data, quota et rythme des cours. */
  market?: Partial<MarketConfig>;
  /** Durée d'une session avant de devoir se reconnecter. */
  sessionDays?: number;
  /** Code du premier compte ; aléatoire et écrit dans les journaux si absent. */
  setupCode?: string;
  /** Perte de la connexion d'administration : sans elle, plus de comptes ni de sessions. */
  onAdminLost?: () => void;
  /** Valeur de HAMAC_2FA_KEY ; vide, la clé vient du fichier du dossier de données. */
  twoFactorKey?: string;
  /** Horloge des codes et des défis, remplacée en test. */
  now?: () => number;
  /** Assistants (MCP) : route /api/mcp et jetons d'accès. Actifs par défaut ; false avec HAMAC_MCP=0. */
  mcp?: boolean;
}

const COOKIE = "hamac_session";
/** En HTTPS : le préfixe impose Secure, Path=/ et aucun domaine, donc aucun sous-domaine ne peut le remplacer. */
const SECURE_COOKIE = "__Host-hamac_session";
const HTTPS_ONLY = "Connexion refusée : ouvrez Hamac en HTTPS.";
const IDLE_MS = 15 * 60_000;
const MIN_PASSWORD = 10;
/** Longueur maximale d'une adresse e-mail (RFC 5321). */
const MAX_EMAIL = 254;

/** Forme minimale d'une adresse e-mail : un seul « @ », aucun espace, un point à l'intérieur du domaine.
 *  Écrit sans expression régulière pour rester linéaire quelle que soit la saisie. */
export function isEmail(value: string): boolean {
  const at = value.indexOf("@");
  if (at < 1 || at !== value.lastIndexOf("@") || /\s/.test(value)) return false;
  return value.slice(at + 2, -1).includes(".");
}
/** Sans session, rien ne justifie un corps volumineux. */
const MAX_AUTH_BODY = 16 * 1024;
/** Toute procédure ordinaire tient largement dans cette taille. */
const MAX_RPC_BODY = 1024 * 1024;
/** Assez pour restaurer une sauvegarde complète ; réservé à LARGE_INPUT_PROCEDURES. */
const MAX_LARGE_RPC_BODY = 32 * 1024 * 1024;
/** Requêtes volumineuses traitées en même temps, pour toute l'instance : chacune peut occuper des dizaines de Mio. */
const MAX_LARGE_RPC_RUNNING = 2;

/** Un backend par tenant, avec sa propre connexion, ouvert à la demande et refermé après inactivité. */
class BackendPool {
  private pool = new Map<string, { backend: Promise<Backend>; lastUsed: number }>();
  private timer = setInterval(() => this.closeIdle(), 60_000);

  constructor(
    private cfg: ServerConfig,
    private market: SharedMarket,
  ) {
    this.timer.unref?.();
  }

  get(user: User): Promise<Backend> {
    const id = user.tenantId;
    let entry = this.pool.get(id);
    if (!entry) {
      const created: { backend: Promise<Backend>; lastUsed: number } = {
        lastUsed: Date.now(),
        backend: createBackend({
          provider: this.cfg.provider,
          market: this.market,
          isAdmin: user.isAdmin,
          tenantId: id,
          backupsDir: this.cfg.dataDir ? join(this.cfg.dataDir, "tenants", id, "sauvegardes") : null,
          appVersion: this.cfg.appVersion,
          autoRefreshPrices: this.cfg.autoRefreshPrices,
          displayPath: "Base PostgreSQL de l'instance",
          onLost: () => this.drop(id, created),
        }),
      };
      created.backend.catch(() => this.drop(id, created));
      this.pool.set(id, created);
      entry = created;
    }
    entry.lastUsed = Date.now();
    return entry.backend;
  }

  /** Oublie un backend dont la connexion est perdue : le prochain appel le rouvre. */
  private drop(id: string, entry: { backend: Promise<Backend> }) {
    if (this.pool.get(id) !== entry) return;
    this.pool.delete(id);
    void entry.backend.then((b) => b.close()).catch(() => undefined);
  }

  private closeIdle() {
    const now = Date.now();
    for (const [id, e] of this.pool) if (now - e.lastUsed > IDLE_MS) this.drop(id, e);
  }

  close() {
    clearInterval(this.timer);
    for (const [id, e] of this.pool) this.drop(id, e);
  }
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

export async function createApp(cfg: ServerConfig) {
  if (cfg.dataDir) mkdirSync(cfg.dataDir, { recursive: true });
  const users = await UserStore.open(cfg.provider, cfg.onAdminLost, cfg.sessionDays);
  const market = await SharedMarket.open(cfg.provider, undefined, cfg.onAdminLost, cfg.market);
  if (cfg.autoRefreshPrices) market.start(() => users.tenantIds());
  const pool = new BackendPool(cfg, market);
  // Instance neuve : sans ce code, la première personne à atteindre le serveur en deviendrait l'administrateur.
  const setupCode = cfg.setupCode ?? randomBytes(12).toString("base64url");
  if (!cfg.setupCode && (await users.count()) === 0) console.log(`[hamac] Instance neuve. Code d'installation du compte administrateur : ${setupCode}`);
  let installing = false;
  const limiter = new RateLimiter(10, 15 * 60_000);
  // Connexion : échecs par adresse et par compte visé (ce dernier freine une attaque répartie sur plusieurs adresses).
  // Une connexion réussie ne remet pas le compteur de l'adresse à zéro : sinon, un compte valide permettrait
  // d'enchaîner les essais sans fin. Toutes les tentatives, réussies ou non, ont aussi leur plafond par adresse.
  const loginFailures = new RateLimiter(10, 15 * 60_000);
  const loginAttempts = new RateLimiter(30, 15 * 60_000);
  const accountLimiter = new RateLimiter(20, 15 * 60_000);
  // Propre aux codes et jamais remis à zéro par le mot de passe : connaître celui-ci ne donne pas d'essais illimités.
  const codeLimiter = new RateLimiter(10, 15 * 60_000);
  const now = cfg.now ?? Date.now;
  const key = loadTwoFactorKey(cfg.twoFactorKey, cfg.dataDir);
  if (!key.ok && (cfg.twoFactorKey || cfg.dataDir)) console.error(`[hamac] Double authentification indisponible : ${key.reason}`);
  const twoFactor = new TwoFactor(users, key, now);
  const challenges = new ChallengeStore(now);
  const unreadable = await twoFactor.unreadableSecrets();
  if (unreadable > 0) console.error(`[hamac] ${unreadable} compte(s) protégé(s) par la double authentification sont illisibles avec la clé actuelle : remettez la clé d'origine (HAMAC_2FA_KEY ou fichier ${KEY_FILE}), ou désactivez leur protection avec « node cli.mjs 2fa-reset <e-mail> ».`);
  const app = new Hono();

  /** HTTPS annoncé par le proxy de confiance (dernière entrée, celle qu'il a ajoutée), sinon protocole de la requête. */
  const isHttps = (c: Context): boolean => {
    if (cfg.secureCookies) return true;
    const proto = cfg.trustProxy ? c.req.header("x-forwarded-proto")?.split(",").at(-1)?.trim() : undefined;
    return proto ? proto === "https" : new URL(c.req.url).protocol === "https:";
  };
  const isLocal = (c: Context): boolean => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(c.req.url).hostname);
  const cookieName = (c: Context): string => (isHttps(c) ? SECURE_COOKIE : COOKIE);

  // En-têtes de sécurité.
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "same-origin");
    c.header("Cross-Origin-Opener-Policy", "same-origin");
    c.header("Cross-Origin-Resource-Policy", "same-origin");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    // Pas de sous-domaines : ils peuvent héberger autre chose que Hamac, sans HTTPS.
    if (isHttps(c)) c.header("Strict-Transport-Security", "max-age=31536000");
    if (c.req.path.startsWith("/api/")) c.header("Cache-Control", "no-store");
    c.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://data.geopf.fr; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    );
  });

  /** Adresse du client pour les compteurs : l'en-tête n'est cru que derrière un proxy de confiance, dont on lit l'entrée
   *  ajoutée en dernier. En IPv6, le réseau /64 entier (voir networkKey). */
  const ip = (c: Context): string => {
    if (cfg.trustProxy) {
      const forwarded = c.req.header("x-forwarded-for")?.split(",").map((h) => h.trim()).filter(Boolean).at(-1) ?? c.req.header("x-real-ip");
      if (forwarded) return networkKey(forwarded);
    }
    try {
      return networkKey(getConnInfo(c).remote.address ?? "local");
    } catch {
      return "local";
    }
  };
  const currentUser = async (c: Context): Promise<User | null> => {
    const token = getCookie(c, cookieName(c));
    return token ? users.userForSession(token) : null;
  };
  const startSession = async (c: Context, user: User) => {
    const { token, expiresAt } = await users.createSession(user.id);
    setCookie(c, cookieName(c), token, { httpOnly: true, sameSite: "Strict", secure: isHttps(c), path: "/", expires: expiresAt });
  };
  const TOO_MANY = "Trop de tentatives : réessayez dans 15 minutes.";
  const WRONG_LOGIN = "E-mail ou mot de passe incorrect.";
  const CHALLENGE_ENDED = "Cette étape a expiré : saisissez de nouveau votre mot de passe.";
  /** Ni la clé ni aucun secret dans la réponse ou le journal : seulement de quoi comprendre et agir. */
  const twoFactorUnavailable = (c: Context, userId: string) => {
    console.error(`[hamac] Compte ${userId} : code impossible à vérifier, la clé de double authentification est absente ou n'est pas la bonne.`);
    return c.json({ error: "Impossible de vérifier votre code : la clé de sécurité de ce serveur est absente ou a changé. Prévenez la personne qui gère cette instance." }, 503);
  };
  const unauthorized = (c: Context) => c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Session expirée : reconnectez-vous." } }, 401);
  // Protection CSRF : en plus du cookie SameSite=Strict, toute écriture exige un en-tête qu'un formulaire tiers ne peut pas envoyer.
  const csrfOk = (c: Context) => c.req.header("x-hamac") === "1";

  // Hors de cette machine, jamais de mot de passe ni de session sur une connexion en clair.
  app.use("/api/*", async (c, next) => {
    if (c.req.path !== "/api/auth/config" && !cfg.allowHttp && !isHttps(c) && !isLocal(c)) return c.json({ error: HTTPS_ONLY }, 403);
    await next();
  });

  const TOO_LARGE = "Requête trop volumineuse.";
  const BUSY = "Serveur occupé : réessayez dans quelques secondes.";
  app.use("/api/auth/*", bodyLimit({ maxSize: MAX_AUTH_BODY, onError: (c) => c.json({ error: TOO_LARGE }, 413) }));
  const rpcTooLarge = (c: Context) => c.json({ ok: false, error: { code: "VALIDATION", message: TOO_LARGE } }, 413);
  const smallRpcBody = bodyLimit({ maxSize: MAX_RPC_BODY, onError: rpcTooLarge });
  const largeRpcBody = bodyLimit({ maxSize: MAX_LARGE_RPC_BODY, onError: rpcTooLarge });
  let largeRpcRunning = 0;
  app.use("/api/rpc/:name", async (c, next) => {
    if (!(LARGE_INPUT_PROCEDURES as ReadonlySet<string>).has(c.req.param("name"))) return smallRpcBody(c, next);
    if (largeRpcRunning >= MAX_LARGE_RPC_RUNNING) return c.json({ ok: false, error: { code: "CONFLICT", message: BUSY } }, 503);
    largeRpcRunning++;
    try {
      return await largeRpcBody(c, next);
    } finally {
      largeRpcRunning--;
    }
  });

  app.get("/api/auth/config", async (c) => c.json({ signup: cfg.signup, firstUser: (await users.count()) === 0 }));

  app.get("/api/auth/me", async (c) => {
    const user = await currentUser(c);
    return user ? c.json({ email: user.email, isAdmin: user.isAdmin, twoFactor: await twoFactor.publicStatus(user.id) }) : unauthorized(c);
  });

  app.post("/api/auth/login", async (c) => {
    if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
    const where = `login:${ip(c)}`;
    if (!loginAttempts.allow(where) || loginFailures.blocked(where)) return c.json({ error: TOO_MANY }, 429);
    const body = (await c.req.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || email.length > MAX_EMAIL) return c.json({ error: WRONG_LOGIN }, 401);
    const accountKey = `login:${email}`;
    if (accountLimiter.blocked(accountKey)) return c.json({ error: TOO_MANY }, 429);
    const found = await users.findByEmail(email);
    // Même réponse et même coût que l'e-mail existe ou non.
    const ok = await users.checkPassword(found, password);
    if (!found || !ok) {
      loginFailures.hit(where);
      accountLimiter.hit(accountKey);
      return c.json({ error: WRONG_LOGIN }, 401);
    }
    if (await twoFactor.isEnabled(found.id)) {
      if (!(await twoFactor.canVerify(found.id))) return twoFactorUnavailable(c, found.id);
      // Pas de session, et les compteurs restent : ils ne repartent de zéro qu'une fois le code accepté.
      return c.json({ twoFactor: true, challenge: challenges.create(found.id, found.passwordHash) });
    }
    accountLimiter.reset(accountKey);
    await startSession(c, found);
    return c.json({ email: found.email });
  });

  // Deuxième étape de la connexion : la session n'est créée qu'ici.
  app.post("/api/auth/login/code", async (c) => {
    if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
    if (!limiter.allow(`code:${ip(c)}`)) return c.json({ error: TOO_MANY, restart: true }, 429);
    const body = (await c.req.json().catch(() => ({}))) as { challenge?: unknown; code?: unknown; recovery?: unknown };
    const token = typeof body.challenge === "string" ? body.challenge : "";
    const challenge = challenges.attempt(token);
    if (!challenge) return c.json({ error: CHALLENGE_ENDED, restart: true }, 401);
    if (!codeLimiter.allow(challenge.userId)) {
      challenges.remove(token);
      return c.json({ error: TOO_MANY, restart: true }, 429);
    }
    const user = await users.findById(challenge.userId);
    if (!user || user.passwordHash !== challenge.passwordHash) {
      challenges.remove(token);
      return c.json({ error: CHALLENGE_ENDED, restart: true }, 401);
    }
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const result = body.recovery === true ? await twoFactor.verifyRecovery(user.id, code) : await twoFactor.verifyTotp(user.id, code);
    if (result === "unavailable") return twoFactorUnavailable(c, user.id);
    if (result === "invalid") return c.json({ error: challenge.last ? `${CHALLENGE_MAX_TRIES} essais incorrects : reconnectez-vous.` : "Code incorrect ou déjà utilisé. Vérifiez-le, ou attendez le code suivant.", restart: challenge.last }, 401);
    challenges.remove(token);
    codeLimiter.reset(user.id);
    limiter.reset(`code:${ip(c)}`);
    accountLimiter.reset(`login:${user.email.toLowerCase()}`);
    await startSession(c, user);
    return c.json({ email: user.email });
  });

  app.post("/api/auth/signup", async (c) => {
    if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
    if (!limiter.allow(`signup:${ip(c)}`)) return c.json({ error: "Trop de tentatives : réessayez dans 15 minutes." }, 429);
    const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string; invite?: string };
    const email = (body.email ?? "").trim();
    const password = body.password ?? "";
    const first = (await users.count()) === 0;
    if (first && !sameSecret(body.invite ?? "", setupCode)) return c.json({ error: "Code d'installation invalide : il est affiché dans les journaux du serveur." }, 403);
    if (!first && cfg.signup === "closed") return c.json({ error: "Les inscriptions sont fermées sur cette instance." }, 403);
    if (!first && cfg.signup === "invite" && !(body.invite && (await users.inviteIsValid(body.invite)))) return c.json({ error: "Code d'invitation invalide ou expiré." }, 403);
    if (!isEmail(email)) return c.json({ error: "Adresse e-mail invalide." }, 400);
    if (password.length < MIN_PASSWORD) return c.json({ error: `Mot de passe trop court (${MIN_PASSWORD} caractères minimum).` }, 400);
    if (await users.findByEmail(email)) return c.json({ error: "Un compte existe déjà avec cette adresse." }, 409);
    if (first && installing) return c.json({ error: "Installation déjà en cours." }, 409);
    installing = first;
    let user: User | null;
    try {
      user = !first && cfg.signup === "invite" ? await users.createInvitedUser(email, password, body.invite!) : await users.createUser(email, password);
    } finally {
      if (first) installing = false;
    }
    if (!user) return c.json({ error: "Code d'invitation invalide ou expiré." }, 403);
    await startSession(c, user);
    return c.json({ email: user.email });
  });

  app.post("/api/auth/logout", async (c) => {
    if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
    const name = cookieName(c);
    const token = getCookie(c, name);
    if (token) await users.deleteSession(token);
    deleteCookie(c, name, { path: "/", secure: isHttps(c) });
    return c.json({ ok: true });
  });

  // Ferme toutes les sessions du compte, puis en rouvre une pour cet appareil.
  app.post("/api/auth/password", async (c) => {
    if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
    const user = await currentUser(c);
    if (!user) return unauthorized(c);
    if (!limiter.allow(`password:${user.id}`)) return c.json({ error: "Trop de tentatives : réessayez dans 15 minutes." }, 429);
    const body = (await c.req.json().catch(() => ({}))) as { current?: string; next?: string };
    const next = body.next ?? "";
    if (next.length < MIN_PASSWORD) return c.json({ error: `Mot de passe trop court (${MIN_PASSWORD} caractères minimum).` }, 400);
    const found = await users.findByEmail(user.email);
    if (!found || !(await users.checkPassword(found, body.current ?? ""))) return c.json({ error: "Mot de passe actuel incorrect." }, 400);
    await users.setPassword(user.id, next);
    limiter.reset(`password:${user.id}`);
    await startSession(c, user);
    return c.json({ email: user.email });
  });

  type AccountBody = { password?: unknown; code?: unknown };
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const WRONG_PROOF = "Mot de passe ou code incorrect.";

  /** Gestion de la double authentification : même protection que le changement de mot de passe. */
  const accountRoute = (path: string, handler: (c: Context, user: User, body: AccountBody) => Promise<Response>) =>
    app.post(path, async (c) => {
      if (!csrfOk(c)) return c.json({ error: "Requête refusée." }, 403);
      const user = await currentUser(c);
      if (!user) return unauthorized(c);
      if (!limiter.allow(`2fa:${user.id}`)) return c.json({ error: TOO_MANY }, 429);
      const body = (await c.req.json().catch(() => ({}))) as AccountBody;
      return handler(c, user, body);
    });

  const passwordMatches = async (user: User, password: unknown) => users.checkPassword(await users.findById(user.id), text(password));

  /** Le mot de passe d'abord : un mot de passe faux ne doit pas consommer de code. */
  const proveAccount = async (c: Context, user: User, body: AccountBody): Promise<Response | null> => {
    if (!(await passwordMatches(user, body.password))) return c.json({ error: WRONG_PROOF }, 400);
    const result = await twoFactor.verifyAny(user.id, text(body.code));
    if (result === "unavailable") return twoFactorUnavailable(c, user.id);
    return result === "ok" ? null : c.json({ error: WRONG_PROOF }, 400);
  };

  accountRoute("/api/auth/2fa/setup", async (c, user, body) => {
    if (!(await passwordMatches(user, body.password))) return c.json({ error: "Mot de passe incorrect." }, 400);
    const started = await twoFactor.begin(user);
    if (started === "unavailable") return twoFactorUnavailable(c, user.id);
    if (started === "already") return c.json({ error: "La double authentification est déjà active sur ce compte." }, 409);
    limiter.reset(`2fa:${user.id}`);
    return c.json(started);
  });

  // Le premier code active tout, ferme les sessions du compte et en rouvre une pour cet appareil.
  accountRoute("/api/auth/2fa/confirm", async (c, user, body) => {
    const result = await twoFactor.confirm(user.id, text(body.code).trim());
    if (result === "unavailable") return twoFactorUnavailable(c, user.id);
    if (result === "expired") return c.json({ error: "Cette activation a expiré : recommencez depuis le début." }, 400);
    if (result === "invalid") return c.json({ error: "Code incorrect. Vérifiez qu'il s'agit bien du code affiché pour Hamac, et que votre téléphone est à l'heure." }, 400);
    limiter.reset(`2fa:${user.id}`);
    await startSession(c, user);
    return c.json(result);
  });

  accountRoute("/api/auth/2fa/disable", async (c, user, body) => {
    const refused = await proveAccount(c, user, body);
    if (refused) return refused;
    await users.disableTwoFactor(user.id);
    limiter.reset(`2fa:${user.id}`);
    return c.json({ ok: true });
  });

  accountRoute("/api/auth/2fa/recovery-codes", async (c, user, body) => {
    const refused = await proveAccount(c, user, body);
    if (refused) return refused;
    const recoveryCodes = await twoFactor.regenerate(user.id);
    if (!recoveryCodes) return twoFactorUnavailable(c, user.id);
    limiter.reset(`2fa:${user.id}`);
    return c.json({ recoveryCodes });
  });

  app.post("/api/rpc/:name", async (c) => {
    if (!csrfOk(c)) return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Requête refusée." } }, 403);
    const user = await currentUser(c);
    if (!user) return unauthorized(c);
    const input = await c.req.json().catch(() => null);
    const result = await (await pool.get(user)).dispatch(c.req.param("name"), input ?? undefined);
    return c.json(result);
  });

  mountMcpRoutes(app, {
    enabled: cfg.mcp !== false,
    users,
    backendFor: (user) => pool.get(user),
    currentUser,
    csrfOk,
    unauthorized,
    allow: (key) => limiter.allow(key),
    appVersion: cfg.appVersion,
  });

  app.all("/api/*", (c) => c.json({ error: "Introuvable" }, 404));

  // Trop de calculs d'empreinte en attente (afflux de connexions) : refus net, sans figer le reste.
  app.onError((err, c) => {
    if (err instanceof PasswordBusyError) return c.json({ error: BUSY }, 503);
    console.error("[hamac] Erreur inattendue :", err);
    return c.json({ error: "Erreur interne du serveur." }, 500);
  });

  // Interface : fichiers statiques, et index.html pour le reste (routeur par hash).
  if (cfg.staticDir) {
    const root = resolve(cfg.staticDir);
    app.get("*", (c) => {
      let rel = "index.html";
      try {
        rel = normalize(decodeURIComponent(new URL(c.req.url).pathname)).replace(/^([/\\])+/, "");
      } catch {
        // Adresse mal encodée : on sert l'interface.
      }
      let file = resolve(root, rel);
      if (!(file === root || file.startsWith(root + sep)) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
      const body = readFileSync(file);
      const ext = extname(file);
      c.header("Content-Type", MIME[ext] ?? "application/octet-stream");
      c.header("Cache-Control", ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable");
      return c.body(body);
    });
  }

  const purge = setInterval(() => void users.purgeExpired().catch(() => undefined), 3600_000);
  purge.unref?.();

  return {
    app,
    users,
    async close() {
      clearInterval(purge);
      pool.close();
      await market.close();
      await users.close();
    },
  };
}
