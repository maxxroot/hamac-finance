import { afterEach, describe, expect, it } from "vitest";
import type { Transaction } from "@hamac/core";
import { migrate } from "../db/migrate";
import { migrations } from "../db/migrations.generated";
import { enterTenant, rawFor } from "../db/postgres";
import type { Backend } from "../index";
import { pgliteProvider, testBackend } from "../testkit";

// Montants fictifs. Un revenu soumis à retenue est au brut, et sa ligne « Impôts » reliée débite le total retenu.

let backend: Backend | null = null;
afterEach(() => {
  backend?.close();
  backend = null;
});

async function call<T = unknown>(b: Backend, name: string, input?: unknown): Promise<T> {
  const r = await b.dispatch(name, input);
  if (!r.ok) throw new Error(r.error.message);
  return r.data as T;
}

async function setup() {
  backend = await testBackend();
  const b = backend;
  const cto = await call<{ id: string }>(b, "accounts.upsert", { kind: "cto", name: "CTO fictif" });
  const journal = async () => (await call<{ transactions: Transaction[] }>(b, "workspace.load")).transactions;
  const coupon = { date: "2026-11-30", type: "interets", accountId: cto.id, amount: 10, gross: 10, withheldIncomeTax: 1.28, withheldSocial: 1.86, comment: "Coupon fictif" };
  return { b, cto, journal, coupon };
}

describe("ligne « Impôts » reliée à un revenu", () => {
  it("créée avec le revenu, mise à jour avec lui, retirée avec ses retenues ou avec lui", async () => {
    const { b, journal, coupon } = await setup();
    const income = await call<Transaction>(b, "transactions.upsert", coupon);
    let tax = (await journal()).find((t) => t.type === "impots")!;
    expect(tax).toMatchObject({ date: "2026-11-30", accountId: coupon.accountId, amount: 3.14, taxForId: income.id, comment: "Impôts retenus à la source (Coupon fictif)" });

    await call(b, "transactions.upsert", { ...coupon, id: income.id, date: "2026-12-01", amount: 20, gross: 20, withheldIncomeTax: 2.56, withheldSocial: 3.72 });
    tax = (await journal()).find((t) => t.type === "impots")!;
    expect(tax).toMatchObject({ date: "2026-12-01", amount: 6.28, taxForId: income.id });

    await call(b, "transactions.upsert", { ...coupon, id: income.id, withheldIncomeTax: 0, withheldSocial: 0 });
    expect((await journal()).filter((t) => t.type === "impots")).toEqual([]);

    await call(b, "transactions.upsert", { ...coupon, id: income.id });
    expect((await journal()).filter((t) => t.type === "impots")).toHaveLength(1);
    await call(b, "transactions.delete", { id: income.id });
    expect(await journal()).toEqual([]);
  });

  it("la ligne reliée ne se modifie ni ne se supprime seule", async () => {
    const { b, journal, coupon } = await setup();
    await call(b, "transactions.upsert", coupon);
    const tax = (await journal()).find((t) => t.type === "impots")!;
    for (const [name, input] of [["transactions.upsert", { ...tax, amount: 1 }], ["transactions.delete", { id: tax.id }]] as const) {
      const r = await b.dispatch(name, input);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).toMatch(/suit ce revenu/);
    }
  });

  it("un revenu saisi au net avec ses retenues est refusé : il s'enregistre au brut", async () => {
    const { b, coupon } = await setup();
    const r = await b.dispatch("transactions.upsert", { ...coupon, amount: 6.86 });
    expect(r.ok).toBe(false);
  });

  it("une ligne « Impôts » saisie à la main pour ces retenues est reprise, pas doublée", async () => {
    const { b, journal, coupon } = await setup();
    const manual = await call<Transaction>(b, "transactions.upsert", { date: coupon.date, type: "impots", accountId: coupon.accountId, amount: 3.14, comment: "Saisi à la main" });
    const income = await call<Transaction>(b, "transactions.upsert", coupon);
    const taxes = (await journal()).filter((t) => t.type === "impots");
    expect(taxes).toEqual([expect.objectContaining({ id: manual.id, taxForId: income.id, comment: "Saisi à la main" })]);
  });

  it("import en masse et import de plateforme : même ligne reliée", async () => {
    const { b, journal, coupon } = await setup();
    await call(b, "transactions.bulkCreate", { items: [coupon] });
    expect((await journal()).filter((t) => t.type === "impots").map((t) => t.amount)).toEqual([3.14]);

    const crowd = await call<{ id: string }>(b, "accounts.upsert", { kind: "crowdlending", name: "Plateforme fictive" });
    const line = { action: "nouveau", id: null, externalId: "bricks:interets:2026-03", date: "2026-03-31", type: "interets", amount: 15.5, comment: "Intérêts", gross: 15.5, withheldIncomeTax: 1.98, withheldSocial: 2.67 };
    await call(b, "crowdProjects.applyImport", { accountId: crowd.id, transactions: [line], projects: [] });
    const income = (await journal()).find((t) => t.externalId === line.externalId)!;
    expect((await journal()).find((t) => t.taxForId === income.id)).toMatchObject({ amount: 4.65, accountId: crowd.id });
    // Réimport corrigé : la ligne reliée suit.
    await call(b, "crowdProjects.applyImport", { accountId: crowd.id, transactions: [{ ...line, action: "modifie", id: income.id, amount: 16.5, gross: 16.5, withheldIncomeTax: 2.11, withheldSocial: 2.84 }], projects: [] });
    expect((await journal()).find((t) => t.taxForId === income.id)?.amount).toBe(4.95);
  });
});

