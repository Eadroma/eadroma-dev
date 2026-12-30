# PROJECT.md — eadroma-dev

> Rédigé par le Tech Lead avant le lancement. Lu par le Développeur avant tout ticket.
> Règle : tout ce qui est écrit ici est vérifié dans le code. Si c'est faux, on corrige ce fichier dans la même PR.
> Dépôt destiné à devenir **public** : aucun secret ni donnée privée dans le code, les tests, les tickets ou l'historique.

## 1. Le projet en 5 lignes

- **Problème résolu :** avec plusieurs sites en x.eadroma.dev, savoir d'un coup d'œil lesquels répondent, quelle CI est rouge, quelle PR ou alerte Dependabot attend.
- **Pour qui :** les visiteurs (où aller, ce qui tourne) et le propriétaire (ce qui est rouge).
- **Ce que fait le produit :** la page d'accueil d'eadroma.dev, un « lanceur » : une carte par site avec son état, puis l'état des dépôts publics choisis ; après connexion Discord du propriétaire, une vue privée (Dependabot, dépôts privés).
- **Hors périmètre (V1) :** historique de disponibilité sur 30 jours (jalon suivant), alertes, écriture sur GitHub.
- **État :** nouveau (lancé le 2026-12-24). Maquette validée : variante A du Designer (artifact « Tableau de bord eadroma.dev », version 1798130669-388b).

## 2. Comment ça marche

```
Navigateur ──GET /api/status──▶ Vercel CDN (cache 5 min, stale-while-revalidate)
                                   │ expiré
                                   ▼
                         api/status.ts ──▶ HEAD/GET de chaque site configuré (5 s max, en parallèle)
                                       └─▶ une requête GraphQL GitHub pour les dépôts publics choisis
Navigateur ──GET /api/owner (cookie de session)──▶ api/owner.ts ──▶ Dependabot + dépôts privés (jamais mis en cache public)
Navigateur ──/api/auth/login ─▶ Discord OAuth ─▶ /api/auth/callback ─▶ cookie de session signé (HttpOnly)
```

