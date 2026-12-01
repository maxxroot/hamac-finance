import { z } from "zod";
import { CSV_ROLES, detectFormat, findHeaderRow, guessRoles, linesFromCsv, parseCsv, parseOfx, parseQif, TX_TYPES, type CsvRole, type StatementLine } from "@hamac/core";
import { ToolError } from "../../engine";

/**
 * Lecture des opérations à importer : lignes lues par l'assistant, ou fichier CSV, OFX ou QIF lu par Hamac.
 * Les plafonds sont vérifiés avant l'analyse quand c'est possible : un fichier géant ne doit pas occuper le serveur.
 */

export const MAX_LINES = 2000;
/** Un relevé CSV de plusieurs années tient largement dans cette taille (2 000 lignes de 1 000 caractères). */
const MAX_FILE_CHARS = 2_000_000;
/** Lignes de préambule tolérées en tête d'un CSV, en plus des opérations. */
const CSV_PREAMBLE = 100;
const MAX_COLUMNS = 100;
export const MAX_LABEL = 500;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ");

export const LineInput = z.object({
  date: isoDate,
  amount: z.number().finite().describe("Montant signé, tel que sur le relevé : positif quand l'argent arrive sur le compte (versement, vente, dividende), négatif quand il en sort (retrait, achat, frais)."),
  label: z.string().max(500).default("").describe("Libellé du relevé, gardé en commentaire."),
  type: z.enum(TX_TYPES).optional().describe("Type d'opération, si le document le dit clairement ; sinon Hamac le devine d'après le libellé et le signe."),
  isin: z.string().max(12).optional(),
  assetName: z.string().max(120).optional().describe("Nom du titre tel qu'écrit dans le document."),
  assetId: z.string().optional().describe("Identifiant d'un titre de list_assets, si vous l'avez reconnu."),
  quantity: z.number().positive().optional().describe("Achat, vente : nombre de parts."),
  fee: z.number().min(0).optional().describe("Achat, vente : frais compris dans le montant."),
});

export const FileInput = z.object({
  content: z.string().max(MAX_FILE_CHARS).describe("Texte intégral du fichier CSV, OFX ou QIF, sans le modifier."),
  name: z.string().max(200).default("").describe("Nom du fichier : aide à reconnaître le format."),
  columns: z.array(z.enum([...CSV_ROLES, ""])).max(MAX_COLUMNS).optional().describe("CSV seulement : rôle de chaque colonne, si celui deviné par Hamac (renvoyé dans l'aperçu) est faux."),
});

export const toLine = (l: z.output<typeof LineInput>): StatementLine => ({ date: l.date, amount: l.amount, label: l.label, typeHint: "", quantity: l.quantity ?? null, isin: l.isin?.trim().toUpperCase() || null, assetName: l.assetName?.trim() || null, fee: l.fee ?? null, type: l.type ?? null, assetId: l.assetId ?? null });

export const TOO_MANY_LINES = `Plus de ${MAX_LINES} lignes : découpez l'import par période.`;

/** Nombre de lignes du texte, compté jusqu'à `limit + 1` au plus. */
function lineCount(text: string, limit: number): number {
  let n = 1;
  for (let i = text.indexOf("\n"); i !== -1 && n <= limit; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

/** Même lecture que la fenêtre d'import de l'interface (`StatementImportDialog`). */
export function linesFromFile(file: z.output<typeof FileInput>): { lines: StatementLine[]; format: string; columns?: Array<{ header: string; role: CsvRole }> } {
  const format = detectFormat(file.content, file.name);
  if (format === "ofx") return { lines: parseOfx(file.content).lines, format };
  if (format === "qif") return { lines: parseQif(file.content), format };
  // Refusé avant l'analyse : un fichier géant ne doit pas occuper le serveur pour finir rejeté.
  if (lineCount(file.content, MAX_LINES + CSV_PREAMBLE) > MAX_LINES + CSV_PREAMBLE) throw new ToolError(TOO_MANY_LINES);
  const rows = parseCsv(file.content);
  const h = findHeaderRow(rows);
  const headers = rows[h] ?? [];
  if (headers.length > MAX_COLUMNS) throw new ToolError(`Plus de ${MAX_COLUMNS} colonnes : ce fichier n'est pas un relevé d'opérations.`);
  const roles = file.columns ?? guessRoles(headers);
  if (roles.length !== headers.length) throw new ToolError(`Le fichier a ${headers.length} colonnes (${headers.join(" | ")}) : donnez un rôle par colonne.`);
  return { lines: linesFromCsv(rows.slice(h + 1), roles), format, columns: headers.map((header, i) => ({ header, role: roles[i] ?? "" })) };
}