describe("retenues : reprise des données", () => {
  it("migration : paires reliées sans changer de montant, revenus saisis au net passés au brut, le reste intact", async () => {
    const provider = pgliteProvider();
    const session = await provider.session();
    await enterTenant(session, crypto.randomUUID());
    const raw = rawFor(session);
    await raw.exec("CREATE TABLE IF NOT EXISTS _hamac_migrations (tag TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    for (const m of migrations.filter((x) => x.tag < "0036")) {
      for (const statement of m.sql.split("--> statement-breakpoint")) if (statement.trim()) await raw.exec(statement);
      await raw.run("INSERT INTO _hamac_migrations (tag, applied_at) VALUES (?, ?)", [m.tag, "2026-01-01"]);
    }
    await raw.exec("INSERT INTO accounts (id, kind, name) VALUES ('crowd', 'crowdlending', 'Plateforme'), ('cto', 'cto', 'CTO')");
    await raw.exec(`INSERT INTO transactions (id, date, type, account_id, amount_cents, comment, gross_cents, withheld_income_tax_cents, withheld_social_cents) VALUES
      ('i1', '2026-01-31', 'interets', 'crowd', 406, 'Intérêts bruts de janvier', 406, 47, 22),
      ('t1', '2026-01-31', 'impots', 'crowd', 69, 'Impôts prélevés', NULL, NULL, NULL),
      ('c1', '2026-11-30', 'interets', 'cto', 684, 'Coupon', 997, 128, 186),
      ('m1', '2026-02-01', 'impots', 'cto', 5, 'Impôt à la main', NULL, NULL, NULL),
      ('n1', '2026-02-01', 'interets', 'cto', 17, 'Intérêts sans détail', NULL, NULL, NULL)`);
    await migrate(raw);
    const rows = await raw.all<{ id: string; type: string; amount_cents: number; tax_for_id: string | null; comment: string }>("SELECT id, type, amount_cents, tax_for_id, comment FROM transactions ORDER BY date, type, id");
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get("t1")).toMatchObject({ tax_for_id: "i1", amount_cents: 69 });
    expect(byId.get("i1")).toMatchObject({ amount_cents: 406 });
    expect(byId.get("c1")).toMatchObject({ amount_cents: 997 });
    expect(rows.filter((r) => r.tax_for_id === "c1")).toEqual([expect.objectContaining({ type: "impots", amount_cents: 314, comment: "Impôts retenus à la source (Coupon)" })]);
    expect(byId.get("m1")).toMatchObject({ tax_for_id: null, amount_cents: 5 });
    expect(byId.get("n1")).toMatchObject({ amount_cents: 17 });
    expect(rows).toHaveLength(6);
    await provider.close();
  });

  it("sauvegarde d'avant les lignes reliées : même reprise à la restauration", async () => {
    backend = await testBackend();
    const dump = {
      format: "hamac",
      version: 1,
      engine: "postgres",
      schemaVersion: "0035_devises",
      exportedAt: "x",
      appVersion: "test",
      tables: {
        accounts: [{ id: "cto", kind: "cto", name: "CTO" }],
        transactions: [
          { id: "c1", date: "2026-11-30", type: "interets", account_id: "cto", amount_cents: 684, gross_cents: 997, withheld_income_tax_cents: 128, withheld_social_cents: 186 },
          { id: "i1", date: "2026-01-31", type: "interets", account_id: "cto", amount_cents: 406, gross_cents: 406, withheld_income_tax_cents: 47, withheld_social_cents: 22 },
          { id: "t1", date: "2026-01-31", type: "impots", account_id: "cto", amount_cents: 69 },
        ],
      },
    };
    expect((await backend.dispatch("data.import", { dump, confirm: "REMPLACER" })).ok).toBe(true);
    const txs = (await call<{ transactions: Transaction[] }>(backend, "workspace.load")).transactions;
    expect(txs.find((t) => t.id === "c1")?.amount).toBe(9.97);
    expect(txs.filter((t) => t.taxForId === "c1").map((t) => t.amount)).toEqual([3.14]);
    expect(txs.find((t) => t.id === "t1")?.taxForId).toBe("i1");

    // Sauvegarde récente : une ligne reliée placée avant son revenu se restaure aussi.
    const again = await call<{ tables: Record<string, unknown[]> }>(backend, "data.export");
    again.tables.transactions = [...again.tables.transactions].reverse();
    expect((await backend.dispatch("data.import", { dump: again, confirm: "REMPLACER" })).ok).toBe(true);
    expect((await call<{ transactions: Transaction[] }>(backend, "workspace.load")).transactions.filter((t) => t.taxForId)).toHaveLength(2);
  });
});