1. `src/config/sites.ts` et `src/config/repos.ts` listent les sites (nom, hôte, description, couleur, état `live` | `soon`) et les dépôts publics affichés. Fichiers publics, versionnés, validés par un test.
2. `api/status.ts` lit cette config, vérifie les sites et interroge GitHub, renvoie un JSON au contrat `src/types/status.ts` avec `checkedAt`. En-tête `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.
3. Le front (`src/pages/Home.tsx`) affiche le résumé, les cartes et le tableau à partir de ce JSON ; il ne parle jamais à GitHub directement.
4. La connexion Discord reprend le principe de l'admin du portfolio (Eadroma/Discord-Portfolio : `api/_lib/session.ts`, `api/auth/*`) : seul `OWNER_DISCORD_ID` obtient une session.
5. `api/owner.ts` vérifie la session, puis renvoie les données privées avec `Cache-Control: private, no-store`.

Données : aucune base en V1. Le jeton GitHub et les secrets Discord ne quittent jamais les fonctions serverless.

## 3. Stack et versions

| Élément       | Choix                                  | Version            | Pourquoi                                      |
| ------------- | -------------------------------------- | ------------------ | --------------------------------------------- |
| Langage       | TypeScript strict                      | 5.x                | comme le portfolio                            |
| Front         | React + Vite                           | 19 / 6             | comme le portfolio                            |
| Style         | Tailwind CSS, jetons du design F       | 4                  | même air de famille (Figtree, JetBrains Mono) |
| i18n          | i18next, FR et EN                      | comme le portfolio | visiteurs francophones et recruteurs          |
| API           | fonctions serverless Vercel (`api/`)   | Node 22            | pas de serveur à maintenir                    |
| GitHub        | `fetch` + GraphQL                      | —                  | une seule requête pour tous les dépôts        |
| Tests         | Vitest + happy-dom                     | —                  | comme le portfolio                            |
| Lint / format | ESLint + Prettier                      | —                  | `--max-warnings 0`                            |
| CI            | GitHub Actions                         | —                  | sans secret                                   |
| Hébergement   | Vercel Hobby, compte eadromas-projects | —                  | décision du propriétaire                      |

Règle de choix : existant → bibliothèque standard → dépendance déjà installée → nouvelle dépendance (justifiée dans le ticket, validée par le Tech Lead).

## 4. Architecture et arborescence

```
api/
  status.ts          # public : sites + dépôts publics, cache CDN 5 min
  owner.ts           # privé : session obligatoire (401 avant GitHub), no-store ; alertes Dependabot, dépôts OWNER_REPOS
  me.ts              # le propriétaire connecté (200) ou 401, no-store
  auth/              # login, callback, logout (Discord OAuth)
  _lib/
    checkSite.ts     # vérification HTTP d'un site (pur hors fetch, testé)
    github.ts        # client GraphQL/REST GitHub (seul fichier qui lit les jetons) : fetchRepos (public,
                     # sans dépôt privé, GITHUB_TOKEN), fetchOwnerRepos (privés gardés), fetchDependabotAlerts,
                     # parseOwnerRepos ; ownerToken() : OWNER_GITHUB_TOKEN, jamais GITHUB_TOKEN, appels privés
    session.ts       # cookie signé HMAC (SESSION_SECRET)
src/
  config/            # sites.ts, repos.ts, links.ts ; types.ts et validate.ts (testés par config.test.ts)
  types/status.ts    # contrat JSON de /api/status, partagé api ↔ front
  types/owner.ts     # contrat JSON de /api/owner (formes seulement, jamais un nom de dépôt)
  fixtures/          # status.json, exemple du contrat (vérifié par status.test.ts)
  components/        # Header, Summary, SiteCard, RepoTable, OwnerPanel (rendu après un 200 de /api/me), ...
  pages/Home.tsx
  lib/               # fonctions pures (thème, tri des sites, résumé, temps relatif)
  locales/           # fr.json, en.json (mêmes clés, testé)
vercel.json          # réécriture SPA, CSP et en-têtes, cache /assets/ (vérifiés par vercel.test.ts)
```

- `src/` n'importe jamais `api/`. `api/` peut importer `src/config` et `src/types`.
- La liste des dépôts **privés** suivis n'est jamais dans `src/` (elle partirait dans le bundle) : variable `OWNER_REPOS` côté serveur (`owner/name` séparés par des virgules, 20 au plus, entrées invalides ignorées et journalisées sans valeur), lue seulement par `api/owner.ts`.

## 5. Bonnes pratiques

- Format Prettier, lint `--max-warnings 0`. Pas de texte en dur dans le JSX (i18n), pas de couleur hex dans `className` (jetons).
- Typage `strict`, pas de `any`. Les contrats `src/types/status.ts` et `src/types/owner.ts` sont la seule source de vérité des formes JSON.
- Erreurs : une fonction serverless renvoie un JSON d'erreur générique, jamais le message brut de GitHub ou de Discord ; le détail va dans les logs Vercel, sans jeton.
- Accessibilité : un état n'est jamais montré par la seule couleur (mot à côté de la pastille), cibles de 44 px, contraste vérifié.
- Interdits : jeton côté client, `VITE_` sur un secret, URL de site arbitraire (SSRF) : `api/status` ne vérifie que les hôtes de la config.

## 6. Commandes

| But               | Commande                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| Installer         | `npm ci`                                                                |
| Lancer en local   | `vercel dev` (front + api) ou `npm run dev` (front seul, avec fixture)  |
| Build sous la CSP | `npm run build && npm run preview` (sert les en-têtes de `vercel.json`) |
| Tests             | `npm test`                                                              |
| Lint + format     | `npm run lint && npm run format:check`                                  |
| Build             | `npm run build`                                                         |

## 7. Définition de prêt / de fini

**Prêt :** but en une phrase, fichiers connus, critères testables, diff relisible en 5 minutes.
**Fini :** critères cochés, tests ajoutés, CI verte, PR liée (`Closes #n`), ce fichier à jour si l'architecture a bougé.

## 8. Git et tickets

- Branche `<type>/<n°>-<slug>`, Conventional Commits, adresse noreply GitHub.
- Une PR = un ticket. Relecture Reviewer obligatoire ; Designer pour l'interface ; Sécurité pour la connexion, le jeton, la CSP et la CI. L'équipe fusionne elle-même vers `main` toute PR validée par les relecteurs requis (aucun point bloquant ouvert) avec CI verte, zones du §9 et CI comprises. Les actions du §9 hors PR restent au propriétaire.
- Chaque PR a une section `## Changelog` remplie : 1 ou 2 phrases pour le propriétaire (300 caractères au plus) ou « Aucun changement visible ». Le job `changelog` de `changelog.yml` (nom à garder stable) échoue sinon, et se relance quand la description change. Les PR ouvertes par Dependabot en sont exemptées : le job réussit tout de suite, selon l'auteur de la PR et non `github.actor`. Il exécute `.github/scripts/changelog-check.sh` lu depuis la base, pas depuis la PR. Le workflow, lui, reste lu dans la PR : toute modification de `changelog.yml` se relit. Script copié de discord-assistant, dont le récap lit ces sections : garder la même règle.
- Après la fusion, `changelog-update.yml` ajoute cette phrase à `CHANGELOG.md`, sous « Ajouté » (titre `feat`), « Corrigé » (`fix`) ou « Modifié » (autre), et pousse sur `main` avec le jeton de l'App `eadroma-changelog`, seule exception au ruleset. Une PR ne modifie jamais `CHANGELOG.md`. Le workflow et son script peuvent écrire sur `main` : toute modification passe par Sécurité. Ils sont copiés d'eadroma-vault : garder la même logique.
- Le job `shell-and-workflows` de `ci.yml` teste `changelog-update.sh`, puis passe shellcheck (celui du runner) sur les `*.sh` suivis et actionlint sur les workflows. La mise à jour d'actionlint est **manuelle**, Dependabot ne la voit pas : changer ensemble `VERSION` et `SHA256` (somme de l'archive `linux_amd64`, dans le fichier `actionlint_<version>_checksums.txt` de la publication).

## 9. Zones sensibles (avis humain)

- Secrets (`GITHUB_TOKEN` public, `OWNER_GITHUB_TOKEN` privé, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET`, `OWNER_DISCORD_ID`, `OWNER_REPOS`) : variables Vercel, saisies par le propriétaire.
- Clé de l'App `eadroma-changelog` (`CHANGELOG_APP_PRIVATE_KEY`) : secret de l'environnement GitHub `changelog`, limité à `main`, saisi par le propriétaire.
- Bascule du domaine eadroma.dev (aujourd'hui en 307 vers portfolio.eadroma.dev) : au déploiement, par le propriétaire ou l'Orchestrateur.
- Passage du dépôt en public : après relecture Sécurité de l'historique, décision du propriétaire.

## 10. Pièges connus

- Vercel Hobby : un cron ne tourne au plus qu'une fois par jour, d'où la vérification au chargement avec cache CDN (ADR).
- Une fonction Hobby a une durée limitée : vérifier les sites **en parallèle**, 5 s max chacun.
- Le cache CDN sert la même réponse à tous : `api/status` ne doit jamais contenir de donnée privée, et `api/owner` jamais de cache public.
- Un site qui redirige (307) : suivre au plus une redirection et afficher le code final.
- Le script en ligne de `index.html` (thème avant le premier rendu) est autorisé par son hash dans la CSP de `vercel.json` : modifier l'un sans l'autre le bloque en production (`vercel.test.ts` échoue).
- `ignoreCommand` de `vercel.json` remplace le réglage « Ignored Build Step » du projet Vercel : rien n'est construit si seul `CHANGELOG.md` a changé depuis le dernier déploiement réussi de la branche (`VERCEL_GIT_PREVIOUS_SHA`). Variable vide ou commit introuvable : on construit. `[skip ci]` n'arrête que GitHub Actions. Le commit de changelog arrive en général pendant le build de la fusion, et Vercel le construit aussi : c'est attendu, et c'est sans danger, puisque le contenu est identique (constaté sur 40d16d6). Pour un Redeploy, décocher « Use project's Ignore Build Step », sinon il est annulé.
- `/assets/` est exclu de la réécriture SPA : un ancien fichier haché demandé après un déploiement répond 404, au lieu d'un `index.html` mis en cache un an.
- `--link` n'atteint que 4,16:1 sur `--background` en clair : il est réservé aux cartes (`contrast.test.ts`).
- Node 25 et plus ont leur propre `localStorage`, vide sans `--localstorage-file`, qui masque celui de happy-dom : `vite.config.ts` lance les workers de Vitest avec `--no-experimental-webstorage` (accepté aussi par Node 22). `.nvmrc` fixe Node 22, comme la CI et Vercel.

## 11. Décisions (ADR courts)

| Date       | Décision                                      | Alternative écartée          | Raison                                                                         |
| ---------- | --------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------ |
| 2026-12-24 | Stack du portfolio (Vite, React, api/ Vercel) | Next.js + Neon (étude du PO) | même stack que le portfolio, connexion Discord réutilisable, pas de base en V1 |
| 2026-12-24 | Vérification au chargement + cache CDN 5 min  | cron Vercel                  | cron Hobby quotidien seulement                                                 |
| 2026-12-24 | Une requête GraphQL pour tous les dépôts      | N appels REST                | quota et durée de fonction                                                     |
| 2026-12-24 | Historique 30 jours reporté au jalon suivant  | en V1                        | demande une vérification périodique hors Vercel (à décider)                    |
