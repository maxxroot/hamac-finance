# 0011. Un revenu soumis à retenue s'enregistre au brut, avec une ligne « Impôts » reliée

- Statut : acceptée
- Date : 2026-12-01

## Contexte

Les impôts retenus à la source sur un revenu étaient enregistrés de deux façons :

- **crowdlending** (saisie « Déclarer les intérêts ») : les intérêts au brut, puis une opération « Impôts » indépendante pour les retenues, comme sur le relevé de la plateforme ;
- **coupons et dividendes** (fenêtre d'opération, version 0.5.0) : une seule ligne au net crédité, le brut et les retenues n'étant qu'un détail de cette ligne. Le journal les montrait dans une colonne « Frais ou retenues ».

Le même fait, une retenue à la source, avait donc deux écritures, et l'import Bricks en utilisait une troisième (un intérêt net par mois, sans retenue notée). L'utilisateur a demandé une règle unique.

## Décision

**Un dividende ou des intérêts soumis à retenue s'enregistrent au brut** (`amount` = `gross`, avec l'acompte, les prélèvements sociaux et la retenue étrangère en détail). **Une ligne « Impôts » reliée** (`transactions.tax_for_id`) débite le total retenu, à la même date et sur le même compte.

**Le serveur tient cette ligne**, quel que soit le chemin d'écriture : saisie, assistant (MCP), import de plateforme, restauration d'une sauvegarde. Il la crée, la met à jour, la supprime avec ses retenues ou avec le revenu (clé étrangère en cascade). Elle ne se modifie ni ne se supprime seule. Une ligne « Impôts » déjà saisie à la main pour ces retenues (même jour, même compte, même montant) est reprise plutôt que doublée.

**Une retenue n'est comptée qu'une fois** : le récapitulatif fiscal et les impôts par compte lisent les retenues sur le revenu, jamais en plus sur sa ligne reliée. Le moteur de portefeuille voit un revenu brut et un impôt, ce qui laisse le solde inchangé.

Le cas où l'impôt n'est pas retenu à la source, mais payé à la déclaration, n'est pas concerné : sans retenue notée, pas de ligne « Impôts ». Il reste à traiter à part.

## Conséquences

- La migration `0036_retenues_impots` relie les paires déjà saisies au brut (crowdlending), et passe au brut les revenus saisis au net avec leur détail, en créant leur ligne reliée. Les autres opérations ne changent pas. Une sauvegarde plus ancienne est convertie de la même façon à la restauration.
- `validateTransaction` refuse un revenu avec retenues sans brut, au net, ou dont les retenues dépassent le brut.
- Les revenus d'un compte apparaissent au brut dans le journal et les analyses, et les retenues comme des impôts : c'était déjà le cas pour le crowdlending.
- Un relevé bancaire qui ne montre que le net crédité reste reconnu à l'import : un revenu avec retenues compte aussi sous son net pour la recherche des doublons.
