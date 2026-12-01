# Journal des modifications

Tous les changements notables de Hamac sont consignés ici.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet applique la [gestion sémantique de version](https://semver.org/lang/fr/). Tant que la version commence par `0.`, l'application est en développement et peut encore changer. La règle complète est dans la [décision 0008](docs/decisions/0008-versions-et-journal-des-modifications.md).

## [Non publié]

## [0.6.0] - 2026-12-01

Les impôts retenus à la source s'enregistrent désormais partout de la même façon : le revenu au brut, et une ligne « Impôts » reliée qui débite les retenues, que ce soit pour un coupon, un dividende ou des intérêts de crowdlending. L'écran Paramètres › Application affiche enfin la bonne version.

Une migration s'applique automatiquement au premier démarrage, après la copie de sauvegarde habituelle. Elle passe au brut les revenus saisis au net avec leur détail fiscal et relie les lignes « Impôts » existantes : les soldes ne changent pas. Aucun réglage `.env` à modifier.

### Modifié

- Impôts retenus à la source : un coupon, un dividende ou des intérêts de crowdlending s'enregistrent désormais tous de la même façon, au brut, avec une ligne « Impôts » reliée qui débite les retenues. Hamac crée cette ligne et la tient à jour : modifier ou supprimer le revenu la modifie ou la supprime, et elle ne se modifie pas seule. Une ligne « Impôts » déjà saisie à la main pour ces retenues est reprise, pas doublée. La règle vaut pour la saisie, les assistants (MCP) et l'import Bricks.
- Mise à jour des données au démarrage : les revenus saisis au net avec leur détail fiscal passent au brut avec leur ligne « Impôts », et les paires intérêts et impôts déjà saisies pour le crowdlending sont reliées. Les soldes ne changent pas. Une sauvegarde plus ancienne est convertie de la même façon à la restauration.
- Saisie d'un dividende ou d'intérêts sur un compte-titres ou une plateforme : un « Montant brut », les retenues, et le net crédité affiché. « Calculer les retenues » applique les taux de l'établissement, et « Seulement le net crédité ? » retrouve le brut.
- Journal : la colonne « Frais ou retenues » redevient « Frais », les retenues ayant leur ligne « Impôts ». Le survol du montant d'un revenu détaille le brut et les retenues. L'export CSV perd la colonne « Retenues ».
- Import Bricks : les intérêts de chaque mois sont importés au brut avec leurs prélèvements à la source, au lieu d'un net. Réimporter le fichier met à jour les mois déjà importés.
- Import de relevés : un revenu soumis à retenue est aussi reconnu à son net crédité, pour ne pas créer de doublon avec un relevé bancaire.

### Corrigé

- Paramètres › Application : la version affichée est enfin la bonne ; une instance Docker indiquait toujours « 0.1.0 ». Les sauvegardes exportées portent aussi la bonne version.

### Sécurité

- Paramètres › Application : la version de PostgreSQL n'est plus montrée qu'à l'administrateur de l'instance.

## [0.5.1] - 2026-12-01

Correctifs de sécurité issus de l'[audit du 1er décembre 2026](docs/audits/2026-12-01-securite.md) : un utilisateur de l'instance ne peut plus la figer ni gêner l'actualisation des cours des autres. Aucune faille ne permettait de lire les données d'un autre compte.

Aucune migration ni aucun réglage `.env` : la mise à jour se fait comme d'habitude.

### Sécurité

- Import de relevés par un assistant (MCP) : un fichier OFX piégé ne peut plus bloquer le serveur pendant de longues minutes. Un fichier CSV trop long ou trop large est refusé avant d'être lu, la taille maximale d'un fichier passe à 2 millions de caractères, et deux applications simultanées du même aperçu n'importent plus les opérations deux fois.
- Connexion : se connecter à son propre compte ne remet plus à zéro le compteur d'échecs de l'adresse, une adresse IPv6 compte pour tout son réseau, et un afflux de tentatives ne fige plus le reste de l'instance (réponse « Serveur occupé »).
- Assistants (MCP) : chaque message d'un lot compte dans la limite de 120 par minute.
- Requêtes de l'interface limitées à 1 Mio, sauf la restauration d'une sauvegarde et les imports en masse (32 Mio, deux à la fois).
- Cours communs : un titre invalide venu d'une sauvegarde restaurée ne peut plus interrompre l'actualisation des cours de toute l'instance, et les titres que plus personne ne détient ne ralentissent plus le rythme d'actualisation.
- Graphiques : le nom d'un titre, d'un compte ou d'un émetteur s'affiche toujours comme du texte dans les info-bulles.
- Export CSV : un texte qui commence par `=`, `+`, `-` ou `@` est précédé d'une apostrophe, pour qu'un tableur ne l'exécute pas comme une formule.

## [0.5.0] - 2026-12-01

Les coupons et dividendes se saisissent maintenant à partir du brut annoncé par l'établissement : Hamac calcule les impôts retenus et le net réellement crédité, et le journal montre ces retenues.

Aucune migration ni aucun réglage `.env` : la mise à jour se fait comme d'habitude.

### Ajouté

- Coupon d'une obligation : en notant des intérêts sur une obligation, Hamac affiche le coupon brut prévu par son calendrier, pour le nominal détenu la veille (converti en euros pour un titre en devise). « Reprendre ce coupon » remplit le brut, l'acompte d'impôt, les prélèvements sociaux et le net crédité d'un coup.
- Journal : la colonne « Frais ou retenues » montre aussi les impôts retenus sur un dividende ou des intérêts, avec le brut et chaque retenue au survol. L'export CSV gagne les colonnes « Brut » et « Retenues ».
- Assistants (MCP) : `list_transactions` renvoie le brut et les retenues d'un revenu dont le détail fiscal est noté.

### Corrigé

- Détail fiscal d'un dividende ou d'intérêts : le calcul part du brut quand il est saisi (le net crédité va alors dans le montant), au lieu de toujours partir du montant : un brut tapé comme montant donnait un brut gonflé. Un message signale aussi un montant crédité égal au brut alors que des retenues sont notées : le compte était crédité du brut sans que rien ne le montre.

## [0.4.1] - 2026-11-24

Correction de la saisie des dates.

### Corrigé

- Saisie des dates : taper l'année chiffre par chiffre ne réinitialise plus la fenêtre. Par exemple, le « Prochain coupon » d'une obligation, saisi après le nominal, ne gardait qu'un chiffre de l'année. Une année incomplète reste affichée dans le champ, mais n'est prise en compte qu'une fois ses quatre chiffres tapés ; en quittant le champ, elle revient à la date connue. Toutes les dates de l'application en profitent.

## [0.4.0] - 2026-11-24

Un titre peut désormais être coté en dollars ou dans une autre devise : Hamac le suit dans sa monnaie et compte tout le reste en euros, au taux de change de la BCE. Les obligations peuvent aussi verser un coupon chaque mois.

À la mise à jour, une migration ajoute la devise aux titres et le taux de change aux opérations. Vos titres existants passent en euros : rien ne change pour eux. Le serveur doit pouvoir joindre `data-api.ecb.europa.eu` pour les taux de change ; aucun réglage `.env` n'est à ajouter.

### Ajouté

- Devises : un titre peut être coté dans une autre monnaie que l'euro, par exemple une obligation du Trésor américain en dollars ou une action suisse en francs. 29 devises sont disponibles, celles dont la BCE publie le taux. Le cours, le nominal et les coupons restent dans la devise du titre ; la valeur, les plus-values et les impôts sont comptés en euros au taux de change du jour.
  - Les tableaux montrent la valeur dans la devise et la part de la plus-value due au change.
  - À la saisie d'un achat, d'une vente ou d'un coupon, le taux de la BCE du jour est pré-rempli : remplacez-le par celui de votre établissement s'il diffère. Le total se tape au choix en euros ou dans la devise.
  - Pour une obligation d'État, la devise suit le pays choisi.
  - Le remboursement d'une obligation en devise est converti au taux du jour de l'échéance.
  - L'assistant (MCP) renseigne la devise (`currency`) et le taux appliqué (`fxRate`).
- Obligations : un coupon peut être versé tous les mois, en plus d'une fois par an, tous les 6 mois ou tous les 3 mois. Le rapprochement des coupons saisis s'adapte : un coupon mensuel oublié n'est plus compensé par celui du mois suivant.
- Cours : un titre coté en dollars, en livres ou dans une autre devise reçoit maintenant ses cours de Yahoo, Twelve Data ou justETF dans cette devise. Indiquez la devise dans sa fiche : la cotation n'est plus refusée.

## [0.3.1] - 2026-11-16

Les obligations d'État ne sont plus forcément françaises : chaque obligation porte le pays de son État émetteur, reconnaissable à son drapeau.

### Ajouté

- Obligations : un État émetteur se reconnaît d'un coup d'œil à son drapeau, devant le nom de l'obligation dans le tableau, dans la répartition par émetteur (à la place de « État · ») et dans l'info-bulle du rendement. La concentration par émetteur de la page Mes comptes montre aussi le drapeau.
- Obligations : une obligation d'État n'est plus forcément française. On choisit le pays de l'État émetteur dans une liste avec recherche et petits drapeaux (tapez « belg » puis Entrée). Le nom suit l'usage du pays (OAT pour la France, OLO pour la Belgique, Bund pour l'Allemagne…), l'échéance d'un autre État se saisit à la date exacte (seule l'OAT tombe le 25), et la répartition par émetteur comme la concentration comptent chaque État à part. La recherche par ISIN reconnaît le pays, et l'assistant (MCP) le renseigne avec `issuerCountry` dans `save_asset`.

### Corrigé

- Obligations : une obligation d'État étrangère était enregistrée comme française (émetteur « République française », nom « OAT », échéance forcée au 25, rangée sous « État français »). À la mise à jour, chaque obligation d'État reçoit le pays de son ISIN (sinon la France), et une OAT belge, allemande, italienne ou espagnole est renommée OLO, Bund, BTP ou Bono. Vérifiez ensuite sa date d'échéance dans sa fiche : elle avait reçu le 25 du mois.

## [0.3.0] - 2026-11-15

Chaque compte a désormais sa page, et les pages de placement montrent tous vos comptes ensemble. L'assistant tient vos comptes et prépare vos impôts, toujours après votre accord.

### Ajouté

- Assistants (MCP) : l'assistant tient désormais vos comptes, toujours après votre accord. Il crée et modifie les établissements (fiscalité, protection, grilles de frais), les comptes et contrats, les titres (dont obligations et fonds euros) et leurs cours saisis, les opérations, les versements programmés, les taux des livrets et les taux servis des fonds euros. Il peut aussi supprimer, en deux temps : il annonce ce qui disparaîtra, puis supprime une fois que vous avez confirmé.
- Assistants (MCP) : l'assistant prépare vos impôts. Il donne les cases à reporter sur la déclaration et le détail par établissement, compare l'IFU d'un établissement aux calculs de Hamac case par case puis l'enregistre après votre accord, estime l'impôt restant à payer et passe en revue la liste de fin d'année. Deux scénarios prêts à l'emploi : « Préparer ma déclaration de revenus » et « Bilan fiscal de fin d'année ». Vos paramètres fiscaux restent en lecture seule.
- L'interface se met à jour seule quand des données changent ailleurs (assistant, autre onglet) : quand vous revenez sur l'onglet, puis toutes les 20 secondes tant qu'il est affiché.
- Nouvelle classe d'actifs « Liquidités » : l'argent pas encore investi d'un compte (PEA, compte-titres, plateforme…) y compte, au lieu de la classe du compte. Elle est hors de l'allocation cible par défaut, et la projection range cet argent là où le plan place celui du compte.
- Import de relevés CSV : le nom et le type du titre (action, ETF, fonds…) sont lus dans le fichier, et le relevé Trade Republic est reconnu sans réglage (quantité, ISIN, type d'opération).
- Chaque compte a sa page : tout ce qu'il contient, quelle que soit la classe d'actifs (ETF et fonds euros d'une assurance-vie, actions et obligations d'un compte-titres, espèces), sa répartition par classe (ETF, actions, fonds, obligations… chacune avec sa couleur et un lien vers sa page), ses caractéristiques (fiscalité allégée, frais, clause bénéficiaire…), son évolution et ses mouvements. On l'ouvre depuis la liste des comptes ajoutée sous « Mes comptes » dans le menu, ou en cliquant sur le nom d'un compte, partout où il apparaît.
- Nouveau type de titre « ETC (matières premières) », pour l'or, l'argent et les autres métaux physiques cotés, et nouvelle classe d'actifs « Matières premières » qui les regroupe (hors allocation cible par défaut). Un ETC se détient en compte-titres, assurance-vie ou PER, pas en PEA ; son cours vient de justETF par l'ISIN, et Hamac ne cherche plus de composition pour lui. La recherche de titres et l'import de relevés reconnaissent les ETC. Un ETC déjà saisi comme ETF se corrige en changeant son type dans sa fiche.

### Modifié

- **Changement incompatible pour les assistants (MCP)** : l'outil `create_asset` s'appelle désormais `save_asset` et sert aussi à modifier un titre. À faire : reconnectez votre assistant pour qu'il relise la liste des outils, et remplacez `create_asset` par `save_asset` dans vos scénarios ou instructions. L'accès « Lecture et import » d'un jeton s'appelle désormais « Lecture et écriture » : un jeton de ce type créé avant cette version permet donc maintenant à l'assistant de créer, modifier et supprimer vos données (toujours après votre accord). Si vous ne le souhaitez pas, révoquez-le dans Paramètres › Application et créez un jeton « Lecture seule ».
- La page Fonds euros montre tous vos contrats ensemble : un seul tableau, une ligne par fonds euros et par contrat, avec son dernier taux servi ; dépliée, la ligne montre les taux servis de chaque année. La fiche du contrat (ancienneté, clause bénéficiaire, frais, garantie) et le contrôle avec le relevé de l'assureur passent sur la page du contrat, tout comme les alertes qui s'y rapportent.
- La page Obligations indique le compte de chaque ligne et rappelle, en haut, les comptes qui détiennent des obligations.
- La page Actions & ETF montre tous vos comptes ensemble : un seul tableau, une ligne par titre et par compte, au lieu d'un bloc par compte. Les parts cibles se comparent sur l'ensemble des comptes (un ETF détenu dans le PEA et le compte-titres est additionné). La date des 5 ans du PEA et la grille de courtage passent sur la page du compte.
- Un compte-titres n'est plus rangé d'office du côté des obligations : la page Obligations ne reprend que les comptes qui en détiennent, et seulement les mouvements de ces obligations ; un nouveau titre saisi sur un compte-titres n'est plus une OAT par défaut.

## [0.2.0] - 2026-11-15

Hamac se pilote désormais depuis un assistant conversationnel : on lui confie un relevé, il l'importe après un aperçu et votre accord.

### Ajouté

- Assistants (MCP) : un assistant comme Claude Code peut se brancher sur Hamac avec un jeton d'accès créé dans Paramètres › Application. Il consulte le patrimoine, les comptes, les opérations et les contrôles de Hamac, compare un relevé de situation à l'encours calculé et, avec un jeton « lecture et import », importe les opérations d'un relevé (PDF, CSV, OFX, QIF) après un aperçu et votre accord, avec annulation possible pendant 24 heures. `HAMAC_MCP=0` coupe les assistants sur l'instance.
- Limite de mémoire facultative pour l'application et pour la base, à régler dans `.env` (`HAMAC_MEMORY`, `HAMAC_DB_MEMORY`).
- Exposition réelle : l'administrateur peut déposer le fichier de composition d'un ETF iShares, téléchargé depuis son navigateur, quand iShares refuse le serveur.

### Modifié

- Exposition réelle : les équivalents proposés sont d'abord des ETF Amundi qui suivent exactement le même indice, car iShares refuse souvent les serveurs hébergés. Un refus d'iShares (403) est expliqué en clair, et un équivalent peut remplacer une composition qui ne se met plus à jour.

## [0.1.0] - 2026-11-14

Première version publique : une application web auto-hébergée, avec PostgreSQL, un espace isolé par compte et toute la fiscalité française de base. Elle reprend la logique d'un tableur personnel.

### Ajouté

**Enveloppes et placements**
- Livrets réglementés avec taux datés et règle des quinzaines.
- Assurance-vie, PEA, PEA-PME, PER (assurantiel ou bancaire), compte-titres et épargne salariale.
- Fonds euros comme support des contrats, rendement par titre et arbitrage d'un support à un autre.
- Actions et ETF, avec achat d'un titre nouveau depuis la saisie.
- Obligations d'État ou d'entreprise : calendrier des coupons, coupon couru, rendement brut et net de fiscalité.
- Crowdlending : plateformes et suivi projet par projet, import du fichier de transactions Bricks, retards et défauts.
- Crypto, avec le calcul des plus-values (prix d'acquisition global, article 150 VH bis).
- Autres biens : or, objets, véhicules, parts de société, argent prêté, usufruit, nue-propriété et parts de SCI.
- Crédits : amortissement, différé, remboursements anticipés, assurance, coût année par année, « rembourser par avance ou placer ».

**Immobilier et gestion locative**
- Biens, lots, colocation par chambre, locataires, baux et garanties.
- Suivi strict des loyers : paiements pointés, relances, avis d'échéance, quittances, attestation, révision du loyer selon l'indice INSEE.
- Dépenses, travaux, charges avec part récupérable sur le locataire.
- Rentabilité : cashflow mensuel réel et prévu, bilan depuis l'achat, coût de revient crédit compris, impôts sur les loyers (quatre régimes), projection avec revente.

**Saisie**
- Journal d'opérations, calculs dans les montants, versements programmés et ponctuels, calendrier des versements.
- Import de relevés CSV, OFX et QIF, avec repérage des doublons et des transferts.

**Analyse et projection**
- Tableau de bord : évolution par période, allocation réelle face à la cible, enveloppes.
- Performance par titre et par classe, comparateur (y compris de titres non détenus).
- Historique : remonter le temps entre deux dates, écart au plan.
- Exposition réelle derrière les ETF (compositions Amundi et iShares), concentration et volatilité.
- Projection jusqu'au départ à la retraite et revenu mensuel possible ensuite, projets avec sommes à réunir.
- Simulateurs de rendement brut et net d'impôts, protection en cas de faillite d'un établissement, compteurs et plafonds.

**Fiscalité**
- Règles déclaratives par année de revenus, avec leur source et leur date de vérification.
- Registre des cessions et report des moins-values, impôts à payer à la prochaine déclaration.
- Aide à la déclaration : fiches par établissement et récapitulatif complet en PDF et CSV, contrôles de cohérence, case de chaque revenu.
- Dispense de l'acompte de 12,8 % sur les intérêts, année par année, avec rappel avant le 30 novembre.

**Cours de marché**
- Chaîne de sources avec repli : Euronext, Twelve Data, Yahoo, URL personnalisée, saisie manuelle.
- Base de cours commune à l'instance, téléchargée une fois et tenue à jour même sans connexion.

**Comptes et sécurité**
- Plusieurs utilisateurs sur une même instance, chacun dans un espace isolé, sur invitation.
- Mots de passe hachés avec Argon2id, double authentification par code (TOTP) avec codes de secours.
- HTTPS avec Caddy, code d'installation à usage unique pour le premier compte, conteneurs durcis.
- Sauvegarde automatique avant chaque migration de la base.

**Interface**
- Thèmes clair « Maison » et sombre « Nocturne », barre latérale réductible, tableaux triables.
- Modules activables et usage au choix (« Préparer ma retraite » ou « Gérer mon patrimoine »).

**Installation**
- Une seule commande : `docker compose up -d --build`.

### Retiré

- L'application de bureau (Electron) : seule la version web est maintenue. La dernière version de bureau reste disponible au tag `derniere-version-desktop`.

[Non publié]: https://github.com/maxxroot/hamac-finance/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/maxxroot/hamac-finance/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/maxxroot/hamac-finance/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/maxxroot/hamac-finance/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/maxxroot/hamac-finance/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/maxxroot/hamac-finance/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/maxxroot/hamac-finance/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/maxxroot/hamac-finance/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/maxxroot/hamac-finance/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/maxxroot/hamac-finance/releases/tag/v0.1.0
